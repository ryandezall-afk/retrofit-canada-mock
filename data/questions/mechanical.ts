/**
 * Section 4 (Heating & Cooling) questions: heating fuel, equipment, age, cooling, water heating, and panel amps.
 */

import type { QuestionConfig } from "@/types";
import { caseStudyPhoto, guideImage, toOptions } from "./helpers";

export const mechanicalQuestions: QuestionConfig[] = [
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
];
