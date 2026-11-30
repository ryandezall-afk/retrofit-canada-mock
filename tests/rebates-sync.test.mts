// End-to-end test of the monthly Gemini rebate scanner + Supabase rebate_programs lookup.
//   npm run test:rebates
import { NextRequest } from "next/server";
import { createPgliteFetch } from "./helpers/pglite-rest.mjs";
import { createSupabaseLikeDb } from "./helpers/supabase-like-db.mjs";
import {
  GET as syncRebatesRoute,
  POST as syncRebatesPostRoute,
} from "../app/api/cron/sync-rebates/route";
import {
  clearRebatesCache,
  getMatchingRebatesAsync,
  resetRebatesCacheForTests,
} from "../lib/rebates/queries";
import { isTrustedProgramUrl } from "../lib/rebates/sources";
import { stripHtmlToText } from "../lib/rebates/scraper";
import {
  parseGeminiProgramsJson,
  scanAllCanadianRebates,
  scanRebatesForRegion,
} from "../lib/rebates/gemini-extract";
import {
  reconcileProgramSlugs,
  syncRebatePrograms,
} from "../lib/rebates/sync";
import type { ScannedRebateProgram } from "../lib/rebates/types";
import { getSupabaseAdmin, resetSupabaseClientsForTests } from "../lib/server/supabase";

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++;
  else failed++;
  console.log(
    `${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail !== undefined ? `  (${JSON.stringify(detail)})` : ""}`
  );
}

const pg = await createSupabaseLikeDb();
const supabaseFetch = createPgliteFetch(pg);

let geminiCalls = 0;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url =
    typeof input === "string"
      ? input
      : input instanceof URL
        ? input.href
        : input.url;

  if (url.startsWith("http://supabase.test/")) {
    return supabaseFetch(url, init);
  }
  throw new Error(`Unexpected network call in test: ${url}`);
}) as typeof fetch;

// 1. Domain allowlist checks
check("accepts official gc.ca URL", isTrustedProgramUrl("https://natural-resources.canada.ca/test"));
check("accepts AB CEIP URL", isTrustedProgramUrl("https://ceip.abmunis.ca/"));
check("accepts Edmonton Change Homes URL", isTrustedProgramUrl("https://homes.changeforclimate.ca/"));
check("accepts Save Energy NB URL", isTrustedProgramUrl("https://www.saveenergynb.ca/"));
check(
  "accepts Quebec Renoclimat URL",
  isTrustedProgramUrl(
    "https://www.quebec.ca/en/housing-and-territory/heating-and-energy-consumption-at-home/grants-for-retrofits/renoclimat-financial-assistance"
  )
);
check("accepts takeCHARGE NL URL", isTrustedProgramUrl("https://takechargenl.ca/"));
check(
  "accepts Toronto HELP URL",
  isTrustedProgramUrl(
    "https://www.toronto.ca/services-payments/water-environment/environmental-grants-incentives/home-energy-loan-program-help/"
  )
);
check("accepts Better Homes Ottawa URL", isTrustedProgramUrl("https://betterhomesottawa.ca/"));
check(
  "accepts Saskatoon HELP URL",
  isTrustedProgramUrl(
    "https://www.saskatoon.ca/environmental-initiatives/sustainability/home-energy-loan-program-help"
  )
);
check(
  "accepts Solar City Halifax URL",
  isTrustedProgramUrl("https://www.halifax.ca/home-property/solar-projects/about-solar-city")
);
check("accepts Yukon Good Energy URL", isTrustedProgramUrl("https://yukon.ca/en/good-energy-rebates"));
check("rejects http:// URL", !isTrustedProgramUrl("http://canada.ca/test"));
check("rejects contractor blog URL", !isTrustedProgramUrl("https://bob-hvac-pros.com/rebates"));

// 2. Fallback when Supabase is unconfigured
for (const k of ["SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY", "CRON_SECRET"]) {
  delete process.env[k];
}
resetSupabaseClientsForTests();
resetRebatesCacheForTests();

