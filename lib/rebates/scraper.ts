/**
 * Fetches allowlisted official rebate portals and strips navigation, scripts,
 * headers, and footers to extract compact main-body text for Gemini analysis.
 */

import { isTrustedProgramUrl } from "./sources";
import type { FetchedOfficialPage, RegionTarget } from "./types";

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

export async function fetchOfficialPages(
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
