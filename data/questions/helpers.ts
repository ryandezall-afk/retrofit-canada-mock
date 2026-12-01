/**
 * Retrofit AI questionnaire helpers, validation, and shared option builders (finalized Nov 2026).
 *
 * Where Retrofit Canada asked us to match their case-study repository, the saved answer
 * value is the exact string from their API (lib/case-studies/options.ts) and the label
 * is the friendlier wording shown to homeowners. That lets the advisor compare answers
 * directly with case-study fields (Type of Building, Foundation Type, Building Condition,
 * Project Priorities).
 */

import type {
  AnswerValue,
  QuestionConfig,
  QuestionImage,
  QuestionOption,
  QuestionnaireAnswers,
} from "@/types";
import { FOUNDATION_TYPES, PROJECT_PRIORITIES } from "@/lib/case-studies/options";

/** Saved value for "Slab on grade" (Retrofit Canada's spelling). */
export const SLAB_ON_GRADE: (typeof FOUNDATION_TYPES)[number] = "Slab-on-Grade";

/** Longest text a homeowner can type into an "Other" box. */
export const OTHER_TEXT_MAX_LENGTH = 100;

export function isQuestionVisible(
  question: QuestionConfig,
  answers: QuestionnaireAnswers
): boolean {
  if (!question.showIf) return true;

  const raw = answers[question.showIf.questionId];
  const depValue = Array.isArray(raw) ? raw.join(",") : (raw ?? "");

  if (question.showIf.equals !== undefined) {
    return depValue === question.showIf.equals;
  }
  if (question.showIf.notEquals !== undefined) {
    return depValue !== question.showIf.notEquals;
  }
  if (question.showIf.notIn !== undefined) {
    return !question.showIf.notIn.includes(depValue);
  }
  return true;
}

export function getVisibleQuestions(
  questions: QuestionConfig[],
  answers: QuestionnaireAnswers
): QuestionConfig[] {
  return questions.filter((question) => isQuestionVisible(question, answers));
}

/** Every answer key a question can save: its id, its unit field, and any "Other" text boxes. */
export function getAnswerKeys(question: QuestionConfig): string[] {
  const keys = [question.id];
  if (question.unitField) keys.push(question.unitField);
  for (const option of question.options ?? []) {
    if (option.textField) keys.push(option.textField);
  }
  return keys;
}

/** The option label for a saved value (falls back to the value itself). */
export function getOptionLabel(question: QuestionConfig, value: string): string {
  return question.options?.find((option) => option.value === value)?.label ?? value;
}

const CANADIAN_POSTAL_CODE_REGEX = /^[A-Z]\d[A-Z]\s?\d[A-Z]\d$/;

export function validateQuestion(
  question: QuestionConfig,
  value: AnswerValue | undefined,
  answers: QuestionnaireAnswers = {}
): string | null {
  const textValue = typeof value === "string" ? value.trim() : "";
  const isEmpty =
    value === undefined ||
    (Array.isArray(value) ? value.length === 0 : textValue === "");

  if (isEmpty) {
    if (!question.required) return null;

    if (question.type === "single_choice") {
      return "Please select an option before continuing.";
    }
    if (question.type === "multi_choice") {
      return "Please select at least one option before continuing.";
    }
    return "Please enter an answer before continuing.";
  }

  // Choices must be from the list (guards against stale drafts and tampered requests)
  if (question.type === "single_choice" || question.type === "multi_choice") {
    const allowed = new Set((question.options ?? []).map((option) => option.value));
    const chosen = Array.isArray(value) ? value : [textValue];
    if (chosen.some((choice) => !allowed.has(choice))) {
      return "Please select one of the listed options.";
    }
  }

  if (question.id === "postalCode") {
    if (!CANADIAN_POSTAL_CODE_REGEX.test(textValue.toUpperCase())) {
      return "Please enter a valid Canadian postal code (e.g., T2N 1N4).";
    }
  }

  if (question.type === "number") {
    const num = Number(textValue);
    if (Number.isNaN(num)) {
      return "Please enter a valid number.";
    }
    if (question.min !== undefined && num < question.min) {
      return `Please enter a value of ${question.min} or greater.`;
    }
    if (question.max !== undefined && num > question.max) {
      return `Please enter a value of ${question.max} or less.`;
    }
  }

  // A selected "Other" option needs its short answer filled in.
  const selected = Array.isArray(value) ? value : [textValue];
  for (const option of question.options ?? []) {
    if (!option.textField || !selected.includes(option.value)) continue;
    const otherText = answers[option.textField];
    const text = typeof otherText === "string" ? otherText.trim() : "";
    if (option.textInput === "year") {
      const year = Number(text);
      const thisYear = new Date().getFullYear();
      if (!/^\d{4}$/.test(text) || year < 1800 || year > thisYear) {
        return `Please enter a year between 1800 and ${thisYear} (e.g., 1974).`;
      }
      continue;
    }
    if (!text) {
      return `Please describe "${option.label}" or unselect it.`;
    }
    if (text.length > OTHER_TEXT_MAX_LENGTH) {
      return `Please keep "${option.label}" under ${OTHER_TEXT_MAX_LENGTH} characters.`;
    }
  }

  return null;
}