const fallbackAb = await getMatchingRebatesAsync("AB", "Yes, I'm interested");
check(
  "returns fallback rebates without Supabase",
  fallbackAb.some((r) => r.id === "ab-ceip" && r.source === "fallback")
);
check(
  "route refuses without CRON_SECRET",
  (await syncRebatesRoute(new NextRequest("http://localhost/api/cron/sync-rebates"))).status === 401
);
check(
  "POST route refuses without CRON_SECRET",
  (
    await syncRebatesPostRoute(
      new NextRequest("http://localhost/api/cron/sync-rebates", { method: "POST" })
    )
  ).status === 401
);

// 3. Configure PGlite Supabase
process.env.SUPABASE_URL = "http://supabase.test";
process.env.SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test";
process.env.SUPABASE_SECRET_KEY = "sb_secret_test";
process.env.CRON_SECRET = "test-cron-secret";
resetSupabaseClientsForTests();
resetRebatesCacheForTests();

const admin = getSupabaseAdmin()!;

// Seed a recent case_studies success to prove sync_type='case_studies' does NOT block rebates
await admin.from("sync_runs").insert({
  started_at: "2026-11-26T00:00:00Z",
  finished_at: "2026-11-26T00:01:00Z",
  status: "success",
  trigger: "cron",
  sync_type: "case_studies",
});

// 4. Test scanRebatesForRegion filters out untrusted URLs from Gemini output
let stepCount = 0;
const fakeGeminiFetch = (async () => {
  stepCount++;
  if (stepCount === 1) {
    return new Response(
      JSON.stringify({
        candidates: [
          {
            content: { parts: [{ text: "CEIP Alberta and Canada Greener Homes Loan are active." }] },
            groundingMetadata: {
              groundingChunks: [
                { web: { uri: "https://ceip.abmunis.ca/" } },
                { web: { uri: "https://spam-contractor.example.com/deals" } },
              ],
            },
          },
        ],
      }),
      { status: 200, headers: { "content-type": "application/json" } }
    );
  }
  return new Response(
    JSON.stringify({
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify({
                  programs: [
                    {
                      slug: "ab-ceip",
                      name: "CEIP Alberta",
                      level: "Municipal",
                      province: "AB",
                      summary: "Property-tax clean energy financing.",
                      estimatedValue: "Up to 100%",
                      eligibilityNotes: "Participating municipalities.",
                      eligibleUpgrades: ["Heat Pump", "Insulation"],
                      url: "https://ceip.abmunis.ca/",
                      status: "active",
                    },
                    {
                      slug: "spam-deal",
                      name: "Fake Contractor Deal",
                      level: "Utility",
                      province: "AB",
                      summary: "Untrusted site.",
                      estimatedValue: "$500",
                      eligibilityNotes: "None",
                      url: "https://spam-contractor.example.com/deals",
                      status: "active",
                    },
                  ],
                }),
              },
            ],
          },
        },
      ],
    }),
    { status: 200, headers: { "content-type": "application/json" } }
  );
}) as typeof fetch;

const scanned = await scanRebatesForRegion(
  { code: "AB", label: "Alberta" },
  { apiKey: "fake-key", fetchImpl: fakeGeminiFetch }
);
check("keeps trusted domain and drops untrusted domain", scanned.length === 1 && scanned[0].slug === "ab-ceip", scanned);
check(
  "sourceUrls excludes untrusted domain",
  scanned[0].sourceUrls.length === 1 && scanned[0].sourceUrls[0] === "https://ceip.abmunis.ca/"
);

