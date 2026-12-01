/**
 * Canadian Rebate Program Extractor (Official Portals + Gemini)
 *
 * Scans official Canadian federal, provincial, municipal, and utility rebate portals
 * (`lib/rebates/sources.ts` + `lib/rebates/scraper.ts`) and extracts structured programs
 * using Gemini `responseSchema` with model fallback (`gemini-3.5-flash` -> flash-lite models).
 *
 * Accuracy & safety rules:
 *   - Enforces allowlisted `https://` official domains and strict province/level/status validation.
 *   - Injects today's ISO date and existing Supabase slugs to prevent closed programs and slug drift.
 *   - Applies a deterministic `CLOSED_INTAKE_PATTERN` guard to downgrade closed-intake text.
 *   - Tracks which provinces were actually fetched so transient portal errors don't drop live data.
 *
 * Environment variables:
 *   - `GEMINI_API_KEY`            Required for extraction
 *   - `GEMINI_MODEL`              Primary extraction model (default: `gemini-3.5-flash`)
 *   - `GEMINI_SEARCH_GROUNDING`   Set `"true"` on paid tiers to use Google Search Grounding (auto-falls back on 429)
 */

import { fetchOfficialPages } from "./scraper";
import {
  isTrustedProgramUrl,
  REGION_TARGETS,
  VALID_LEVELS,
  VALID_PROVINCES,
  VALID_STATUSES,
} from "./sources";
import type {
  ExistingRebateReference,
  FetchedOfficialPage,
  RawGeminiRebateItem,
  RebateLevel,
  RebateScanBatchResult,
  RebateScanOptions,
  RebateStatus,
  RegionTarget,
  ScannedRebateProgram,
} from "./types";

const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash";
const FALLBACK_EXTRACTION_MODELS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];

const CLOSED_INTAKE_PATTERN =
  /\b(application\s+intake\s+(is\s+)?closed|closed\s+to\s+new\s+applicants?|no\s+longer\s+accepting\s+(new\s+)?applications?|intake\s+(is\s+)?closed\b|program\s+(has\s+)?ended)\b/i;

const REBATE_ITEM_FIELDS = [
  "slug",
  "name",
  "level",
  "province",
  "city",
  "summary",
  "estimatedValue",
  "eligibilityNotes",
  "eligibleUpgrades",
  "url",
  "status",
];

const REBATE_EXTRACTION_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    programs: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          slug: { type: "STRING" },
          name: { type: "STRING" },
          level: { type: "STRING", enum: Array.from(VALID_LEVELS) },
          province: { type: "STRING", enum: Array.from(VALID_PROVINCES) },
          city: { type: "STRING", nullable: true },
          summary: { type: "STRING" },
          estimatedValue: { type: "STRING" },
          eligibilityNotes: { type: "STRING" },
          eligibleUpgrades: { type: "ARRAY", items: { type: "STRING" } },
          url: { type: "STRING" },
          status: { type: "STRING", enum: Array.from(VALID_STATUSES) },
        },
        required: REBATE_ITEM_FIELDS,
        propertyOrdering: REBATE_ITEM_FIELDS,
      },
    },
  },
  required: ["programs"],
};

interface GeminiGenerateResponse {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string; thought?: boolean }> };
    groundingMetadata?: {
      groundingChunks?: Array<{
        web?: { uri?: string; title?: string };
      }>;
    };
  }>;
}

class GeminiApiError extends Error {
  constructor(
    public readonly status: number,
    message: string
  ) {
    super(message);
    this.name = "GeminiApiError";
  }
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72);
}

export function parseGeminiProgramsJson(rawText: string): RawGeminiRebateItem[] {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
  if (!cleaned) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    throw new Error(
      `Gemini returned invalid rebate JSON: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  if (Array.isArray(parsed)) {
    return parsed as RawGeminiRebateItem[];
  }
  if (
    parsed &&
    typeof parsed === "object" &&
    Array.isArray((parsed as { programs?: unknown }).programs)
  ) {
    return (parsed as { programs: RawGeminiRebateItem[] }).programs;
  }
  return [];
}

async function callGemini(
  apiKey: string,
  model: string,
  body: Record<string, unknown>,
  fetchImpl: typeof fetch,
  timeoutMs: number
): Promise<GeminiGenerateResponse> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent`;

  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetchImpl(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify(body),
    });

    if (res.ok) {
      return (await res.json()) as GeminiGenerateResponse;
    }

    const detail = await res.text().catch(() => "");
    if (attempt === 0 && (res.status === 502 || res.status === 503 || res.status === 504)) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      continue;
    }

    throw new GeminiApiError(
      res.status,
      `Gemini rebate scan returned HTTP ${res.status}${detail ? `: ${detail.slice(0, 250)}` : ""}`
    );
  }

  throw new GeminiApiError(503, "Gemini rebate scan failed after retry");
}

