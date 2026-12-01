/**
 * Allowlisted official Canadian government, utility, and municipal rebate hosts,
 * regional scan targets, and program validation constants.
 */

import type { RebateLevel, RebateStatus, RegionTarget } from "./types";

const TRUSTED_EXACT_HOSTS = new Set([
  "abmunis.ca",
  "alberta.ca",
  "bchydro.com",
  "betterhomesbc.ca",
  "betterhomesottawa.ca",
  "calgary.ca",
  "canada.ca",
  "changeforclimate.ca",
  "cmhc-schl.gc.ca",
  "edmonton.ca",
  "efficiencymb.ca",
  "efficiencyns.ca",
  "enbridgegas.com",
  "fortisbc.com",
  "halifax.ca",
  "homerenovationsavings.ca",
  "hydroquebec.com",
  "nbpower.com",
  "ontario.ca",
  "ottawa.ca",
  "princeedwardisland.ca",
  "quebec.ca",
  "retrofitcanada.com",
  "saskatchewan.ca",
  "saskatoon.ca",
  "saskenergy.com",
  "saskpower.com",
  "saveenergynb.ca",
  "takechargenl.ca",
  "toronto.ca",
  "vancouver.ca",
  "yukon.ca",
]);

const TRUSTED_HOST_SUFFIXES = [
  ".canada.ca",
  ".gc.ca",
  ".cmhc-schl.gc.ca",
  ".alberta.ca",
  ".abmunis.ca",
  ".changeforclimate.ca",
  ".gov.bc.ca",
  ".gov.ab.ca",
  ".gov.on.ca",
  ".gov.sk.ca",
  ".gov.mb.ca",
  ".gov.ns.ca",
  ".gov.nb.ca",
  ".gov.pe.ca",
  ".gov.nl.ca",
  ".gov.nt.ca",
  ".gov.yk.ca",
  ".gouv.qc.ca",
  ".betterhomesbc.ca",
  ".betterhomesottawa.ca",
  ".homerenovationsavings.ca",
  ".efficiencyns.ca",
  ".efficiencymb.ca",
  ".bchydro.com",
  ".fortisbc.com",
  ".hydroquebec.com",
  ".enbridgegas.com",
  ".saskpower.com",
  ".saskenergy.com",
  ".nbpower.com",
  ".saveenergynb.ca",
  ".takechargenl.ca",
  ".retrofitcanada.com",
  ".calgary.ca",
  ".edmonton.ca",
  ".halifax.ca",
  ".ontario.ca",
  ".quebec.ca",
  ".saskatchewan.ca",
  ".saskatoon.ca",
  ".princeedwardisland.ca",
  ".yukon.ca",
];

/** Verifies a URL uses HTTPS and points to an official Canadian government, municipal, or utility domain. */
export function isTrustedProgramUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    if (TRUSTED_EXACT_HOSTS.has(host)) return true;
    return TRUSTED_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix));
  } catch {
    return false;
  }
}

export const VALID_LEVELS = new Set<RebateLevel>(["Federal", "Provincial", "Municipal", "Utility"]);
export const VALID_STATUSES = new Set<RebateStatus>(["active", "waitlist", "closed"]);

export const VALID_PROVINCES = new Set([
  "ALL",
  "AB",
  "BC",
  "ON",
  "QC",
  "NS",
  "SK",
  "MB",
  "NB",
  "PE",
  "NL",
  "YT",
  "NT",
  "NU",
]);

export const REGION_TARGETS: RegionTarget[] = [
  {
    code: "ALL",
    label: "Federal / Canada-wide residential retrofit loans and grants (such as Canada Greener Homes Loan, OHPA, Canada Greener Homes Affordability Program)",
    sourceUrls: [
      "https://www.canada.ca/en/environment-climate-change/services/energy-efficiency/home-energy-efficiency/canada-greener-homes-initiative.html",
      "https://www.canada.ca/en/environment-climate-change/services/energy-efficiency/home-energy-efficiency/canada-greener-homes-initiative/canada-greener-homes-loan.html",
      "https://www.canada.ca/en/environment-climate-change/services/energy-efficiency/home-energy-efficiency/canada-greener-homes-initiative/oil-heat-pump-affordability-program.html",
      "https://www.canada.ca/en/environment-climate-change/services/energy-efficiency/home-energy-efficiency/canada-greener-homes-initiative/canada-greener-homes-affordability-program.html",
    ],
  },
  {
    code: "AB",
    label: "Alberta & municipal residential retrofit programs (such as CEIP Alberta, Calgary, Edmonton Change Homes for Climate, utility rebates)",
    sourceUrls: [
      "https://ceip.abmunis.ca/",
      "https://www.calgary.ca/environment/programs/clean-energy-improvement-program.html",
      "https://homes.changeforclimate.ca/",
    ],
  },
  {
    code: "BC",
    label: "British Columbia residential retrofit rebates and loans (such as CleanBC Better Homes, BC Hydro, FortisBC)",
    sourceUrls: [
      "https://www.betterhomesbc.ca/",
      "https://www.bchydro.com/powersmart/residential/rebates-programs.html",
      "https://www.fortisbc.com/rebates-and-energy-savings/rebates-and-offers",
    ],
  },
  {
    code: "ON",
    label: "Ontario provincial and municipal residential retrofit rebates and loans (Home Renovation Savings, Enbridge Gas, Toronto HELP, Better Homes Ottawa)",
    sourceUrls: [
      "https://www.homerenovationsavings.ca/",
      "https://www.enbridgegas.com/ontario/rebates-energy-conservation",
      "https://www.toronto.ca/services-payments/water-environment/environmental-grants-incentives/home-energy-loan-program-help/",
      "https://betterhomesottawa.ca/",
    ],
  },
  {
    code: "NS",
    label: "Nova Scotia provincial and municipal residential energy efficiency rebates and solar financing (Efficiency Nova Scotia, Solar City Halifax)",
    sourceUrls: [
      "https://www.efficiencyns.ca/",
      "https://www.halifax.ca/home-property/solar-projects/about-solar-city",
    ],
  },
  {
    code: "MB",
    label: "Manitoba residential energy efficiency rebates and home upgrade programs (Efficiency Manitoba)",
    sourceUrls: ["https://www.efficiencymb.ca/"],
  },
  {
    code: "QC",
    label: "Quebec residential retrofit rebates and heat pump grants (Hydro-Québec LogisVert and residential energy-efficiency programs)",
    sourceUrls: [
      "https://www.hydroquebec.com/residential/energy-wise/",
      "https://www.hydroquebec.com/residential/energy-wise/financial-assistance/logisvert/",
    ],
  },
  {
    code: "NB",
    label: "New Brunswick residential home energy efficiency and heat pump rebates (NB Power / Save Energy NB)",
    sourceUrls: ["https://www.saveenergynb.ca/en/save-energy/residential/"],
  },
  {
    code: "NL",
    label: "Newfoundland and Labrador residential energy efficiency and insulation rebates (takeCHARGE NL)",
    sourceUrls: ["https://takechargenl.ca/residential/"],
  },
];