// 4b. Test HTTP 429 on google_search falls back to official page fetch + standard gemini-3.5-flash
let usedModelUrl = "";
let fallbackExtractionBody = "";
const fakeFallbackFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (url.includes("generativelanguage.googleapis.com") && !usedModelUrl) {
    usedModelUrl = url;
    return new Response(JSON.stringify({ error: { code: 429, status: "RESOURCE_EXHAUSTED" } }), {
      status: 429,
      headers: { "content-type": "application/json" },
    });
  }
  if (url.startsWith("https://ceip.abmunis.ca") || url.startsWith("https://www.calgary.ca") || url.startsWith("https://homes.changeforclimate.ca")) {
    return new Response(
      `<html><head><title>CEIP Alberta</title></head><body><main>${"Clean Energy Improvement Program property tax financing in Alberta municipalities. ".repeat(6)}</main></body></html>`,
      { status: 200, headers: { "content-type": "text/html" } }
    );
  }
  if (url.includes("generativelanguage.googleapis.com")) {
    fallbackExtractionBody = typeof init?.body === "string" ? init.body : "";
    return new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    programs: [
                      {
                        slug: "ab-ceip",
                        name: "CEIP Alberta",
                        level: "Municipal",
                        province: "AB",
                        summary: "Property-tax clean energy financing.",
                        estimatedValue: "Up to 100%",
                        eligibilityNotes: "Participating municipalities.",
                        eligibleUpgrades: ["Heat Pump", "Insulation"],
                        url: "https://ceip.abmunis.ca/",
                        status: "active",
                      },
                    ],
                  }),
                },
              ],
            },
          },
        ],
      }),
      { status: 200, headers: { "content-type": "application/json" } }
    );
  }
  throw new Error(`Unexpected URL in fallback test: ${url}`);
}) as typeof fetch;

const prevGeminiModel = process.env.GEMINI_MODEL;
delete process.env.GEMINI_MODEL;
const scannedFallback = await scanRebatesForRegion(
  { code: "AB", label: "Alberta" },
  {
    apiKey: "fake-key",
    fetchImpl: fakeFallbackFetch,
    existingPrograms: [
      {
        slug: "ab-ceip",
        name: "CEIP Alberta",
        province: "AB",
        url: "https://ceip.abmunis.ca/",
      },
    ],
  }
);
if (prevGeminiModel !== undefined) process.env.GEMINI_MODEL = prevGeminiModel;
check("defaults to gemini-3.5-flash when GEMINI_MODEL is unset", usedModelUrl.includes("gemini-3.5-flash"), usedModelUrl);
check("429 on google_search falls back to official pages", scannedFallback.length === 1 && scannedFallback[0].slug === "ab-ceip", scannedFallback);
check(
  "extraction prompt includes existing slug hints",
  fallbackExtractionBody.includes("ab-ceip (AB): CEIP Alberta"),
  fallbackExtractionBody.slice(0, 300)
);
check(
  "extraction prompt includes today's date for closed-intake checks",
  fallbackExtractionBody.includes(`Today's date is ${new Date().toISOString().slice(0, 10)}`),
  fallbackExtractionBody.slice(0, 300)
);
const parsedFallbackBody = JSON.parse(fallbackExtractionBody) as {
  generationConfig?: { responseSchema?: { required?: string[] } };
};
check(
  "extraction request enforces responseSchema",
  Boolean(parsedFallbackBody.generationConfig?.responseSchema?.required?.includes("programs")),
  parsedFallbackBody.generationConfig
);

// 5. Sync + 30-day guard
const day1 = new Date("2026-11-01T10:00:00Z");
const samplePrograms: ScannedRebateProgram[] = [
  {
    slug: "cghl",
    name: "Canada Greener Homes Loan",
    level: "Federal",
    province: "ALL",
    summary: "0% APR loan.",
    estimatedValue: "Up to $40,000",
    eligibilityNotes: "EnerGuide audit required.",
    eligibleUpgrades: ["Heat Pump", "Insulation"],
    url: "https://natural-resources.canada.ca/loan",
    sourceUrls: ["https://natural-resources.canada.ca/loan"],
    status: "active",
  },
  {
    slug: "ab-ceip",
    name: "CEIP Alberta",
    level: "Municipal",
    province: "AB",
    summary: "Property tax financing.",
    estimatedValue: "Up to 100%",
    eligibilityNotes: "Participating municipalities.",
    eligibleUpgrades: ["Air Sealing"],
    url: "https://ceip.abmunis.ca/",
    sourceUrls: ["https://ceip.abmunis.ca/"],
    status: "active",
  },
];