function extractGeminiText(response: GeminiGenerateResponse): string {
  return (response.candidates?.[0]?.content?.parts ?? [])
    .filter((p) => !p.thought && typeof p.text === "string")
    .map((p) => p.text ?? "")
    .join("")
    .trim();
}

function normalizeRawPrograms(
  items: RawGeminiRebateItem[],
  fallbackProvince: string | null,
  extraSourceUrls: string[] | Map<string, string[]>
): ScannedRebateProgram[] {
  const normalized: ScannedRebateProgram[] = [];
  for (const item of items) {
    const name = item.name?.trim();
    const url = item.url?.trim() ?? "";
    if (!name || !isTrustedProgramUrl(url)) continue;

    const rawProvince = item.province?.trim().toUpperCase() || "";
    const province = VALID_PROVINCES.has(rawProvince)
      ? rawProvince
      : fallbackProvince && VALID_PROVINCES.has(fallbackProvince)
        ? fallbackProvince
        : null;
    if (!province) continue;

    const level: RebateLevel =
      item.level && VALID_LEVELS.has(item.level as RebateLevel)
        ? (item.level as RebateLevel)
        : province === "ALL"
          ? "Federal"
          : "Provincial";

    let status: RebateStatus =
      item.status && VALID_STATUSES.has(item.status as RebateStatus)
        ? (item.status as RebateStatus)
        : "active";

    const slug = slugify(item.slug?.trim() || `${province}-${name}`);
    if (!slug) continue;

    const summary = item.summary?.trim() || name;
    const eligibilityNotes =
      item.eligibilityNotes?.trim() ||
      "Verify current intake and pre-retrofit audit rules on the official program page.";

    if (
      status === "active" &&
      CLOSED_INTAKE_PATTERN.test(`${eligibilityNotes} ${summary}`)
    ) {
      status = "closed";
    }

    const regionExtraUrls =
      extraSourceUrls instanceof Map
        ? (extraSourceUrls.get(province) ?? [])
        : extraSourceUrls;

    normalized.push({
      slug,
      name,
      level,
      province,
      city: item.city?.trim() || null,
      summary,
      estimatedValue: item.estimatedValue?.trim() || "Program dependent",
      eligibilityNotes,
      eligibleUpgrades: Array.isArray(item.eligibleUpgrades)
        ? item.eligibleUpgrades.filter((u): u is string => typeof u === "string" && Boolean(u.trim()))
        : [],
      url,
      sourceUrls: Array.from(new Set([url, ...regionExtraUrls])).slice(0, 6),
      status,
    });
  }

  return normalized;
}

