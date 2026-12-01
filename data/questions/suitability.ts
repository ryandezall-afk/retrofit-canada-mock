/**
 * Section 1 (Retrofit Suitability Check) questions: home condition, time in home, and planned repairs.
 */

import type { QuestionConfig } from "@/types";
import { PRE_BUILDING_CONDITIONS } from "@/lib/case-studies/options";
import { officialOption, toOptions } from "./helpers";

export const suitabilityQuestions: QuestionConfig[] = [
  {
    id: "homeCondition",
    section: "Retrofit Suitability Check",
    reviewLabel: "Home condition",
    prompt: "What is the current condition of your home?",
    description:
      "Think about upgrades made since your home was built. Performance upgrades improve energy use or comfort (insulation, windows, furnace); aesthetic upgrades change how it looks (paint, flooring, kitchen finishes).",
    type: "single_choice",
    required: true,
    options: [
      officialOption(PRE_BUILDING_CONDITIONS, "Original – No Upgrades", "No upgrades"),
      officialOption(
        PRE_BUILDING_CONDITIONS,
        "Original – Aesthetic Upgrades Only",
        "Aesthetic upgrades only"
      ),
      officialOption(
        PRE_BUILDING_CONDITIONS,
        "Original – Minor Performance Upgrades",
        "Minor performance upgrades"
      ),
      officialOption(
        PRE_BUILDING_CONDITIONS,
        "Original – Moderate Performance Upgrades",
        "Moderate performance upgrades"
      ),
      officialOption(
        PRE_BUILDING_CONDITIONS,
        "Original – Major Performance Upgrades",
        "Major performance upgrades"
      ),
      officialOption(
        PRE_BUILDING_CONDITIONS,
        "Original – Mixed Aesthetic & Performance Upgrades",
        "Mixed aesthetic and performance upgrades"
      ),
      officialOption(PRE_BUILDING_CONDITIONS, "Unknown / Not Assessed", "I'm not sure"),
    ],
  },
  {
    id: "stayingDuration",
    section: "Retrofit Suitability Check",
    reviewLabel: "Expected time in home",
    prompt: "How long do you expect to stay in this home?",
    type: "single_choice",
    required: true,
    options: toOptions([
      "Under 2 years",
      "2–5 years",
      "5–10 years",
      "10–20 years",
      "20+ years",
      "I'm not sure",
    ]),
  },
  {
    id: "plannedRepairs",
    section: "Retrofit Suitability Check",
    reviewLabel: "Planned repairs",
    prompt: "Are you planning any major home repairs?",
    description: "Optional — select all that apply.",
    type: "multi_choice",
    options: [
      { value: "Roof replacement", label: "Roof replacement" },
      { value: "Window replacement", label: "Window replacement" },
      { value: "Heating system replacement", label: "Heating system replacement" },
      { value: "Exterior siding replacement", label: "Exterior siding replacement" },
      {
        value: "No major repairs planned",
        label: "No major repairs planned",
        exclusive: true,
      },
      {
        value: "Other",
        label: "Other",
        textField: "plannedRepairsOther",
        textPlaceholder: "e.g., foundation crack repair",
      },
      { value: "Not sure", label: "Not sure", exclusive: true },
    ],
  },
];
