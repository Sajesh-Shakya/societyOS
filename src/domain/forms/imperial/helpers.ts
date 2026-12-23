import type { FormDefinition, FormField } from "../types";
import { COMMITTEE_ADMIN_FORM_URL } from "../../processes/imperial/sources";

export const YES_NO = ["Yes", "No"] as const;

/** A Committee Admin Form request type. Every one starts with the same picker on the union's form. */
export const caf = (slug: string, requestType: string, processIds: readonly string[], fields: readonly FormField[]): FormDefinition => ({
  id: `imperial.caf.${slug}`,
  universityId: "imperial",
  processIds,
  title: requestType,
  url: COMMITTEE_ADMIN_FORM_URL,
  startWith: `Under "What do you need support with?" choose "${requestType}".`,
  fields,
});
