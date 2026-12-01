/**
 * Section 6 (Goals & Budget) questions: top retrofit priorities, anticipated budget, financing interest, and timeline.
 */

import type { QuestionConfig } from "@/types";
import { priorityOptions, toOptions } from "./helpers";

export const goalsBudgetQuestions: QuestionConfig[] = [
  {
    id: "firstPriority",
    section: "Goals & Budget",
    reviewLabel: "First priority",
    prompt: "What is your #1 most important priority for retrofitting?",
    description: "We use this to find Retrofit Canada case studies with similar goals.",
    type: "single_choice",
    required: true,
    options: priorityOptions,
  },
  {
    id: "secondPriority",
    section: "Goals & Budget",
    reviewLabel: "Second priority",
    prompt: "What is your #2 second most important priority for retrofitting?",
    description: "Optional — you can skip this if you only have one main priority.",
    type: "single_choice",
    allowUnknown: true,
    unknownLabel: "Skip second priority",
    excludeSelectedFrom: "firstPriority",
    options: priorityOptions,
  },
  {
    id: "budget",
    section: "Goals & Budget",
    reviewLabel: "Budget",
    prompt: "What is your anticipated budget for home upgrades?",
    description:
      "Choose the range that best represents what you are comfortable spending.",
    type: "single_choice",
    required: true,
    options: toOptions([
      "Under $5,000",
      "$5,000–$14,999",
      "$15,000–$29,999",
      "$30,000–$49,999",
      "$50,000–$99,999",
      "$100,000 or more",
      "I would only consider upgrades if fully covered by grants, financing, or other programs",
      "I'm not sure yet",
    ]),
  },
  {
    id: "financing",
    section: "Goals & Budget",
    reviewLabel: "Financing interest",
    prompt:
      "Are you interested in low-interest financing or municipal clean energy loans?",
    description:
      "Some programs, such as Clean Energy Improvement Programs (CEIP), may offer financing for eligible property upgrades. Availability depends on location and program requirements.",
    type: "single_choice",
    required: true,
    options: toOptions([
      "Yes, I'm interested",
      "Maybe / Tell me more",
      "No, I prefer cash or other financing",
      "I'm not sure",
    ]),
  },
  {
    id: "timeline",
    section: "Goals & Budget",
    reviewLabel: "Upgrade timeline",
    prompt: "When are you planning to start your upgrades?",
    type: "single_choice",
    required: true,
    options: toOptions([
      "Within the next 3 months",
      "3–12 months from now",
      "1–3 years from now",
      "More than 3 years from now",
      "No specific timeline yet",
      "I'm not sure",
    ]),
  },
];