export function toOptions(items: readonly string[]): QuestionOption[] {
  return items.map((item) => ({ value: item, label: item }));
}

/**
 * An option whose saved value must be one of Retrofit Canada's official answers.
 * TypeScript rejects a value that isn't in `list`, so a typo can't break case-study matching.
 */
export function officialOption<const T extends readonly string[]>(
  list: T,
  value: T[number],
  label: string,
  extra: Partial<QuestionOption> = {}
): QuestionOption {
  if (!list.includes(value)) {
    throw new Error(`"${value}" is not an official Retrofit Canada answer.`);
  }
  return { value, label, ...extra };
}

/** Guide pictures live in public/images/retrofit-ai (see public/images/retrofit-ai/CREDITS.md). */
export function guideImage(
  path: string,
  alt: string,
  caption?: string
): QuestionImage {
  return { src: `/images/retrofit-ai/${path}`, alt, caption };
}

/**
 * A photo from a published Retrofit Canada case study (served from their portal and resized
 * by next/image, see next.config.mjs). `caseStudy` is the case study's slug, for credits.
 */
export function caseStudyPhoto(
  caseStudy: string,
  path: string,
  size: { width: number; height: number },
  alt: string,
  caption: string,
  position?: string
): QuestionImage & { caseStudy: string } {
  return {
    src: `https://portal.retrofitcanada.com/storage/caseStudy/${path}`,
    alt,
    caption,
    position,
    caseStudy,
    credit: `Photo: Retrofit Canada case study (${caseStudy})`,
    ...size,
  };
}

export const priorityOptions: QuestionOption[] = [
  officialOption(
    PROJECT_PRIORITIES,
    "Use non-toxic materials",
    "Use non-toxic materials"
  ),
  officialOption(
    PROJECT_PRIORITIES,
    "Reduce Energy Consumption",
    "Reduce energy consumption"
  ),
  officialOption(
    PROJECT_PRIORITIES,
    "Achieve Net Zero or Net Zero Ready",
    "Achieve net zero or net-zero ready",
    {
      description:
        "A home that produces (or is ready to produce) as much energy as it uses in a year.",
    }
  ),
  officialOption(
    PROJECT_PRIORITIES,
    "Increase Thermal Comfort",
    "Increase thermal comfort",
    {
      description: "Fewer drafts and cold or hot rooms.",
    }
  ),
  officialOption(
    PROJECT_PRIORITIES,
    "Improve Indoor Air Quality",
    "Improve indoor air quality"
  ),
  officialOption(
    PROJECT_PRIORITIES,
    "Reduce GHG Emissions",
    "Reduce GHG emissions",
    {
      description:
        "Lower the greenhouse gas emissions from heating and powering your home.",
    }
  ),
  officialOption(
    PROJECT_PRIORITIES,
    "Repair and/or Renew Exterior",
    "Repair and/or renew exterior"
  ),
  officialOption(PROJECT_PRIORITIES, "Improve Home Value", "Improve home value"),
  officialOption(
    PROJECT_PRIORITIES,
    "Modernize Home and Living Space",
    "Modernize home and living space"
  ),
  officialOption(
    PROJECT_PRIORITIES,
    "Improved Resiliency",
    "Improved resiliency",
    {
      description:
        "Stay safe and comfortable during power outages, extreme heat, cold or storms.",
    }
  ),
];
