/**
 * POST /api/advisor — Retrofit AI Assessment API Endpoint
 *
 * Request pipeline:
 *   1. Parse JSON body (`{ answers, useMock? }`) and validate/sanitize via `lib/advisor/validation.ts`
 *      (truncates postal codes to 3-character FSA before any AI or downstream use).
 *   2. Match up to 4 comparable residential Retrofit Canada case studies from the cached Supabase dataset.
 *   3. Load full before/after specs, upgrades, and narratives for those matched studies.
 *   4. Generate a phased Envelope-First retrofit plan with Gemini (`lib/advisor/gemini.ts`),
 *      automatically falling back to rule-based estimates if Gemini is unavailable or `useMock` is set.
 *
 * Responses: `200` with `RetrofitAssessmentResult`, or `400` with `{ error, fieldErrors }`.
 */

import { NextRequest, NextResponse } from "next/server";
import { getCaseStudyDetailsForPrompt } from "@/lib/case-studies/prompt-context";
import { generateRetrofitAssessment } from "@/lib/advisor/gemini";
import { findMatchingCaseStudies } from "@/lib/case-studies/matching";
import { validateAssessmentSubmission } from "@/lib/advisor/validation";

// Gemini can take a while to write a full plan; allow up to 60s on Vercel.
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  const payload =
    body && typeof body === "object" && "answers" in body
      ? (body as { answers: unknown; useMock?: boolean })
      : { answers: body, useMock: false };

  const validation = validateAssessmentSubmission(payload.answers);
  if (!validation.ok) {
    return NextResponse.json(
      {
        error: validation.message,
        fieldErrors: validation.errors,
      },
      { status: 400 }
    );
  }

  // Match against Retrofit Canada's case studies (read from Supabase, cached in memory for an hour)
  const { matches, cacheMeta } = await findMatchingCaseStudies(
    validation.data.answers,
    4
  );

  // Full before/after specs, upgrades and lessons for those matches, so Gemini can compare
  // the homeowner's answers against what similar homes actually did.
  const caseStudyDetails = await getCaseStudyDetailsForPrompt(
    matches.map((m) => m.slug).filter((slug): slug is string => Boolean(slug))
  );

  const assessment = await generateRetrofitAssessment({
    input: validation.data,
    matchedCaseStudies: matches,
    caseStudyDetails,
    cacheMeta,
    forceMock: Boolean(payload.useMock),
  });

  return NextResponse.json(assessment, { status: 200 });
}
