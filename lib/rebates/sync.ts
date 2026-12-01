/**
 * Monthly Canadian Rebate Synchronization Pipeline (`rebate_programs` table)
 *
 * Flow (`syncRebatePrograms`):
 *   1. Throttle check: skips if a successful rebate sync ran within 30 days (unless `force: true`)
 *      or if another rebate sync is currently `"running"` (<15 min old).
 *   2. Loads active program references as slug hints, then runs `scanAllCanadianRebatesWithCoverage`.
 *   3. Reconciles drifted slugs (`reconcileProgramSlugs`) against existing active rows by normalized name/prefix.
 *   4. Province dropout protection & 50% deactivation guard: only evaluates deactivations for provinces
 *      whose pages were successfully fetched, and refuses to deactivate >50% of active records.
 *   5. Upserts changed rows by content hash, marks removed rows `closed` + `is_active = false`,
 *      and logs outcomes to `sync_runs` (`sync_type = "rebates"`).
 */

import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { scanAllCanadianRebatesWithCoverage } from "./gemini-extract";
import type {
  ExistingRebateReference,
  RebateScanBatchResult,
  RebateSyncOptions,
  RebateSyncResult,
  ScannedRebateProgram,
} from "./types";

/** Rebate programs are scanned at most once per this many days (unless forced). */
export const REBATE_SYNC_INTERVAL_DAYS = 30;
const STALE_RUN_MINUTES = 15;
const MAX_DEACTIVATE_SHARE = 0.5;
const DAY_MS = 24 * 60 * 60 * 1000;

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