const res1 = await syncRebatePrograms(admin, {
  now: day1,
  trigger: "cron",
  scanRebates: async () => {
    geminiCalls++;
    return samplePrograms;
  },
});
check("first rebate sync succeeds despite case_studies sync", res1.status === "success" && res1.inserted === 2, res1);

const resWithin30 = await syncRebatePrograms(admin, {
  now: new Date("2026-11-15T10:00:00Z"),
  trigger: "cron",
  scanRebates: async () => {
    geminiCalls++;
    return samplePrograms;
  },
});
check("skips within 30 days with zero Gemini calls", resWithin30.status === "skipped" && geminiCalls === 1, { resWithin30, geminiCalls });

// 6. Reading rebates from Supabase via reader
resetRebatesCacheForTests();
const abFromDb = await getMatchingRebatesAsync("AB");
check(
  "reads Federal + AB rebates from Supabase",
  abFromDb.length === 2 && abFromDb.every((r) => r.source === "supabase" && Boolean(r.lastVerifiedAt)),
  abFromDb
);

const bcFromDb = await getMatchingRebatesAsync("BC");
check(
  "BC only receives Federal ALL program when no BC row exists",
  bcFromDb.length === 1 && bcFromDb[0].id === "cghl",
  bcFromDb
);

// 7. 31 days later: closed/removed program deactivated
const resAfter30 = await syncRebatePrograms(admin, {
  now: new Date("2026-12-02T10:00:00Z"),
  trigger: "cron",
  scanRebates: async () => {
    geminiCalls++;
    return [samplePrograms[0]]; // ab-ceip removed
  },
});
check("31 days later deactivates removed program", resAfter30.status === "success" && resAfter30.deactivated === 1 && geminiCalls === 2, resAfter30);

resetRebatesCacheForTests();
const abAfterDeactivate = await getMatchingRebatesAsync("AB");
check("deactivated program no longer returned", abAfterDeactivate.length === 1 && abAfterDeactivate[0].id === "cghl", abAfterDeactivate);

// 8. Month-2+ slug drift reconciliation
const reconciled = reconcileProgramSlugs(
  [
    { ...samplePrograms[0], slug: "canada-greener-homes-loan" },
    { ...samplePrograms[1], slug: "ceip-alberta" },
  ],
  [
    {
      slug: "cghl",
      name: "Canada Greener Homes Loan",
      province: "ALL",
      url: "https://natural-resources.canada.ca/loan",
    },
    {
      slug: "ab-ceip",
      name: "CEIP Alberta",
      province: "AB",
      url: "https://ceip.abmunis.ca/",
    },
  ]
);
check(
  "reconcileProgramSlugs remaps drifted slugs by name/prefix within province",
  reconciled.length === 2 && reconciled[0].slug === "cghl" && reconciled[1].slug === "ab-ceip",
  reconciled
);

const resDrifted = await syncRebatePrograms(admin, {
  now: new Date("2027-01-03T10:00:00Z"),
  trigger: "cron",
  scanRebates: async () => {
    geminiCalls++;
    return [{ ...samplePrograms[0], slug: "canada-greener-homes-loan" }];
  },
});
check(
  "syncRebatePrograms reconciles drifted slug without tripping 50% guard or duplicating",
  resDrifted.status === "success" &&
    resDrifted.inserted === 0 &&
    resDrifted.deactivated === 0 &&
    geminiCalls === 3,
  resDrifted
);

resetRebatesCacheForTests();
const dbAfterDrift = await getMatchingRebatesAsync("BC");
check(
  "original slug remains active without duplicate rows after drift",
  dbAfterDrift.length === 1 && dbAfterDrift[0].id === "cghl",
  dbAfterDrift
);

