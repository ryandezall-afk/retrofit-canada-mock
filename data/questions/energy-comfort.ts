/**
 * Section 5 (Energy & Comfort) questions: utility bills, comfort issues, and secondary heating sources.
 */

import type { QuestionConfig } from "@/types";
import { toOptions } from "./helpers";

export const energyComfortQuestions: QuestionConfig[] = [
  {
    id: "electricityBill",
    section: "Energy & Comfort",
    reviewLabel: "Monthly electricity bill",
    prompt: "What is your average monthly electricity bill (CAD)?",
    description: "Optional — an estimate is fine, or leave blank to skip.",
    type: "number",
    placeholder: "e.g., 150",
    min: 0,
    step: 0.01,
    prefix: "$",
    suffix: "CAD / mo",
    allowUnknown: true,
    unknownLabel: "Skip / Not sure",
  },
  {
    id: "winterGasBill",
    section: "Energy & Comfort",
    reviewLabel: "Winter gas bill",
    prompt: "What is your average monthly natural gas bill during winter (CAD)?",
    description: "Optional — an estimate is fine, or leave blank to skip.",
    type: "number",
    placeholder: "e.g., 250",
    min: 0,
    step: 0.01,
    prefix: "$",
    suffix: "CAD / mo",
    allowUnknown: true,
    unknownLabel: "Skip / Not sure",
  },
  {
    id: "annualEnergyCost",
    section: "Energy & Comfort",
    reviewLabel: "Annual energy cost",
    prompt: "What is your total annual energy cost (CAD) — if known?",
    description: "Optional — leave blank if you entered monthly bills or aren't sure.",
    type: "number",
    placeholder: "e.g., 3600",
    min: 0,
    step: 0.01,
    prefix: "$",
    suffix: "CAD / yr",
    allowUnknown: true,
    unknownLabel: "Skip / Not sure",
  },
  {
    id: "comfortIssues",
    section: "Energy & Comfort",
    reviewLabel: "Comfort issues",
    prompt: "Do you experience any of these comfort or durability issues?",
    description: "Optional — select all that apply.",
    type: "multi_choice",
    options: [
      {
        value: "Certain rooms are too cold in winter or too hot in summer",
        label: "Certain rooms are too cold in winter or too hot in summer",
      },
      {
        value: "Drafts along exterior walls or floors",
        label: "Drafts along exterior walls or floors",
      },
      {
        value: "Excessive window condensation in winter",
        label: "Excessive window condensation in winter",
      },
      {
        value: "Ice damming or large icicles on the roof edge",
        label: "Ice damming or large icicles on the roof edge",
      },
      {
        value: "High indoor humidity or musty odors",
        label: "High indoor humidity or musty odors",
      },
      {
        value: "No issues / Comfortable year-round",
        label: "No issues / Comfortable year-round",
        exclusive: true,
      },
    ],
  },
  {
    id: "secondaryHeating",
    section: "Energy & Comfort",
    reviewLabel: "Secondary heating",
    prompt: "Do you regularly use a secondary heat source?",
    description:
      "Optional — for example, a fireplace or portable heater in addition to your primary heating system.",
    type: "single_choice",
    options: toOptions([
      "Gas fireplace",
      "Wood stove / Fireplace",
      "Electric space heaters",
      "None",
      "I'm not sure",
    ]),
  },
];
