/**
 * Shared TypeScript types for Canadian rebate program scanning, extraction, and Supabase sync.
 */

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

export interface RegionTarget {
  code: string;
  label: string;
  sourceUrls?: string[];
}

export interface FetchedOfficialPage {
  regionCode: string;
  url: string;
  text: string;
}

export interface RawGeminiRebateItem {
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

export interface RebateScanBatchResult {
  programs: ScannedRebateProgram[];
  /** Provinces/regions that had at least one page fetched (or null when all regions were covered). */
  fetchedProvinces: Set<string> | null;
}