// 9. HTML nav/header/footer stripping & <main> extraction
const noisyHtml = `
  <html>
    <body>
      <header><nav>${"Home About Programs Contact Menu Item ".repeat(150)}</nav></header>
      <main>${"CleanBC Better Homes heat pump grant up to $6,000 for switching from fossil fuels. ".repeat(4)}</main>
      <footer>Copyright 2026 Province Footer Link</footer>
    </body>
  </html>
`;
const cleanedHtml = stripHtmlToText(noisyHtml);
check(
  "stripHtmlToText drops header/nav/footer and keeps <main> rebate text",
  !cleanedHtml.includes("Menu Item") &&
    !cleanedHtml.includes("Footer Link") &&
    cleanedHtml.includes("CleanBC Better Homes heat pump grant up to $6,000"),
  cleanedHtml.slice(0, 160)
);

// 10. Province dropout protection when another region's pages fail to fetch
await admin.from("rebate_programs").upsert(
  {
    slug: "bc-cleanbc",
    name: "CleanBC Better Homes",
    level: "Provincial",
    province: "BC",
    summary: "BC heat pump rebates.",
    estimated_value: "Up to $6,000",
    eligibility_notes: "BC homeowners.",
    eligible_upgrades: ["Heat Pump"],
    url: "https://www.betterhomesbc.ca/",
    source_urls: ["https://www.betterhomesbc.ca/"],
    status: "active",
    content_hash: "bc-hash",
    is_active: true,
    last_verified_at: "2027-01-03T10:00:00Z",
    updated_at: "2027-01-03T10:00:00Z",
  },
  { onConflict: "slug" }
);

const prevSearchGrounding = process.env.GEMINI_SEARCH_GROUNDING;
delete process.env.GEMINI_SEARCH_GROUNDING;
const partialFetch = (async (input: RequestInfo | URL) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (url.startsWith("https://ceip.abmunis.ca")) {
    return new Response(
      `<html><body><main>${"CEIP Alberta municipal clean energy financing program for Alberta homes. ".repeat(5)}</main></body></html>`,
      { status: 200, headers: { "content-type": "text/html" } }
    );
  }
  if (url.includes("generativelanguage.googleapis.com")) {
    return new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    programs: [
                      {
                        slug: "ab-ceip",
                        name: "CEIP Alberta",
                        level: "Municipal",
                        province: "AB",
                        summary: "Property tax financing.",
                        estimatedValue: "Up to 100%",
                        eligibilityNotes: "Participating municipalities.",
                        eligibleUpgrades: ["Air Sealing"],
                        url: "https://ceip.abmunis.ca/",
                        status: "active",
                      },
                    ],
                  }),
                },
              ],
            },
          },
        ],
      }),
      { status: 200, headers: { "content-type": "application/json" } }
    );
  }
  return new Response("Forbidden", { status: 403 });
}) as typeof fetch;

const resPartial = await syncRebatePrograms(admin, {
  now: new Date("2027-02-05T10:00:00Z"),
  trigger: "cron",
  scanOptions: { apiKey: "fake-key", fetchImpl: partialFetch },
});
if (prevSearchGrounding !== undefined) process.env.GEMINI_SEARCH_GROUNDING = prevSearchGrounding;

check(
  "sync succeeds without deactivating unfetched provinces",
  resPartial.status === "success" && resPartial.deactivated === 0,
  resPartial
);

resetRebatesCacheForTests();
const bcAfterPartial = await getMatchingRebatesAsync("BC");
check(
  "unfetched BC & Federal programs remain active after partial fetch",
  bcAfterPartial.some((r) => r.id === "cghl") && bcAfterPartial.some((r) => r.id === "bc-cleanbc"),
  bcAfterPartial
);

// 11. Safe Gemini JSON parsing (fenced objects, bare arrays, malformed JSON)
const fencedItems = parseGeminiProgramsJson('```json\n{"programs":[{"slug":"a"}]}\n```');
const bareArrayItems = parseGeminiProgramsJson('[{"slug":"b"}]');
let malformedError = "";
try {
  parseGeminiProgramsJson("{bad json");
} catch (err) {
  malformedError = err instanceof Error ? err.message : String(err);
}
check(
  "parseGeminiProgramsJson handles fenced JSON and bare arrays",
  fencedItems.length === 1 &&
    fencedItems[0].slug === "a" &&
    bareArrayItems.length === 1 &&
    bareArrayItems[0].slug === "b",
  { fencedItems, bareArrayItems }
);
check(
  "parseGeminiProgramsJson throws descriptive error on malformed JSON",
  malformedError.startsWith("Gemini returned invalid rebate JSON:"),
  malformedError
);

