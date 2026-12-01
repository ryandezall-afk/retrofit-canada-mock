/**
 * Barrel module combining all six Retrofit AI questionnaire sections in presentation order
 * alongside visibility and validation helpers.
 */

import type { QuestionConfig } from "@/types";
import { suitabilityQuestions } from "./suitability";
import { propertyQuestions } from "./property";
import { envelopeQuestions } from "./envelope";
import { mechanicalQuestions } from "./mechanical";
import { energyComfortQuestions } from "./energy-comfort";
import { goalsBudgetQuestions } from "./goals-budget";

export {
  SLAB_ON_GRADE,
  OTHER_TEXT_MAX_LENGTH,
  isQuestionVisible,
  getVisibleQuestions,
  getAnswerKeys,
  getOptionLabel,
  validateQuestion,
} from "./helpers";

export const assessmentQuestions: QuestionConfig[] = [
  ...suitabilityQuestions,
  ...propertyQuestions,
  ...envelopeQuestions,
  ...mechanicalQuestions,
  ...energyComfortQuestions,
  ...goalsBudgetQuestions,
];
