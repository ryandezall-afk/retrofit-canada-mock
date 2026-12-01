/**
 * Section 2 (Property Information) questions: postal code, ownership, home type, year built, and floor area.
 */

import type { QuestionConfig } from "@/types";
import { HOUSE_TYPES } from "@/lib/case-studies/options";
import { guideImage, officialOption, toOptions } from "./helpers";

export const propertyQuestions: QuestionConfig[] = [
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
];