// 12. Multi-region scoping: sourceUrls stay within province & missing province is skipped
const prevGroundingForBatch = process.env.GEMINI_SEARCH_GROUNDING;
delete process.env.GEMINI_SEARCH_GROUNDING;
const qcLogisVertUrl =
  "https://www.hydroquebec.com/residential/energy-wise/financial-assistance/logisvert/";
const multiRegionFetch = (async (input: RequestInfo | URL) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (url.startsWith("https://www.canada.ca/")) {
    return new Response(
      `<html><body><main>${"Canada Greener Homes Loan interest-free financing for eligible residential deep retrofits. ".repeat(4)}</main></body></html>`,
      { status: 200, headers: { "content-type": "text/html" } }
    );
  }
  if (url.startsWith("https://www.hydroquebec.com/")) {
    return new Response(
      `<html><body><main>${"Hydro-Quebec LogisVert financial assistance for Quebec home heat pump and insulation retrofits. ".repeat(4)}</main></body></html>`,
      { status: 200, headers: { "content-type": "text/html" } }
    );
  }
  if (url.includes("generativelanguage.googleapis.com")) {
    return new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    programs: [
                      {
                        slug: "qc-logisvert",
                        name: "Hydro-Québec LogisVert",
                        level: "Utility",
                        province: "QC",
                        summary: "Quebec residential heat pump and energy efficiency grants.",
                        estimatedValue: "Up to $6,700",
                        eligibilityNotes: "Quebec homeowners.",
                        eligibleUpgrades: ["Heat Pump", "Insulation"],
                        url: qcLogisVertUrl,
                        status: "active",
                      },
                      {
                        slug: "missing-prov",
                        name: "Program Without Province",
                        level: "Provincial",
                        province: "",
                        summary: "Should be skipped in multi-region extraction.",
                        estimatedValue: "$500",
                        eligibilityNotes: "N/A",
                        eligibleUpgrades: [],
                        url: "https://www.canada.ca/en/test",
                        status: "active",
                      },
                    ],
                  }),
                },
              ],
            },
          },
        ],
      }),
      { status: 200, headers: { "content-type": "application/json" } }
    );
  }
  return new Response("Forbidden", { status: 403 });
}) as typeof fetch;

const multiRegionPrograms = await scanAllCanadianRebates({
  apiKey: "fake-key",
  fetchImpl: multiRegionFetch,
});
if (prevGroundingForBatch !== undefined) process.env.GEMINI_SEARCH_GROUNDING = prevGroundingForBatch;

check(
  "multi-region scan drops items missing a valid province instead of defaulting to ALL",
  multiRegionPrograms.length === 1 && multiRegionPrograms[0].slug === "qc-logisvert",
  multiRegionPrograms
);
check(
  "multi-region scan keeps sourceUrls scoped to each program's province",
  multiRegionPrograms[0].sourceUrls.includes(qcLogisVertUrl) &&
    multiRegionPrograms[0].sourceUrls.every((u) => u.includes("hydroquebec.com")) &&
    !multiRegionPrograms[0].sourceUrls.some((u) => u.includes("canada.ca")),
  multiRegionPrograms[0].sourceUrls
);

