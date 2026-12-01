/**
 * Server-side sanitization and validation for homeowner questionnaire submissions.
 * Enforces option allowlists, caps free-text fields, strips hidden follow-ups, and
 * truncates Canadian postal codes to their 3-character FSA before AI or logging use.
 */

import {
  OTHER_TEXT_MAX_LENGTH,
  assessmentQuestions,
  getAnswerKeys,
  getVisibleQuestions,
  isQuestionVisible,
  validateQuestion,
} from "@/data/questions";
import { inferProvinceFromPostalCode } from "@/lib/case-studies/matching";
import type { QuestionnaireAnswers } from "@/types";

export interface ValidatedAssessmentInput {
  answers: QuestionnaireAnswers;
  postalFsa: string;
  province: string;
  yearBuiltLabel: string;
  floorAreaLabel: string;
  homeType: string;
  heatingFuel: string;
  budget: string;
}

export function extractPostalFsa(postalCode?: string): string {
  const clean = (postalCode ?? "").replace(/\s+/g, "").toUpperCase();
  return clean.slice(0, 3);
}

export function sanitizeAssessmentAnswers(
  raw: unknown
): QuestionnaireAnswers {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {};
  }

  const allowedKeys = new Set(assessmentQuestions.flatMap(getAnswerKeys));
  const otherTextKeys = new Set(
    assessmentQuestions.flatMap((q) =>
      (q.options ?? []).flatMap((option) => (option.textField ? [option.textField] : []))
    )
  );

  const sanitized: QuestionnaireAnswers = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!allowedKeys.has(key)) continue;

    if (typeof value === "string") {
      // Free-text "Other" answers are capped before they reach Gemini
      sanitized[key] = otherTextKeys.has(key)
        ? value.trim().slice(0, OTHER_TEXT_MAX_LENGTH)
        : value.trim();
    } else if (
      Array.isArray(value) &&
      value.every((item) => typeof item === "string")
    ) {
      sanitized[key] = value.map((item) => item.trim()).filter(Boolean);
    }
  }

  if (!sanitized.floorAreaUnit) {
    sanitized.floorAreaUnit = "sqft";
  }

  for (const q of assessmentQuestions) {
    // Drop answers to follow-up questions that are hidden by other answers
    if (q.showIf && !isQuestionVisible(q, sanitized)) {
      delete sanitized[q.id];
    }

    // Drop "Other" text when "Other" isn't selected
    const answer = sanitized[q.id];
    const selected = Array.isArray(answer) ? answer : [answer ?? ""];
    for (const option of q.options ?? []) {
      if (option.textField && !selected.includes(option.value)) {
        delete sanitized[option.textField];
      }
    }
  }

  return sanitized;
}

export function validateAssessmentSubmission(rawAnswers: unknown):
  | { ok: true; data: ValidatedAssessmentInput }
  | { ok: false; errors: Record<string, string>; message: string } {
  const answers = sanitizeAssessmentAnswers(rawAnswers);
  const visibleQuestions = getVisibleQuestions(assessmentQuestions, answers);
  const errors: Record<string, string> = {};

  for (const question of visibleQuestions) {
    const err = validateQuestion(question, answers[question.id], answers);
    if (err) {
      errors[question.id] = err;
    }
  }

  if (Object.keys(errors).length > 0) {
    return {
      ok: false,
      errors,
      message: "Please complete all required assessment fields before submitting.",
    };
  }

  const fullPostal =
    typeof answers.postalCode === "string" ? answers.postalCode : "";
  const postalFsa = extractPostalFsa(fullPostal);
  const province = inferProvinceFromPostalCode(fullPostal);

  // Strip full 6-character postal code before downstream AI/storage use (POC-4)
  const privacySafeAnswers: QuestionnaireAnswers = {
    ...answers,
    postalCode: postalFsa,
  };

  const yearBuiltLabel =
    answers.yearBuilt === "Enter exact year" &&
    typeof answers.exactYear === "string" &&
    answers.exactYear
      ? answers.exactYear
      : typeof answers.yearBuilt === "string" && answers.yearBuilt
        ? answers.yearBuilt
        : "Not specified";

  const floorAreaRaw =
    typeof answers.floorArea === "string" ? answers.floorArea : "";
  const floorUnit = answers.floorAreaUnit === "sqm" ? "sq. m." : "sq. ft.";
  const floorAreaLabel = floorAreaRaw
    ? `${floorAreaRaw} ${floorUnit}`
    : "Not specified";

  return {
    ok: true,
    data: {
      answers: privacySafeAnswers,
      postalFsa,
      province,
      yearBuiltLabel,
      floorAreaLabel,
      homeType:
        typeof answers.homeType === "string" &&
        answers.homeType &&
        answers.homeType !== "Other"
          ? answers.homeType
          : "Residential home",
      heatingFuel:
        typeof answers.heatingFuel === "string" && answers.heatingFuel
          ? answers.heatingFuel
          : "Not specified",
      budget:
        typeof answers.budget === "string" && answers.budget
          ? answers.budget
          : "Not specified",
    },
  };
}
