import { FUNDRAISING, ROOM_BOOKING, VEHICLE_CHECK } from "./imperial/caf-events";
import { CO_OPTING, CONSTITUTION, EMAIL, REPORT, SPACE_ACCESS, STORAGE } from "./imperial/caf-governance";
import { FUNDING, REFUND, SPONSORSHIP } from "./imperial/caf-money";
import type { FormDefinition } from "./types";

/** The 12 request types of Imperial's Committee Admin Form, in the order the form lists them. */
export const FORMS: readonly FormDefinition[] = [
  CONSTITUTION, REFUND, EMAIL, VEHICLE_CHECK, SPACE_ACCESS, ROOM_BOOKING, SPONSORSHIP, FUNDING, FUNDRAISING, STORAGE, CO_OPTING, REPORT,
];

export const FORM_ID = /^[a-z]+\.[a-z]+\.[a-z0-9-]{2,40}$/;

export const getForm = (id: string): FormDefinition | undefined => FORMS.find((f) => f.id === id);

/** The forms a process can be submitted through. */
export const formsForProcess = (processId: string): FormDefinition[] => FORMS.filter((f) => f.processIds.includes(processId));
