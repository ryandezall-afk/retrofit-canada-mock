import type {
  AnswerValue,
  QuestionConfig,
  QuestionImage,
  QuestionOption,
  QuestionnaireAnswers,
} from "@/types";
import {
  FOUNDATION_TYPES,
  HOUSE_TYPES,
  PRE_BUILDING_CONDITIONS,
  PROJECT_PRIORITIES,
} from "@/lib/retrofit-canada/options";

/**
 * Retrofit AI questionnaire, finalized with Retrofit Canada's notes (Nov 2026).
 *
 * Where Retrofit Canada asked us to match their case-study repository, the saved answer
 * value is the exact string from their API (lib/retrofit-canada/options.ts) and the label
 * is the friendlier wording shown to homeowners. That lets the advisor compare answers
 * directly with case-study fields (Type of Building, Foundation Type, Building Condition,
 * Project Priorities).
 */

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

function toOptions(items: readonly string[]): QuestionOption[] {
  return items.map((item) => ({ value: item, label: item }));
}

/**
 * An option whose saved value must be one of Retrofit Canada's official answers.
 * TypeScript rejects a value that isn't in `list`, so a typo can't break case-study matching.
 */
function officialOption<const T extends readonly string[]>(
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
function guideImage(path: string, alt: string, caption?: string): QuestionImage {
  return { src: `/images/retrofit-ai/${path}`, alt, caption };
}

/**
 * A photo from a published Retrofit Canada case study (served from their portal and resized
 * by next/image, see next.config.mjs). `caseStudy` is the case study's slug, for credits.
 */
function caseStudyPhoto(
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

const priorityOptions: QuestionOption[] = [
  officialOption(PROJECT_PRIORITIES, "Use non-toxic materials", "Use non-toxic materials"),
  officialOption(PROJECT_PRIORITIES, "Reduce Energy Consumption", "Reduce energy consumption"),
  officialOption(
    PROJECT_PRIORITIES,
    "Achieve Net Zero or Net Zero Ready",
    "Achieve net zero or net-zero ready",
    { description: "A home that produces (or is ready to produce) as much energy as it uses in a year." }
  ),
  officialOption(PROJECT_PRIORITIES, "Increase Thermal Comfort", "Increase thermal comfort", {
    description: "Fewer drafts and cold or hot rooms.",
  }),
  officialOption(PROJECT_PRIORITIES, "Improve Indoor Air Quality", "Improve indoor air quality"),
  officialOption(PROJECT_PRIORITIES, "Reduce GHG Emissions", "Reduce GHG emissions", {
    description: "Lower the greenhouse gas emissions from heating and powering your home.",
  }),
  officialOption(PROJECT_PRIORITIES, "Repair and/or Renew Exterior", "Repair and/or renew exterior"),
  officialOption(PROJECT_PRIORITIES, "Improve Home Value", "Improve home value"),
  officialOption(
    PROJECT_PRIORITIES,
    "Modernize Home and Living Space",
    "Modernize home and living space"
  ),
  officialOption(PROJECT_PRIORITIES, "Improved Resiliency", "Improved resiliency", {
    description: "Stay safe and comfortable during power outages, extreme heat, cold or storms.",
  }),
];

export const assessmentQuestions: QuestionConfig[] = [
  // 1. Retrofit Suitability Check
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

  // 2. Property Information
  {
    id: "postalCode",
    section: "Property Information",
    reviewLabel: "Postal code",
    prompt: "What is your property's postal code?",
    description:
      "Used to estimate local climate conditions and identify relevant regional rebate programs.",
    type: "text",
    required: true,
    placeholder: "e.g., T2N 1N4",
    maxLength: 7,
    uppercase: true,
  },
  {
    id: "ownership",
    section: "Property Information",
    reviewLabel: "Relationship to property",
    prompt: "What best describes your relationship to this property?",
    type: "single_choice",
    required: true,
    options: toOptions([
      "I own and live in this property",
      "I own this property and rent it to others",
      "I rent this property",
      "I manage this property on behalf of the owner",
      "Other",
    ]),
  },
  {
    id: "homeType",
    section: "Property Information",
    reviewLabel: "Home type",
    prompt: "What type of home is it?",
    description: "Pick the picture that looks most like your home.",
    type: "single_choice",
    required: true,
    layout: "grid",
    options: [
      officialOption(
        HOUSE_TYPES,
        "Single-Family Bungalow (incl. 1.5 Story)",
        "Single family bungalow (incl. 1.5 storey)",
        {
          shortLabel: "Bungalow",
          description: "One main floor (a 1.5 storey has rooms tucked under the roof).",
          image: guideImage("home-types/bungalow.svg", "One-storey bungalow"),
        }
      ),
      officialOption(HOUSE_TYPES, "Single-Family 2+ Stories", "Single family, 2+ storey", {
        shortLabel: "2+ storey",
        description: "Two or more full floors above ground.",
        image: guideImage("home-types/two-storey.svg", "Two-storey house"),
      }),
      officialOption(HOUSE_TYPES, "Single-Family Split-Level", "Single family, split level", {
        shortLabel: "Split level",
        description: "Floors staggered by half a level, with short stair runs between them.",
        image: guideImage("home-types/split-level.svg", "Split-level house"),
      }),
      officialOption(HOUSE_TYPES, "Single-Family Bi-Level", "Single family, bi-level", {
        shortLabel: "Bi-level",
        description:
          "Front door opens onto a landing between two floors; the lower floor is half below ground.",
        image: guideImage("home-types/bi-level.svg", "Bi-level house"),
      }),
      officialOption(HOUSE_TYPES, "Row/Townhouse", "Row / townhouse", {
        shortLabel: "Row / townhouse",
        description: "Three or more homes joined side by side.",
        image: guideImage("home-types/row-townhouse.svg", "Row of townhouses"),
      }),
      officialOption(HOUSE_TYPES, "Duplex or Semi-Detached", "Duplex or semi-detached", {
        shortLabel: "Duplex / semi",
        description: "Two homes sharing a wall (side by side) or a floor (up and down).",
        image: guideImage("home-types/duplex.svg", "Semi-detached duplex"),
      }),
      officialOption(HOUSE_TYPES, "Triplex", "Triplex", {
        description: "Three homes in one building.",
        image: guideImage("home-types/triplex.svg", "Triplex building"),
      }),
      officialOption(HOUSE_TYPES, "Apartment", "Apartment", {
        description: "A unit in a building with shared entrances and hallways.",
        image: guideImage("home-types/apartment.svg", "Apartment building"),
      }),
      officialOption(HOUSE_TYPES, "Mobile Home", "Mobile home", {
        description: "Built on a steel chassis so it can be moved; often a single long section.",
        image: guideImage("home-types/mobile-home.svg", "Mobile home"),
      }),
      officialOption(HOUSE_TYPES, "Manufactured Home", "Manufactured home", {
        shortLabel: "Manufactured",
        description: "Built in a factory in sections, then set on a permanent foundation.",
        image: guideImage("home-types/manufactured-home.svg", "Manufactured home"),
      }),
      { value: "Other", label: "Other" },
    ],
  },
  {
    id: "yearBuilt",
    section: "Property Information",
    reviewLabel: "Year built",
    prompt: "Approximately when was your home built?",
    type: "single_choice",
    required: true,
    options: [
      ...toOptions(["Pre-1950", "1950–1969", "1970–1989", "1990–2005", "2006–Present"]),
      {
        value: "Enter exact year",
        label: "Enter exact year",
        textField: "exactYear",
        textInput: "year",
        textLabel: "Year your home was built",
        textPlaceholder: "e.g., 1974",
      },
      { value: "I'm not sure", label: "I'm not sure" },
    ],
  },
  {
    id: "floorArea",
    section: "Property Information",
    reviewLabel: "Floor area",
    prompt: "What is your home's approximate floor area?",
    description:
      "Optional — an estimate is fine. Your property tax assessment or real-estate listing usually shows it.",
    type: "number",
    placeholder: "e.g., 1800",
    min: 0,
    allowUnknown: true,
    unknownLabel: "I don't know",
    unitField: "floorAreaUnit",
    defaultUnit: "sqft",
    unitOptions: [
      { value: "sqft", label: "sq. ft." },
      { value: "sqm", label: "sq. m." },
    ],
  },

  // 3. Insulation & Building Envelope
  {
    id: "foundationType",
    section: "Insulation & Building Envelope",
    reviewLabel: "Foundation",
    prompt: "What type of foundation or basement does your home have?",
    description:
      "Most foundations are poured concrete. A preserved wood foundation has below-ground walls built from treated wood studs and plywood, so an unfinished basement shows wood framing instead of concrete.",
    type: "single_choice",
    required: true,
    examples: [
      guideImage(
        "foundation/full-basement.svg",
        "Cross-section of a house with a full-height basement",
        "Full basement"
      ),
      guideImage(
        "foundation/crawl-space.svg",
        "Cross-section of a house with a short crawl space under the floor",
        "Crawl space"
      ),
      guideImage(
        "foundation/slab-on-grade.svg",
        "Cross-section of a house built on a concrete slab at ground level",
        "Slab on grade"
      ),
      guideImage(
        "foundation/preserved-wood.svg",
        "Concrete basement wall next to a preserved wood foundation wall",
        "Concrete vs. preserved wood walls"
      ),
    ],
    options: [
      officialOption(FOUNDATION_TYPES, "Concrete (Full Basement)", "Concrete (full basement)"),
      officialOption(FOUNDATION_TYPES, "Concrete (Crawl Space)", "Concrete (crawl space)"),
      officialOption(
        FOUNDATION_TYPES,
        "Preserved Wood (Full Basement)",
        "Preserved wood (full basement)"
      ),
      officialOption(
        FOUNDATION_TYPES,
        "Preserved Wood (Crawl Space)",
        "Preserved wood (crawl space)"
      ),
      officialOption(FOUNDATION_TYPES, SLAB_ON_GRADE, "Slab on grade"),
      { value: "Other", label: "Other" },
    ],
  },
  {
    id: "basementInsulation",
    section: "Insulation & Building Envelope",
    reviewLabel: "Basement insulation",
    prompt: "Is your basement or crawlspace insulated?",
    description:
      "If you're unsure, select \"I don't know.\" Our future AI assessment can use estimated values based on your home's characteristics.",
    type: "single_choice",
    required: true,
    options: [
      { value: "Interior insulation", label: "Yes (interior framing / foam)" },
      { value: "Exterior insulation", label: "Yes (exterior insulation)" },
      { value: "Uninsulated", label: "Uninsulated concrete / stone" },
      { value: "Unknown", label: "I don't know" },
    ],
    showIf: {
      questionId: "foundationType",
      notIn: ["", SLAB_ON_GRADE],
    },
  },
  {
    id: "basementFinished",
    section: "Insulation & Building Envelope",
    reviewLabel: "Basement finished",
    prompt: "Is your basement or crawlspace finished?",
    description: "Finished means it has walls, flooring and ceilings like the rest of the home.",
    type: "single_choice",
    required: true,
    options: toOptions(["Yes", "No", "Partially"]),
    showIf: {
      questionId: "foundationType",
      notIn: ["", SLAB_ON_GRADE],
    },
  },
  {
    id: "atticInsulation",
    section: "Insulation & Building Envelope",
    reviewLabel: "Attic insulation",
    prompt: "What is the current condition of your attic insulation?",
    description:
      "Look through the attic hatch with a flashlight and compare the insulation depth with the ceiling joists (the wooden beams). An estimate is fine. Don't walk on the insulation.",
    type: "single_choice",
    required: true,
    examples: [
      guideImage(
        "attic-insulation-levels.svg",
        "Attic insulation depths compared with the ceiling joists: joists visible under 6 inches, 6 to 12 inches, 12 to 18 inches, and over 18 inches",
        "Depth compared with the joists"
      ),
      caseStudyPhoto(
        "hat-coat-boot",
        "47/images/NXf82gbG9ynJNR9AkhIxvmQAQrDjWrPHpp1zBbWR.jpg",
        { width: 3024, height: 4032 },
        "Tape measure standing in attic insulation, reading over 20 inches",
        "Measuring with a tape: over 20 in (very high)",
        "50% 45%"
      ),
    ],
    options: toOptions([
      "Don't know / Never checked",
      "Low (less than 6 inches / joists visible)",
      "Moderate (6–12 inches)",
      "High (12–18 inches)",
      "Very high (18+ inches)",
      "Flat roof / Cathedral ceiling (no attic)",
      "I'm not sure",
    ]),
  },
  {
    id: "exteriorCladding",
    section: "Insulation & Building Envelope",
    reviewLabel: "Exterior cladding",
    prompt: "What type of cladding does your home have?",
    description: "Cladding is the outer layer on your exterior walls. Pick the one that covers most of your home.",
    type: "single_choice",
    required: true,
    layout: "grid",
    options: [
      {
        value: "Horizontal / lap siding",
        label: "Horizontal / lap siding (vinyl / aluminum / wood siding)",
        shortLabel: "Lap siding",
        description: "Long horizontal boards that overlap, in vinyl, aluminum or wood.",
        image: guideImage("cladding/lap-siding.svg", "Horizontal lap siding"),
      },
      {
        value: "Vertical / board and batten siding",
        label: "Vertical / board and batten siding",
        shortLabel: "Board and batten",
        description: "Vertical boards with narrow strips covering the joints.",
        image: guideImage("cladding/board-and-batten.svg", "Vertical board and batten siding"),
      },
      {
        value: "Wood shingles or shakes",
        label: "Wood shingles or shakes",
        shortLabel: "Shingles / shakes",
        description: "Small overlapping pieces of wood, laid in rows.",
        image: guideImage("cladding/shingles-shakes.svg", "Wood shingles on a wall"),
      },
      {
        value: "Panels / sheet cladding",
        label: "Panels / sheet cladding",
        shortLabel: "Panels",
        description: "Large flat sheets, such as fibre cement or metal panels.",
        image: guideImage("cladding/panels.svg", "Large flat cladding panels"),
      },
      {
        value: "Stucco",
        label: "Stucco",
        description: "A cement plaster finish, usually with a rough texture.",
        image: guideImage("cladding/stucco.svg", "Textured stucco wall"),
      },
      {
        value: "Brick / stone veneer",
        label: "Brick / stone veneer",
        shortLabel: "Brick / stone veneer",
        description: "A single layer of brick or stone over a wood-framed wall; all bricks show their long side.",
        image: guideImage("cladding/brick-veneer.svg", "Brick veneer laid in running bond"),
      },
      {
        value: "Solid brick / stone masonry",
        label: "Solid brick / stone masonry",
        shortLabel: "Solid masonry",
        description:
          "Thick walls of brick or stone. Look for rows of bricks laid with their short ends showing every few rows.",
        image: guideImage("cladding/solid-masonry.svg", "Solid brick wall with header bricks"),
      },
      { value: "Other", label: "Other" },
      { value: "I'm not sure", label: "I'm not sure" },
    ],
  },
  {
    id: "windowsOriginal",
    section: "Insulation & Building Envelope",
    reviewLabel: "Original windows",
    prompt: "Are your windows original windows from when the home was built?",
    type: "single_choice",
    required: true,
    options: toOptions(["Yes", "Possibly", "No", "Unsure"]),
  },
  {
    id: "windowType",
    section: "Insulation & Building Envelope",
    reviewLabel: "Windows",
    prompt: "What best describes the windows in your home?",
    description: "Consider the age and style of most of your windows.",
    type: "single_choice",
    required: true,
    options: toOptions([
      "Older single pane (wood / metal frame)",
      "Older double pane (wood / metal / vinyl frame)",
      "Modern double or triple pane (ENERGY STAR)",
      "Mixed / Some windows replaced",
      "I'm not sure",
    ]),
  },
  {
    id: "drafts",
    section: "Insulation & Building Envelope",
    reviewLabel: "Drafts",
    prompt: "Do you notice drafts around windows, doors, or baseboards?",
    description: "Think about how your home feels during colder months.",
    type: "single_choice",
    required: true,
    options: toOptions([
      "Noticeable drafts in winter",
      "Occasional / Minor drafts",
      "No noticeable drafts",
      "I'm not sure",
    ]),
  },

  // 4. Heating & Cooling
  {
    id: "heatingFuel",
    section: "Heating & Cooling",
    reviewLabel: "Heating fuel",
    prompt: "What is your home's primary heating fuel source?",
    description: "Select the energy source used to heat most of your home.",
    type: "single_choice",
    required: true,
    options: toOptions([
      "Natural Gas",
      "Electricity",
      "Heating Oil",
      "Propane",
      "Wood / Pellet",
      "Other",
      "I'm not sure",
    ]),
  },
  {
    id: "heatingEquipment",
    section: "Heating & Cooling",
    reviewLabel: "Heating equipment",
    prompt: "What type of heating equipment is currently installed?",
    description: "If you have multiple systems, select the one used most often.",
    type: "single_choice",
    required: true,
    options: toOptions([
      "Forced-air furnace",
      "Hydronic boiler (radiators / in-floor)",
      "Baseboard electric heaters",
      "Heat pump (central ducted)",
      "Heat pump (ductless mini-splits)",
      "Other",
      "I'm not sure",
    ]),
  },
  {
    id: "heatingAge",
    section: "Heating & Cooling",
    reviewLabel: "Heating system age",
    prompt: "Approximately how old is your heating system?",
    description:
      "An estimate is fine. Older equipment may offer opportunities for efficiency improvements.",
    type: "single_choice",
    required: true,
    options: toOptions([
      "Under 5 years",
      "5–10 years",
      "11–15 years",
      "16–20+ years",
      "I'm not sure",
    ]),
  },
  {
    id: "coolingSystem",
    section: "Heating & Cooling",
    reviewLabel: "Cooling system",
    prompt: "How do you cool your home during summer?",
    description: "Select the primary cooling method used in your home.",
    type: "single_choice",
    required: true,
    options: toOptions([
      "Central Air Conditioning",
      "Heat pump",
      "Window / Portable A/C units",
      "Open windows and fans only",
      "I'm not sure",
    ]),
  },
  {
    id: "waterHeating",
    section: "Heating & Cooling",
    reviewLabel: "Water heating",
    prompt: "How do you heat your domestic hot water?",
    description:
      "This refers to the equipment providing hot water for showers, sinks, and appliances. Check the vent pipe on top: a metal pipe going up means a standard gas tank; a plastic pipe with a fan motor means power-vented.",
    type: "single_choice",
    required: true,
    examplesLayout: "portrait",
    examples: [
      caseStudyPhoto(
        "59-Bungalow",
        "54/images/B2G7syUDrbRyNHwBKNnqSqyp7r97NthlA6MCKLLi.jpg",
        { width: 3024, height: 4032 },
        "Standard gas water heater with a metal vent pipe rising from the top",
        "Standard gas tank"
      ),
      {
        src: "https://live.staticflickr.com/3930/15227425687_8f8dfea1a4_b.jpg",
        alt: "Power-vented gas water heater with a fan motor and plastic vent pipe on top",
        caption: "Power-vented gas tank",
        credit: "Photo: The EnergySmart Academy (Flickr), CC0",
        width: 508,
        height: 598,
      },
      {
        src: "https://upload.wikimedia.org/wikipedia/commons/6/64/Rheem_Electric_Water_Heater_40_gal.jpg",
        alt: "Electric water heater with water lines and an electrical cable on top and no vent pipe",
        caption: "Electric tank",
        credit: "Photo: Steven Pavlov (Wikimedia Commons), CC BY-SA 4.0",
        width: 3024,
        height: 4032,
      },
      caseStudyPhoto(
        "calgaryinfillHVACretrofit",
        "75/images/sHpV1H7hRXsuiUG4HausAsRN2jq70B8X7NZpKGve.jpg",
        { width: 2252, height: 4000 },
        "Wall-mounted tankless gas water heater",
        "Tankless gas",
        "50% 15%"
      ),
      caseStudyPhoto(
        "59-Bungalow",
        "54/images/cJfEh2p0dFYxENVGStCNK2KvDOaRM5uwePwiT0L1.jpg",
        { width: 3024, height: 4032 },
        "Heat pump water heater with the fan unit built into the top of the tank",
        "Heat pump water heater"
      ),
    ],
    options: toOptions([
      "Standard gas tank (atmospheric vent)",
      "Power-vented gas tank",
      "Standard electric resistance tank",
      "Tankless / On-demand gas",
      "Heat pump water heater (hybrid)",
      "Other",
      "I'm not sure",
    ]),
  },
  {
    id: "electricalPanel",
    section: "Heating & Cooling",
    reviewLabel: "Electrical panel",
    prompt: "What is your home's main electrical service capacity?",
    description:
      "Look for the number printed on the main breaker, usually the large switch at the top of your electrical panel. You can also find it on utility documents. Do not remove the panel cover.",
    type: "single_choice",
    required: true,
    examples: [
      guideImage(
        "electrical-panel-main-breaker.svg",
        "Electrical panel with the main breaker at the top labelled 100",
        "The main breaker shows your service size (here, 100 A)"
      ),
    ],
    options: toOptions([
      "60 Amp (older)",
      "100 Amp",
      "200 Amp",
      "Other",
      "I'm not sure",
    ]),
  },

  // 5. Energy & Comfort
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

  // 6. Goals & Budget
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