async function extractProgramsFromOfficialPages(
  targets: RegionTarget[],
  pages: FetchedOfficialPage[],
  apiKey: string,
  model: string,
  fetchImpl: typeof fetch,
  timeoutMs: number,
  existingPrograms?: ExistingRebateReference[]
): Promise<ScannedRebateProgram[]> {
  if (pages.length === 0) {
    throw new Error("Could not fetch any live official rebate pages.");
  }

  const targetList = targets.map((t) => `- ${t.code}: ${t.label}`).join("\n");
  const sourceExcerpts = pages
    .map((p) => `### [${p.regionCode}] ${p.url}\n${p.text}`)
    .join("\n\n");

  const existingHint = existingPrograms?.length
    ? `\nExisting database programs (reuse the exact "slug" when a page describes one of these programs, AND also extract any NEW programs covered by the live pages below that are not listed here):\n` +
      existingPrograms
        .map((p) => `- ${p.slug} (${p.province}): ${p.name}`)
        .join("\n") +
      "\n"
    : "";

  const todayIso = new Date().toISOString().slice(0, 10);

  const promptText = `Extract residential home energy-efficiency retrofit rebates, grants, and clean-energy financing programs from the live official Canadian government, municipal, and utility web pages below.
Return JSON matching:
{
  "programs": [
    {
      "slug": "short-kebab-slug",
      "name": "Official Program Name",
      "level": "Federal" | "Provincial" | "Municipal" | "Utility",
      "province": "ALL" | "AB" | "BC" | "ON" | "QC" | "NS" | "SK" | "MB" | "NB" | "PE" | "NL" | "YT",
      "city": null,
      "summary": "1-2 sentence plain summary",
      "estimatedValue": "e.g. Up to $40,000 (0% APR loan) or Measure dependent",
      "eligibilityNotes": "Key eligibility condition and intake note",
      "eligibleUpgrades": ["Heat Pump", "Insulation", "Air Sealing"],
      "url": "https://exact-source-url-from-above",
      "status": "active" | "waitlist" | "closed"
    }
  ]
}

Target regions:
${targetList}

Rules:
- Extract each distinct residential retrofit grant, rebate, or financing program covered by the live pages below (including federal, provincial, municipal, utility, and programs whose intake has closed). Do not invent dollar amounts or URLs.
- Only extract specific, actionable rebate, grant, or financing programs — do NOT include generic umbrella/initiative overview pages (such as "Canada Greener Homes Initiative") as a separate program when its individual sub-programs are already listed.
- Every "url" MUST be one of the official https:// URLs provided below (or a direct trusted subdomain path from the page).
- Today's date is ${todayIso}. Set "status" to "closed" if the page states new applications are closed, intake has ended, funding is exhausted, or the application deadline is before ${todayIso} (even if existing applicants can still submit post-retrofit claims). Set "waitlist" if intake is paused, waitlisted, or between seasonal rounds; otherwise "active".
- For federal programs use province "ALL"; for provincial/municipal/utility programs use the matching 2-letter province code.
${existingHint}
Live official pages:
${sourceExcerpts}`;

  const candidates = Array.from(new Set([model, ...FALLBACK_EXTRACTION_MODELS]));
  let jsonResponse: GeminiGenerateResponse | undefined;
  let lastError: unknown;

  for (const candidateModel of candidates) {
    try {
      jsonResponse = await callGemini(
        apiKey,
        candidateModel,
        {
          generationConfig: {
            temperature: 0.1,
            responseMimeType: "application/json",
            responseSchema: REBATE_EXTRACTION_RESPONSE_SCHEMA,
            ...(candidateModel.startsWith("gemini-3")
              ? { thinkingConfig: { thinkingLevel: "minimal" } }
              : {}),
          },
          contents: [
            {
              role: "user",
              parts: [{ text: promptText }],
            },
          ],
        },
        fetchImpl,
        Math.max(timeoutMs, 30_000)
      );
      break;
    } catch (err) {
      lastError = err;
      const isRetryableModelErr =
        (err instanceof GeminiApiError &&
          (err.status === 429 || err.status === 404 || err.status === 503)) ||
        (err instanceof Error && err.name === "TimeoutError");
      if (!isRetryableModelErr) throw err;
    }
  }

  if (!jsonResponse) {
    throw lastError instanceof Error ? lastError : new Error("Gemini rebate extraction failed.");
  }

  const rawJsonText = extractGeminiText(jsonResponse);
  if (!rawJsonText) return [];

  const items = parseGeminiProgramsJson(rawJsonText);
  const urlsByProvince = new Map<string, string[]>();
  for (const page of pages) {
    const list = urlsByProvince.get(page.regionCode) ?? [];
    list.push(page.url);
    urlsByProvince.set(page.regionCode, list);
  }
  const fallbackProvince = targets.length === 1 ? targets[0].code : null;
  return normalizeRawPrograms(items, fallbackProvince, urlsByProvince);
}

function isGroundingFallbackStatus(err: unknown): err is GeminiApiError {
  return (
    err instanceof GeminiApiError &&
    (err.status === 429 || err.status === 403 || err.status === 400)
  );
}

async function scanRebatesViaGrounding(
  region: RegionTarget,
  options: RebateScanOptions = {}
): Promise<ScannedRebateProgram[]> {
  const apiKey = options.apiKey ?? process.env.GEMINI_API_KEY?.trim() ?? "";
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }
  const model = options.model ?? (process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL);
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 25_000;

  // Step 1: Grounded Google Search for currently open/closed programs
  const searchResponse = await callGemini(
    apiKey,
    model,
    {
      tools: [{ google_search: {} }],
      contents: [
        {
          role: "user",
          parts: [
            {
              text:
                `Search official Canadian government, municipal, and utility websites for currently active residential energy-efficiency retrofits, heat pump grants, insulation/window rebates, and clean energy loans for: ${region.label}. ` +
                "Note clearly whether each program is currently active, on waitlist, or closed to new applicants. Include exact official program URLs.",
            },
          ],
        },
      ],
    },
    fetchImpl,
    timeoutMs
  );

  const searchText = extractGeminiText(searchResponse);

  const groundingUrls = (
    searchResponse.candidates?.[0]?.groundingMetadata?.groundingChunks ?? []
  )
    .map((chunk) => chunk.web?.uri?.trim() ?? "")
    .filter((uri) => isTrustedProgramUrl(uri));

  if (!searchText) return [];

  // Step 2: Format into structured JSON
  const jsonResponse = await callGemini(
    apiKey,
    model,
    {
      generationConfig: {
        temperature: 0.1,
        responseMimeType: "application/json",
        responseSchema: REBATE_EXTRACTION_RESPONSE_SCHEMA,
        ...(model.startsWith("gemini-3")
          ? { thinkingConfig: { thinkingLevel: "minimal" } }
          : {}),
      },
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `Convert the verified findings below into JSON:
{
  "programs": [
    {
      "slug": "short-kebab-slug",
      "name": "Official Program Name",
      "level": "Federal" | "Provincial" | "Municipal" | "Utility",
      "province": "${region.code}",
      "city": null,
      "summary": "1-2 sentence plain summary",
      "estimatedValue": "e.g. Up to $40,000 (0% APR loan)",
      "eligibilityNotes": "Key eligibility condition",
      "eligibleUpgrades": ["Heat Pump", "Insulation", "Air Sealing"],
      "url": "https://official-url",
      "status": "active" | "waitlist" | "closed"
    }
  ]
}
Rules:
- Only include real residential retrofit grants, rebates, or clean-energy loans.
- Every "url" MUST be an official https:// government, municipal, or utility URL (never a contractor blog).
- Use province "${region.code}" for this batch.

Search findings:
${searchText}

Trusted grounding URLs:
${JSON.stringify(groundingUrls)}`,
            },
          ],
        },
      ],
    },
    fetchImpl,
    timeoutMs
  );

  const rawJsonText = extractGeminiText(jsonResponse);
  if (!rawJsonText) return [];

  const items = parseGeminiProgramsJson(rawJsonText);
  return normalizeRawPrograms(items, region.code, groundingUrls);
}

