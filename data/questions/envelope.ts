/**
 * Section 3 (Insulation & Building Envelope) questions: foundation, basement, attic, cladding, windows, and drafts.
 */

import type { QuestionConfig } from "@/types";
import { FOUNDATION_TYPES } from "@/lib/case-studies/options";
import {
  SLAB_ON_GRADE,
  caseStudyPhoto,
  guideImage,
  officialOption,
  toOptions,
} from "./helpers";

export const envelopeQuestions: QuestionConfig[] = [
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
];
