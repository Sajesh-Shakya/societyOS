import { cleanAnswers, visibleFields } from "./check";
import type { Answers, FormDefinition, FormField } from "./types";

export type SheetRowKind = "answer" | "blank" | "on-form" | "upload";

export interface SheetRow {
  field: FormField;
  kind: SheetRowKind;
  /** What to put in the box. Empty for anything Society OS does not hold. */
  value: string;
}

/**
 * The copy sheet: every question the union's form will show, in its order, with the prepared answer
 * beside it. A committee member copies each one across and submits the form themselves.
 */
export function copySheet(def: FormDefinition, raw: Answers): SheetRow[] {
  const answers = cleanAnswers(def, raw);
  return visibleFields(def, answers).map((field) => {
    if (field.kind === "upload") return { field, kind: "upload", value: "" };
    if (field.enterOnForm) return { field, kind: "on-form", value: "" };
    const answer = answers[field.id];
    const value = Array.isArray(answer) ? answer.join("; ") : (answer ?? "");
    return { field, kind: value ? "answer" : "blank", value };
  });
}

const NOTE: Record<Exclude<SheetRowKind, "answer">, string> = {
  blank: "(not answered yet)",
  "on-form": "(type this on the form: it is not kept in Society OS)",
  upload: "(attach the file on the form)",
};

/** Plain text of the sheet, for copying or printing. */
export function sheetText(def: FormDefinition, raw: Answers): string {
  const lines = copySheet(def, raw).map((row) => `${row.field.label}${row.field.required ? " *" : ""}\n  ${row.kind === "answer" ? row.value : NOTE[row.kind]}`);
  return [`${def.title}`, def.url, def.startWith, "", ...lines, "", "Prepared in Society OS. A committee member reviews this and submits the union's form."].join("\n");
}
