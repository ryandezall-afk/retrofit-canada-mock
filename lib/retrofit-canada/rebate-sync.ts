import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Rebate programs are scanned at most once per this many days (unless forced). */
export const REBATE_SYNC_INTERVAL_DAYS = 30;
const STALE_RUN_MINUTES = 15;
const MAX_DEACTIVATE_SHARE = 0.5;
const DAY_MS = 24 * 60 * 60 * 1000;

export type RebateLevel = "Federal" | "Provincial" | "Municipal" | "Utility";
export type RebateStatus = "active" | "waitlist" | "closed";

export interface ScannedRebateProgram {
  slug: string;
  name: string;
  level: RebateLevel;
  province: string;
  city?: string | null;
  summary: string;
  estimatedValue: string;
  eligibilityNotes: string;
  eligibleUpgrades: string[];
  url: string;
  sourceUrls: string[];
  status: RebateStatus;
}

export type RebateSyncResult =
  | { status: "skipped"; reason: string; lastSuccessAt?: string; nextDueAt?: string }
  | {
      status: "success";
      runId: number;
      fetched: number;
      inserted: number;
      updated: number;
      unchanged: number;
      deactivated: number;
    }
  | { status: "failed"; runId?: number; message: string };

export interface ExistingRebateReference {
  slug: string;
  name: string;
  province: string;
  url: string;
}

export interface RebateScanOptions {
  apiKey?: string;
  model?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  existingPrograms?: ExistingRebateReference[];
}

export interface RebateSyncOptions {
  force?: boolean;
  trigger?: "cron" | "manual";
  now?: Date;
  scanOptions?: RebateScanOptions;
  /** Injected in tests instead of calling Gemini. */
  scanRebates?: () => Promise<ScannedRebateProgram[]>;
}

const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash";
const FALLBACK_EXTRACTION_MODELS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];

const TRUSTED_EXACT_HOSTS = new Set([
  "abmunis.ca",
  "alberta.ca",
  "bchydro.com",
  "betterhomesbc.ca",
  "betterhomesottawa.ca",
  "calgary.ca",
  "canada.ca",
  "changeforclimate.ca",
  "cmhc-schl.gc.ca",
  "edmonton.ca",
  "efficiencymb.ca",
  "efficiencyns.ca",
  "enbridgegas.com",
  "fortisbc.com",
  "halifax.ca",
  "homerenovationsavings.ca",
  "hydroquebec.com",
  "nbpower.com",
  "ontario.ca",
  "ottawa.ca",
  "princeedwardisland.ca",
  "quebec.ca",
  "retrofitcanada.com",
  "saskatchewan.ca",
  "saskatoon.ca",
  "saskenergy.com",
  "saskpower.com",
  "saveenergynb.ca",
  "takechargenl.ca",
  "toronto.ca",
  "vancouver.ca",
  "yukon.ca",
]);

const TRUSTED_HOST_SUFFIXES = [
  ".canada.ca",
  ".gc.ca",
  ".cmhc-schl.gc.ca",
  ".alberta.ca",
  ".abmunis.ca",
  ".changeforclimate.ca",
  ".gov.bc.ca",
  ".gov.ab.ca",
  ".gov.on.ca",
  ".gov.sk.ca",
  ".gov.mb.ca",
  ".gov.ns.ca",
  ".gov.nb.ca",
  ".gov.pe.ca",
  ".gov.nl.ca",
  ".gov.nt.ca",
  ".gov.yk.ca",
  ".gouv.qc.ca",
  ".betterhomesbc.ca",
  ".betterhomesottawa.ca",
  ".homerenovationsavings.ca",
  ".efficiencyns.ca",
  ".efficiencymb.ca",
  ".bchydro.com",
  ".fortisbc.com",
  ".hydroquebec.com",
  ".enbridgegas.com",
  ".saskpower.com",
  ".saskenergy.com",
  ".nbpower.com",
  ".saveenergynb.ca",
  ".takechargenl.ca",
  ".retrofitcanada.com",
  ".calgary.ca",
  ".edmonton.ca",
  ".halifax.ca",
  ".ontario.ca",
  ".quebec.ca",
  ".saskatchewan.ca",
  ".saskatoon.ca",
  ".princeedwardisland.ca",
  ".yukon.ca",
];