// 13. Exposed city, eligibleUpgrades, and deterministic (level, name) sort order
await admin.from("rebate_programs").upsert(
  [
    {
      slug: "ab-calgary-ceip",
      name: "Calgary Clean Energy Improvement Program",
      level: "Municipal",
      province: "AB",
      city: "Calgary",
      summary: "Municipal property-tax financing for Calgary homes.",
      estimated_value: "Up to $50,000",
      eligibility_notes: "Calgary residential property owners.",
      eligible_upgrades: ["Air Sealing", "Heat Pump", "Solar PV"],
      url: "https://www.calgary.ca/environment/programs/clean-energy-improvement-program.html",
      source_urls: ["https://www.calgary.ca/environment/programs/clean-energy-improvement-program.html"],
      status: "active",
      content_hash: "calgary-hash",
      is_active: true,
      last_verified_at: "2027-02-05T10:00:00Z",
      updated_at: "2027-02-05T10:00:00Z",
    },
    {
      slug: "ab-aaa-grant",
      name: "Alberta Attic Rebate",
      level: "Municipal",
      province: "AB",
      city: null,
      summary: "Municipal attic rebate.",
      estimated_value: "$1,500",
      eligibility_notes: "Alberta homes.",
      eligible_upgrades: ["Insulation"],
      url: "https://ceip.abmunis.ca/",
      source_urls: ["https://ceip.abmunis.ca/"],
      status: "active",
      content_hash: "aaa-hash",
      is_active: true,
      last_verified_at: "2027-02-05T10:00:00Z",
      updated_at: "2027-02-05T10:00:00Z",
    },
  ],
  { onConflict: "slug" }
);

clearRebatesCache();
const abSorted = await getMatchingRebatesAsync("AB");
const calgaryMatch = abSorted.find((r) => r.id === "ab-calgary-ceip");
const municipalOrder = abSorted.filter((r) => r.level === "Municipal").map((r) => r.name);
check(
  "getMatchingRebatesAsync returns city and eligibleUpgrades from Supabase",
  calgaryMatch?.city === "Calgary" &&
    Array.isArray(calgaryMatch?.eligibleUpgrades) &&
    calgaryMatch.eligibleUpgrades.includes("Heat Pump"),
  calgaryMatch
);
check(
  "getMatchingRebatesAsync sorts deterministically by level then name",
  municipalOrder.length === 3 &&
    municipalOrder[0] === "Alberta Attic Rebate" &&
    municipalOrder[1] === "CEIP Alberta" &&
    municipalOrder[2] === "Calgary Clean Energy Improvement Program",
  municipalOrder
);

// 14. Closed-intake safety net coerces "active" -> "closed" when notes state intake closed
const prevGroundingForClosed = process.env.GEMINI_SEARCH_GROUNDING;
delete process.env.GEMINI_SEARCH_GROUNDING;
const closedSafetyFetch = (async (input: RequestInfo | URL) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (url.startsWith("https://www.canada.ca/")) {
    return new Response(
      `<html><body><main>${"Oil to Heat Pump Affordability program application intake closed July 31, 2026. ".repeat(4)}</main></body></html>`,
      { status: 200, headers: { "content-type": "text/html" } }
    );
  }
  if (url.includes("generativelanguage.googleapis.com")) {
    return new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    programs: [
                      {
                        slug: "ohpa",
                        name: "Oil to Heat Pump Affordability Program",
                        level: "Federal",
                        province: "ALL",
                        summary: "Upfront grant for oil-heated homes.",
                        estimatedValue: "Up to $10,000",
                        eligibilityNotes: "Application intake closed July 31, 2026.",
                        eligibleUpgrades: ["Heat Pump"],
                        url: "https://www.canada.ca/en/environment-climate-change/services/energy-efficiency/home-energy-efficiency/canada-greener-homes-initiative/oil-heat-pump-affordability-program.html",
                        status: "active",
                      },
                    ],
                  }),
                },
              ],
            },
          },
        ],
      }),
      { status: 200, headers: { "content-type": "application/json" } }
    );
  }
  return new Response("Forbidden", { status: 403 });
}) as typeof fetch;

const closedSafetyPrograms = await scanAllCanadianRebates({
  apiKey: "fake-key",
  fetchImpl: closedSafetyFetch,
});
if (prevGroundingForClosed !== undefined) {
  process.env.GEMINI_SEARCH_GROUNDING = prevGroundingForClosed;
}
check(
  "closed-intake safety net marks active program with closed notes as closed",
  closedSafetyPrograms.length === 1 && closedSafetyPrograms[0].status === "closed",
  closedSafetyPrograms
);

await pg.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
