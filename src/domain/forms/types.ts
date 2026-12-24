/**
 * A union form, described field by field, so Society OS can help a committee prepare the answers.
 * A committee member still fills in and submits the union's own form: nothing here is sent anywhere.
 */
export type FieldKind = "text" | "longtext" | "number" | "date" | "time" | "choice" | "multi" | "confirm" | "upload";

/** Shows a field only when another field has one of these answers. */
export interface ShowIf {
  field: string;
  in: readonly string[];
}

export interface FormField {
  /** Stable within its form. */
  id: string;
  /** The wording on the union's form, so the committee can find the box. */
  label: string;
  kind: FieldKind;
  required?: boolean;
  /** For `choice` and `multi`: the options exactly as the form lists them. */
  options?: readonly string[];
  help?: string;
  maxLength?: number;
  showIf?: ShowIf;
  /**
   * Personal data about a named person (a student number, a phone number). Society OS never stores
   * an answer for these: the pack tells the committee member to type it on the union's form.
   */
  enterOnForm?: boolean;
}

export interface FormDefinition {
  /** Stable, e.g. "imperial.caf.room-booking". */
  id: string;
  universityId: string;
  /** The processes this form is used for. */
  processIds: readonly string[];
  title: string;
  /** Where the form lives. A repository constant, never user input. */
  url: string;
  /** What to pick first on the union's form to reach these questions. */
  startWith: string;
  fields: readonly FormField[];
}

/** Stored answers: text for most fields, a list for `multi`. Never files, never `enterOnForm` fields. */
export type Answers = Record<string, string | string[]>;