/** Verifies a URL uses HTTPS and points to an official Canadian government, municipal, or utility domain. */
export function isTrustedProgramUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    if (TRUSTED_EXACT_HOSTS.has(host)) return true;
    return TRUSTED_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix));
  } catch {
    return false;
  }
}

const VALID_LEVELS = new Set<RebateLevel>(["Federal", "Provincial", "Municipal", "Utility"]);
const VALID_STATUSES = new Set<RebateStatus>(["active", "waitlist", "closed"]);
const CLOSED_INTAKE_PATTERN =
  /\b(application\s+intake\s+(is\s+)?closed|closed\s+to\s+new\s+applicants?|no\s+longer\s+accepting\s+(new\s+)?applications?|intake\s+(is\s+)?closed\b|program\s+(has\s+)?ended)\b/i;

const VALID_PROVINCES = new Set([
  "ALL",
  "AB",
  "BC",
  "ON",
  "QC",
  "NS",
  "SK",
  "MB",
  "NB",
  "PE",
  "NL",
  "YT",
  "NT",
  "NU",
]);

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

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72);
}

export interface RegionTarget {
  code: string;
  label: string;
  sourceUrls?: string[];
}

const REGION_TARGETS: RegionTarget[] = [
  {
    code: "ALL",
    label: "Federal / Canada-wide residential retrofit loans and grants (such as Canada Greener Homes Loan, OHPA, Canada Greener Homes Affordability Program)",
    sourceUrls: [
      "https://www.canada.ca/en/environment-climate-change/services/energy-efficiency/home-energy-efficiency/canada-greener-homes-initiative.html",
      "https://www.canada.ca/en/environment-climate-change/services/energy-efficiency/home-energy-efficiency/canada-greener-homes-initiative/canada-greener-homes-loan.html",
      "https://www.canada.ca/en/environment-climate-change/services/energy-efficiency/home-energy-efficiency/canada-greener-homes-initiative/oil-heat-pump-affordability-program.html",
      "https://www.canada.ca/en/environment-climate-change/services/energy-efficiency/home-energy-efficiency/canada-greener-homes-initiative/canada-greener-homes-affordability-program.html",
    ],
  },
  {
    code: "AB",
    label: "Alberta & municipal residential retrofit programs (such as CEIP Alberta, Calgary, Edmonton Change Homes for Climate, utility rebates)",
    sourceUrls: [
      "https://ceip.abmunis.ca/",
      "https://www.calgary.ca/environment/programs/clean-energy-improvement-program.html",
      "https://homes.changeforclimate.ca/",
    ],
  },
  {
    code: "BC",
    label: "British Columbia residential retrofit rebates and loans (such as CleanBC Better Homes, BC Hydro, FortisBC)",
    sourceUrls: [
      "https://www.betterhomesbc.ca/",
      "https://www.bchydro.com/powersmart/residential/rebates-programs.html",
      "https://www.fortisbc.com/rebates-and-energy-savings/rebates-and-offers",
    ],
  },
  {
    code: "ON",
    label: "Ontario provincial and municipal residential retrofit rebates and loans (Home Renovation Savings, Enbridge Gas, Toronto HELP, Better Homes Ottawa)",
    sourceUrls: [
      "https://www.homerenovationsavings.ca/",
      "https://www.enbridgegas.com/ontario/rebates-energy-conservation",
      "https://www.toronto.ca/services-payments/water-environment/environmental-grants-incentives/home-energy-loan-program/",
      "https://betterhomesottawa.ca/",
    ],
  },
  {
    code: "NS",
    label: "Nova Scotia provincial and municipal residential energy efficiency rebates and solar financing (Efficiency Nova Scotia, Solar City Halifax)",
    sourceUrls: [
      "https://www.efficiencyns.ca/",
      "https://www.halifax.ca/home-property/solar-city",
    ],
  },
  {
    code: "MB",
    label: "Manitoba residential energy efficiency rebates and home upgrade programs (Efficiency Manitoba)",
    sourceUrls: ["https://www.efficiencymb.ca/"],
  },
  {
    code: "SK",
    label: "Saskatchewan & municipal residential retrofit financing and rebate programs (Saskatoon Home Energy Loan Program HELP)",
    sourceUrls: [
      "https://www.saskatoon.ca/environmental-initiatives/sustainability/home-energy-loan-program-help",
    ],
  },
  {
    code: "QC",
    label: "Quebec residential retrofit rebates and heat pump grants (Hydro-Québec LogisVert and residential energy-efficiency programs)",
    sourceUrls: [
      "https://www.hydroquebec.com/residential/energy-wise/",
      "https://www.hydroquebec.com/residential/energy-wise/financial-assistance/logisvert/",
    ],
  },
  {
    code: "NB",
    label: "New Brunswick residential home energy efficiency and heat pump rebates (NB Power / Save Energy NB)",
    sourceUrls: ["https://www.saveenergynb.ca/en/save-energy/residential/"],
  },
  {
    code: "NL",
    label: "Newfoundland and Labrador residential energy efficiency and insulation rebates (takeCHARGE NL)",
    sourceUrls: ["https://takechargenl.ca/residential/"],
  },
  {
    code: "YT",
    label: "Yukon residential energy efficiency rebates and clean energy financing (Yukon Good Energy Rebates, Better Buildings Program)",
    sourceUrls: ["https://yukon.ca/en/good-energy-rebates"],
  },
];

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