export async function scanRebatesForRegion(
  region: RegionTarget,
  options: RebateScanOptions = {}
): Promise<ScannedRebateProgram[]> {
  try {
    return await scanRebatesViaGrounding(region, options);
  } catch (err) {
    if (!isGroundingFallbackStatus(err)) throw err;
    const apiKey = options.apiKey ?? process.env.GEMINI_API_KEY?.trim() ?? "";
    const model = options.model ?? (process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL);
    const fetchImpl = options.fetchImpl ?? fetch;
    const timeoutMs = options.timeoutMs ?? 25_000;
    const target =
      region.sourceUrls?.length
        ? region
        : REGION_TARGETS.find((r) => r.code === region.code) ?? region;
    const pages = await fetchOfficialPages([target], fetchImpl, timeoutMs);
    return await extractProgramsFromOfficialPages(
      [target],
      pages,
      apiKey,
      model,
      fetchImpl,
      timeoutMs,
      options.existingPrograms
    );
  }
}

export async function scanAllCanadianRebatesWithCoverage(
  options: RebateScanOptions = {}
): Promise<RebateScanBatchResult> {
  const apiKey = options.apiKey ?? process.env.GEMINI_API_KEY?.trim() ?? "";
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }
  const model = options.model ?? (process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL);
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 25_000;
  const useSearchGrounding = process.env.GEMINI_SEARCH_GROUNDING === "true";

  const bySlug = new Map<string, ScannedRebateProgram>();
  const addPrograms = (programs: ScannedRebateProgram[]) => {
    for (const prog of programs) {
      if (!bySlug.has(prog.slug)) {
        bySlug.set(prog.slug, prog);
      }
    }
  };

  if (!useSearchGrounding) {
    const pages = await fetchOfficialPages(REGION_TARGETS, fetchImpl, timeoutMs);
    const fetchedProvinces = new Set(pages.map((p) => p.regionCode));
    const programs = await extractProgramsFromOfficialPages(
      REGION_TARGETS,
      pages,
      apiKey,
      model,
      fetchImpl,
      timeoutMs,
      options.existingPrograms
    );
    addPrograms(programs);
    return { programs: Array.from(bySlug.values()), fetchedProvinces };
  }

  const covered = new Set<string>();
  for (let i = 0; i < REGION_TARGETS.length; i++) {
    try {
      const programs = await scanRebatesViaGrounding(REGION_TARGETS[i], options);
      covered.add(REGION_TARGETS[i].code);
      addPrograms(programs);
    } catch (err) {
      // If Gemini Search Grounding isn't enabled or hits quota mid-way, scan remaining regions in one batch from official pages.
      if (!isGroundingFallbackStatus(err)) throw err;
      const remaining = REGION_TARGETS.slice(i);
      const pages = await fetchOfficialPages(remaining, fetchImpl, timeoutMs);
      for (const page of pages) covered.add(page.regionCode);
      const programs = await extractProgramsFromOfficialPages(
        remaining,
        pages,
        apiKey,
        model,
        fetchImpl,
        timeoutMs,
        options.existingPrograms
      );
      addPrograms(programs);
      break;
    }
  }

  return { programs: Array.from(bySlug.values()), fetchedProvinces: covered };
}

export async function scanAllCanadianRebates(
  options: RebateScanOptions = {}
): Promise<ScannedRebateProgram[]> {
  const { programs } = await scanAllCanadianRebatesWithCoverage(options);
  return programs;
}