interface RawGeminiRebateItem {
  slug?: string;
  name?: string;
  level?: string;
  province?: string;
  city?: string | null;
  summary?: string;
  estimatedValue?: string;
  eligibilityNotes?: string;
  eligibleUpgrades?: unknown;
  url?: string;
  status?: string;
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

function cleanHtmlFragment(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
    .replace(/<header[\s\S]*?<\/header>/gi, " ")
    .replace(/<nav[\s\S]*?<\/nav>/gi, " ")
    .replace(/<footer[\s\S]*?<\/footer>/gi, " ")
    .replace(/<aside[\s\S]*?<\/aside>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&ndash;|&#8211;/gi, "-")
    .replace(/&mdash;|&#8212;/gi, "-")
    .replace(/\s+/g, " ")
    .trim();
}

export function stripHtmlToText(html: string): string {
  const mainMatch = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  if (mainMatch) {
    const mainText = cleanHtmlFragment(mainMatch[1]);
    if (mainText.length >= 200) return mainText;
  }
  return cleanHtmlFragment(html);
}

interface FetchedOfficialPage {
  regionCode: string;
  url: string;
  text: string;
}

async function fetchOfficialPages(
  targets: RegionTarget[],
  fetchImpl: typeof fetch,
  timeoutMs: number
): Promise<FetchedOfficialPage[]> {
  const jobs: Array<{ regionCode: string; url: string }> = [];
  for (const target of targets) {
    const urls = target.sourceUrls ?? [];
    for (const url of urls) {
      if (isTrustedProgramUrl(url)) {
        jobs.push({ regionCode: target.code, url });
      }
    }
  }

  const settled = await Promise.allSettled(
    jobs.map(async ({ regionCode, url }): Promise<FetchedOfficialPage | null> => {
      const res = await fetchImpl(url, {
        redirect: "follow",
        signal: AbortSignal.timeout(Math.min(timeoutMs, 12_000)),
        headers: { "User-Agent": "Mozilla/5.0 (compatible; RetrofitCanadaBot/1.0)" },
      });
      if (!res.ok || res.status === 202) return null;
      const finalUrl = res.url && isTrustedProgramUrl(res.url) ? res.url : url;
      const html = await res.text();
      const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const title = titleMatch ? titleMatch[1].trim() : "";
      if (/^(page\s+not\s+found|not\s+found|404|radware|access\s+denied)/i.test(title)) {
        return null;
      }
      const text = stripHtmlToText(html);
      if (text.length < 200) return null;
      return { regionCode, url: finalUrl, text: text.slice(0, 6000) };
    })
  );

  return settled
    .filter(
      (item): item is PromiseFulfilledResult<FetchedOfficialPage | null> =>
        item.status === "fulfilled" && item.value !== null
    )
    .map((item) => item.value!);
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

function normalizeProgramName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function stripProvincePrefix(slug: string, province: string): string {
  const prefix = `${province.toLowerCase()}-`;
  return slug.startsWith(prefix) ? slug.slice(prefix.length) : slug;
}

export function reconcileProgramSlugs(
  programs: ScannedRebateProgram[],
  existing: ExistingRebateReference[]
): ScannedRebateProgram[] {
  if (existing.length === 0) return programs;

  const existingBySlug = new Map(existing.map((row) => [row.slug, row]));
  const claimed = new Set<string>();

  for (const prog of programs) {
    const exact = existingBySlug.get(prog.slug);
    if (exact && exact.province === prog.province) {
      claimed.add(exact.slug);
    }
  }

  const deduped = new Map<string, ScannedRebateProgram>();
  for (const prog of programs) {
    let resolvedSlug = prog.slug;
    const exact = existingBySlug.get(prog.slug);

    if (!exact || exact.province !== prog.province) {
      const normName = normalizeProgramName(prog.name);
      const baseSlug = stripProvincePrefix(prog.slug, prog.province);
      const match = existing.find(
        (row) =>
          row.province === prog.province &&
          !claimed.has(row.slug) &&
          (normalizeProgramName(row.name) === normName ||
            (baseSlug.length > 0 &&
              stripProvincePrefix(row.slug, row.province) === baseSlug))
      );
      if (match) {
        resolvedSlug = match.slug;
        claimed.add(match.slug);
      }
    }

    if (!deduped.has(resolvedSlug)) {
      deduped.set(resolvedSlug, { ...prog, slug: resolvedSlug });
    }
  }

  return Array.from(deduped.values());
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

interface RebateScanBatchResult {
  programs: ScannedRebateProgram[];
  /** Provinces/regions that had at least one page fetched (or null when all regions were covered). */
  fetchedProvinces: Set<string> | null;
}

async function scanAllCanadianRebatesWithCoverage(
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

function contentHash(prog: ScannedRebateProgram): string {
  return createHash("sha256")
    .update(
      JSON.stringify({
        name: prog.name,
        level: prog.level,
        province: prog.province,
        city: prog.city ?? null,
        summary: prog.summary,
        estimatedValue: prog.estimatedValue,
        eligibilityNotes: prog.eligibilityNotes,
        eligibleUpgrades: prog.eligibleUpgrades,
        url: prog.url,
        status: prog.status,
      })
    )
    .digest("hex");
}

/**
 * Scans official Canadian retrofit grant/loan programs via Gemini Google Search Grounding
 * and saves them into public.rebate_programs at most once every 30 days.
 */
export async function syncRebatePrograms(
  db: SupabaseClient,
  options: RebateSyncOptions = {}
): Promise<RebateSyncResult> {
  const now = options.now ?? new Date();

  const { data: lastRuns, error: lastRunsError } = await db
    .from("sync_runs")
    .select("id,status,started_at")
    .eq("sync_type", "rebates")
    .order("started_at", { ascending: false })
    .limit(20);
  if (lastRunsError) {
    return { status: "failed", message: `Reading sync_runs failed: ${lastRunsError.message}` };
  }

  const running = (lastRuns ?? []).find(
    (run) =>
      run.status === "running" &&
      now.getTime() - Date.parse(run.started_at) < STALE_RUN_MINUTES * 60_000
  );
  if (running) {
    return { status: "skipped", reason: "Another rebate sync is already running." };
  }

  const lastSuccess = (lastRuns ?? []).find((run) => run.status === "success");
  if (lastSuccess && !options.force) {
    const nextDue = Date.parse(lastSuccess.started_at) + REBATE_SYNC_INTERVAL_DAYS * DAY_MS;
    if (now.getTime() < nextDue) {
      return {
        status: "skipped",
        reason: `Last successful rebate sync was less than ${REBATE_SYNC_INTERVAL_DAYS} days ago.`,
        lastSuccessAt: lastSuccess.started_at,
        nextDueAt: new Date(nextDue).toISOString(),
      };
    }
  }

  const { data: run, error: runError } = await db
    .from("sync_runs")
    .insert({
      started_at: now.toISOString(),
      status: "running",
      trigger: options.trigger ?? "cron",
      sync_type: "rebates",
    })
    .select("id")
    .single();
  if (runError || !run) {
    return { status: "failed", message: `Creating sync run failed: ${runError?.message}` };
  }

  const fail = async (message: string): Promise<RebateSyncResult> => {
    await db
      .from("sync_runs")
      .update({
        status: "failed",
        finished_at: new Date().toISOString(),
        error: message.slice(0, 2000),
      })
      .eq("id", run.id);
    return { status: "failed", runId: run.id, message };
  };

  try {
    const { data: existing, error: existingError } = await db
      .from("rebate_programs")
      .select("slug,name,province,url,content_hash,is_active,updated_at");
    if (existingError) {
      return await fail(`Reading rebate_programs failed: ${existingError.message}`);
    }

    const existingPrograms: ExistingRebateReference[] = (existing ?? []).map((row) => ({
      slug: row.slug as string,
      name: row.name as string,
      province: row.province as string,
      url: row.url as string,
    }));

    const scanResult: RebateScanBatchResult = options.scanRebates
      ? { programs: await options.scanRebates(), fetchedProvinces: null }
      : await scanAllCanadianRebatesWithCoverage({
          ...options.scanOptions,
          existingPrograms,
        });

    const programs = reconcileProgramSlugs(scanResult.programs, existingPrograms);
    const { fetchedProvinces } = scanResult;

    if (programs.length === 0) {
      return await fail("Gemini rebate scan returned no valid trusted programs; nothing changed.");
    }

    const activeSlugs = new Set(
      programs.filter((p) => p.status !== "closed").map((p) => p.slug)
    );

    const bySlug = new Map((existing ?? []).map((row) => [row.slug as string, row]));
    const activeBefore = (existing ?? [])
      .filter(
        (row) =>
          row.is_active &&
          (fetchedProvinces === null || fetchedProvinces.has(row.province as string))
      )
      .map((row) => row.slug as string);
    const toDeactivate = activeBefore.filter((slug) => !activeSlugs.has(slug));

    if (
      activeBefore.length > 0 &&
      toDeactivate.length > activeBefore.length * MAX_DEACTIVATE_SHARE
    ) {
      return await fail(
        `Scan returned ${activeSlugs.size} active programs, dropping ${toDeactivate.length} of ${activeBefore.length}; refusing to unpublish.`
      );
    }

    const syncedAt = now.toISOString();
    let inserted = 0;
    let updated = 0;
    let unchanged = 0;

    const rows = programs.map((prog) => {
      const hash = contentHash(prog);
      const prev = bySlug.get(prog.slug);
      if (!prev) inserted++;
      else if (prev.content_hash !== hash) updated++;
      else unchanged++;

      return {
        slug: prog.slug,
        name: prog.name,
        level: prog.level,
        province: prog.province,
        city: prog.city ?? null,
        summary: prog.summary,
        estimated_value: prog.estimatedValue,
        eligibility_notes: prog.eligibilityNotes,
        eligible_upgrades: prog.eligibleUpgrades,
        url: prog.url,
        source_urls: prog.sourceUrls,
        status: prog.status,
        content_hash: hash,
        is_active: prog.status !== "closed",
        last_verified_at: syncedAt,
        updated_at: prev && prev.content_hash === hash ? prev.updated_at : syncedAt,
      };
    });

    const { error: upsertError } = await db
      .from("rebate_programs")
      .upsert(rows, { onConflict: "slug" });
    if (upsertError) {
      return await fail(`Saving rebate_programs failed: ${upsertError.message}`);
    }

    const missingSlugs = activeBefore.filter(
      (slug) => !programs.some((p) => p.slug === slug)
    );
    if (missingSlugs.length > 0) {
      const { error: deactivateError } = await db
        .from("rebate_programs")
        .update({ is_active: false, status: "closed", updated_at: syncedAt })
        .in("slug", missingSlugs);
      if (deactivateError) {
        return await fail(`Deactivating closed programs failed: ${deactivateError.message}`);
      }
    }

    const counts = {
      fetched: programs.length,
      inserted,
      updated,
      unchanged,
      deactivated: toDeactivate.length,
    };
    await db
      .from("sync_runs")
      .update({ status: "success", finished_at: new Date().toISOString(), ...counts })
      .eq("id", run.id);

    return { status: "success", runId: run.id, ...counts };
  } catch (err) {
    return await fail(err instanceof Error ? err.message : String(err));
  }
}
