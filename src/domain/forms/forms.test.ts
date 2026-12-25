import { describe, expect, it } from "vitest";
import { addWorkingDays } from "../calendar/working-days";
import { getProcess } from "../processes/registry";
import { submitByDate } from "../processes/request";
import { AnswersSchema, checkAnswers, cleanAnswers, isStored, visibleFields, yearEnd } from "./check";
import { FORM_ID, FORMS, formsForProcess, getForm } from "./registry";
import { copySheet, sheetText } from "./sheet";

const ctx = { today: "2027-03-01" };
const form = (slug: string) => getForm(`imperial.caf.${slug}`)!;
const ids = (fields: Array<{ id: string }>) => fields.map((f) => f.id);

describe("form registry", () => {
  it("covers the 12 request types of the Committee Admin Form, in its order", () => {
    expect(FORMS.map((f) => f.title)).toEqual([
      "Constitution Submission", "Refunds", "Email Management", "Vehicle Check Form", "Space Access Request", "Room Booking",
      "Sponsorship Agreement", "Funding Applications", "Fundraising Request", "Requesting Storage", "Co-Opting", "Submitting a Report",
    ]);
  });

  it("has unique ids, a fixed union URL and real processes", () => {
    expect(new Set(FORMS.map((f) => f.id)).size).toBe(FORMS.length);
    for (const f of FORMS) {
      expect(f.id).toMatch(FORM_ID);
      expect(f.url).toBe("https://www.cognitoforms.com/ICUActivities/COMMITTEEADMINFORM202627");
      expect(f.startWith).toContain(f.title);
      expect(f.processIds.length).toBeGreaterThan(0);
      for (const id of f.processIds) expect(getProcess(id), `${f.id} -> ${id}`).toBeDefined();
    }
  });

  it("has well-formed fields whose show rules point backwards at real options", () => {
    for (const f of FORMS) {
      const seen = new Map<string, (typeof f.fields)[number]>();
      for (const field of f.fields) {
        const where = `${f.id} ${field.id}`;
        expect(seen.has(field.id), where).toBe(false);
        expect(field.id, where).toMatch(/^[a-z0-9-]{1,60}$/);
        expect(field.label.trim().length, where).toBeGreaterThan(0);
        if (["choice", "multi", "confirm"].includes(field.kind)) expect(field.options?.length ?? 0, where).toBeGreaterThan(0);
        else expect(field.options, where).toBeUndefined();
        if (field.kind === "confirm" && !field.enterOnForm) expect(field.options, where).toHaveLength(1);
        if (field.showIf) {
          const controller = seen.get(field.showIf.field);
          expect(controller, where).toBeDefined();
          for (const v of field.showIf.in) expect(controller!.options, where).toContain(v);
        }
        seen.set(field.id, field);
      }
    }
  });

  it("never keeps personal details or files", () => {
    const personal = FORMS.flatMap((f) => f.fields.filter((x) => x.enterOnForm).map((x) => `${f.id}:${x.id}`));
    expect(personal).toEqual(expect.arrayContaining([
      "imperial.caf.co-opting:new-member", "imperial.caf.refund:student", "imperial.caf.refund:order",
      "imperial.caf.vehicle-check:drivers", "imperial.caf.vehicle-check:organiser-phone",
      "imperial.caf.sponsorship:contact-name", "imperial.caf.sponsorship:contact-email", "imperial.caf.constitution:signature",
    ]));
    for (const f of FORMS) {
      for (const field of f.fields) {
        // Any question that asks for a CID, a phone number or a named person must be typed on the form.
        if (/\bCID\b|contact number|mobile|full name|student who/i.test(`${field.label} ${field.kind === "upload" ? "" : (field.help ?? "")}`) && field.kind !== "upload" && field.kind !== "multi" && field.kind !== "choice") {
          expect(isStored(field), `${f.id} ${field.id}`).toBe(false);
        }
      }
    }
  });

  it("finds the forms for a process", () => {
    expect(ids(formsForProcess("imperial.room-booking"))).toEqual(["imperial.caf.room-booking"]);
    expect(ids(formsForProcess("imperial.space-access"))).toEqual(["imperial.caf.email", "imperial.caf.space-access", "imperial.caf.storage"]);
    expect(formsForProcess("imperial.claim")).toEqual([]);
  });
});

describe("visibleFields", () => {
  it("shows a question only when its controlling answer matches", () => {
    const refund = form("refund");
    expect(ids(visibleFields(refund, {}))).toEqual(["type", "product", "cost", "reason", "other"]);
    expect(ids(visibleFields(refund, { type: "Individual Refund" }))).toEqual(["type", "product", "cost", "amount", "student", "order", "reason", "other"]);
    expect(ids(visibleFields(refund, { type: "Mass Refund (All Purchases)" }))).toEqual(["type", "product", "cost", "mass-file", "reason", "other"]);
    expect(ids(visibleFields(refund, { type: "Mass Refund (All Purchases - Partial Amount)" }))).toContain("amount");
  });

  it("hides a chain when its first link is hidden", () => {
    const fundraising = form("fundraising");
    // A stale "Yes" on a hidden question must not reveal what depends on it.
    expect(ids(visibleFields(fundraising, { for: "Our Student Group only", "has-charity-number": "Yes" }))).not.toContain("charity-number");
    expect(ids(visibleFields(fundraising, { for: "A UK Registered Charity", "has-charity-number": "Yes" }))).toContain("charity-number");
    expect(ids(visibleFields(fundraising, { for: "A UK Registered Charity" }))).not.toContain("split");
    expect(ids(visibleFields(fundraising, { for: "More than one UK Registered Charity" }))).not.toContain("specific-purpose");
  });

  it("matches any picked option of a multi-select and shows one fund at a time", () => {
    const funding = form("funding");
    const prefixes = (fund: string) => [...new Set(ids(visibleFields(funding, { fund })).map((id) => id.split("-")[0]))];
    expect(prefixes("Harlington Fund")).toEqual(["fund", "h"]);
    expect(prefixes("Activity Development Fund (ADF)")).toEqual(["fund", "a"]);
    expect(prefixes("Trips Fund")).toEqual(["fund", "t"]);
    expect(prefixes("Expanding Reach Fund")).toEqual(["fund", "r"]);
  });

  it("splits the vehicle check into collecting and returning", () => {
    const vehicle = form("vehicle-check");
    const collecting = ids(visibleFields(vehicle, { direction: "Collecting", "collect-fuel-full": "No" }));
    expect(collecting).toEqual(expect.arrayContaining(["collect-parked", "collect-fuel-level", "decl-approved"]));
    expect(collecting.some((id) => id.startsWith("return-"))).toBe(false);
    const returning = ids(visibleFields(vehicle, { direction: "Returning", "return-incident": "Yes" }));
    expect(returning).toEqual(expect.arrayContaining(["return-incident-details", "return-incident-files", "decl-keys"]));
    expect(returning).not.toContain("decl-approved");
    expect(returning.some((id) => id.startsWith("collect-"))).toBe(false);
  });
});

describe("cleanAnswers", () => {
  it("drops unknown fields, files, personal details, hidden answers and unlisted options", () => {
    const clean = cleanAnswers(form("refund"), {
      type: "Individual Refund", product: "  Winter ball ticket  ", cost: "25", student: "A. Student", order: "12345",
      "mass-file": "list.xlsx", injected: "x", reason: "",
    });
    expect(clean).toEqual({ type: "Individual Refund", product: "Winter ball ticket", cost: "25" });
    expect(cleanAnswers(form("refund"), { type: "Full refund" })).toEqual({});
    expect(cleanAnswers(form("fundraising"), { for: "Our Student Group only", "has-charity-number": "Yes", "charity-number": "1234567" })).toEqual({ for: "Our Student Group only" });
  });

  it("keeps only listed options of a multi-select, once each", () => {
    expect(cleanAnswers(form("co-opting"), { reason: ["There has been a resignation", "Because", "There has been a resignation"] })).toEqual({ reason: ["There has been a resignation"] });
    expect(cleanAnswers(form("co-opting"), { reason: [] })).toEqual({});
  });

  it("cuts text to the field's limit and ignores input that is not an object", () => {
    expect((cleanAnswers(form("funding"), { fund: "Harlington Fund", "h-operational": "x".repeat(900) })["h-operational"] as string).length).toBe(800);
    expect(cleanAnswers(form("refund"), { product: 5 })).toEqual({});
    expect(cleanAnswers(form("refund"), null)).toEqual({});
    expect(cleanAnswers(form("refund"), ["x"])).toEqual({});
    expect(cleanAnswers(form("refund"), "x")).toEqual({});
  });

  it("keeps the other answers when one value is oversized or the wrong type", () => {
    const clean = cleanAnswers(form("refund"), { type: "Individual Refund", product: "Ticket", cost: "9".repeat(5000), reason: { nested: true }, other: ["a"] });
    expect(clean).toEqual({ type: "Individual Refund", product: "Ticket", cost: "9".repeat(40) });
    expect(cleanAnswers(form("co-opting"), { reason: "There has been a resignation", "meeting-date": "2027-02-01" })).toEqual({ "meeting-date": "2027-02-01" });
    expect(cleanAnswers(form("co-opting"), { reason: [5, null, "There has been a resignation"] })).toEqual({ reason: ["There has been a resignation"] });
    // Long options survive: only free text is cut.
    const agreed = "I confirm this constitution has been agreed by all committee members.";
    expect(cleanAnswers(form("constitution"), { kind: "New Constitution", agreed })).toEqual({ kind: "New Constitution", agreed });
    // What is kept always fits the stored-answers limits.
    for (const def of FORMS) {
      const flood = Object.fromEntries(def.fields.map((f) => [f.id, f.kind === "multi" ? f.options : (f.options?.[0] ?? "x".repeat(9000))]));
      expect(AnswersSchema.safeParse(cleanAnswers(def, flood)).success, def.id).toBe(true);
    }
  });

  it("limits what can be stored", () => {
    expect(AnswersSchema.safeParse({ a: "x".repeat(2500) }).success).toBe(true);
    expect(AnswersSchema.safeParse({ a: "x".repeat(2501) }).success).toBe(false);
    expect(AnswersSchema.safeParse({ a: Array(41).fill("x") }).success).toBe(false);
    expect(AnswersSchema.safeParse(Object.fromEntries(Array.from({ length: 151 }, (_, i) => [`k${i}`, "v"]))).success).toBe(false);
    expect(AnswersSchema.safeParse({ a: { nested: true } }).success).toBe(false);
  });
});

describe("checkAnswers", () => {
  const room = {
    title: "Spring grading", description: "Belt grading for members", attendees: "30", room: "Union Gym", "booking-type": "Single",
    "start-date": "2027-03-08", "start-time": "18:00", "end-time": "20:00", terms: "Agree",
  };

  it("lists every required question on an empty form and is not ready", () => {
    const check = checkAnswers(form("room-booking"), {}, ctx);
    expect(ids(check.missing)).toEqual(["title", "description", "attendees", "room", "booking-type", "start-date", "start-time", "end-time", "terms"]);
    expect(ids(checkAnswers(form("room-booking"), { "booking-type": "Repeat weekly" }, ctx).missing)).toContain("repeat-weeks");
    expect(ids(checkAnswers(form("room-booking"), { "booking-type": "Repeat daily (Max. 5 consecutive)" }, ctx).missing)).toContain("repeat-days");
    expect(ids(checkAnswers(form("room-booking"), { "booking-type": "Single" }, ctx).missing)).not.toContain("repeat-weeks");
    expect(check.ready).toBe(false);
  });

  it("is ready when a room booking is complete and exactly 5 working days ahead", () => {
    expect(checkAnswers(form("room-booking"), room, ctx)).toMatchObject({ missing: [], problems: [], ready: true });
  });

  it("flags a start date one day inside the 5 working days", () => {
    const check = checkAnswers(form("room-booking"), { ...room, "start-date": "2027-03-07" }, ctx);
    expect(check.problems).toEqual([{ fieldId: "start-date", message: expect.stringContaining("2027-03-08") }]);
    expect(check.ready).toBe(false);
  });

  it("counts closures when working out the earliest start date", () => {
    const calendar = { closures: [{ from: "2027-03-02", to: "2027-03-03", label: "Closed" }] };
    expect(checkAnswers(form("room-booking"), { ...room, "start-date": "2027-03-09" }, { ...ctx, calendar }).problems).toHaveLength(1);
    expect(checkAnswers(form("room-booking"), { ...room, "start-date": "2027-03-10" }, { ...ctx, calendar }).problems).toHaveLength(0);
  });

  it("checks times and number formats", () => {
    expect(checkAnswers(form("room-booking"), { ...room, "end-time": "18:00" }, ctx).problems.map((p) => p.fieldId)).toEqual(["end-time"]);
    expect(checkAnswers(form("room-booking"), { ...room, "end-time": "8pm" }, ctx).problems[0].message).toContain("24-hour");
    expect(checkAnswers(form("room-booking"), { ...room, attendees: "thirty" }, ctx).problems[0].fieldId).toBe("attendees");
    expect(checkAnswers(form("room-booking"), { ...room, attendees: "-1" }, ctx).problems[0].fieldId).toBe("attendees");
    expect(checkAnswers(form("room-booking"), { ...room, "start-date": "2027-02-30" }, ctx).problems[0].message).toBe("Use a real date.");
  });

  it("holds sponsorship to the 31 July year end, on both sides", () => {
    expect(yearEnd("2026-09-01")).toBe("2027-07-31");
    expect(yearEnd("2027-07-31")).toBe("2027-07-31");
    expect(yearEnd("2027-08-01")).toBe("2028-07-31");
    const at = (end: string) => checkAnswers(form("sponsorship"), { start: "2026-10-01", end }, ctx).problems.map((p) => p.message);
    expect(at("2027-07-31")).toEqual([]);
    expect(at("2027-08-01")).toEqual([expect.stringContaining("2027-07-31")]);
    expect(at("2026-10-01")).toEqual(["The agreement must end after it starts."]);
  });

  it("does not let a refund exceed the cost", () => {
    const at = (amount: string) => checkAnswers(form("refund"), { type: "Individual Refund", cost: "25", amount }, ctx).problems.length;
    expect(at("25")).toBe(0);
    expect(at("25.01")).toBe(1);
  });

  it("stops fundraising for an unregistered organisation or without the two agreements", () => {
    const base = { for: "A UK Registered Charity", "has-charity-number": "No", "held-by-union": "No", "follow-policies": "Yes" };
    expect(checkAnswers(form("fundraising"), base, ctx).problems.map((p) => p.fieldId)).toEqual(["has-charity-number", "held-by-union"]);
  });

  it("separates what is typed on the form and what is uploaded from what is missing", () => {
    const check = checkAnswers(form("co-opting"), {}, ctx);
    expect(ids(check.onForm)).toEqual(["attendees", "new-member"]);
    expect(ids(check.uploads)).toEqual(["advert", "minutes", "votes"]);
    expect(ids(check.missing)).not.toContain("new-member");
    expect(ids(check.missing)).not.toContain("votes");
    expect(checkAnswers(form("co-opting"), { "meeting-date": "2027-03-02" }, ctx).problems).toHaveLength(1);
    expect(checkAnswers(form("co-opting"), { "meeting-date": "2027-03-01" }, ctx).problems).toHaveLength(0);
  });

  it("is never ready with nothing answered", () => {
    for (const def of FORMS) expect(checkAnswers(def, {}, ctx).ready, def.id).toBe(false);
    expect(ids(checkAnswers(form("email"), {}, ctx).missing)).toEqual(["account", "request-type"]);
  });

  it("agrees with the request tracker about the last day to submit a room booking", () => {
    const room = { "start-time": "18:00", "end-time": "20:00" };
    // For each start date, submitting on the tracker's submit-by date passes, and a working day later fails.
    for (const start of ["2027-03-13", "2027-03-14", "2027-03-15", "2027-03-29", "2027-05-03", "2027-04-01"]) {
      const by = submitByDate({ workingDays: 5 }, start);
      expect(checkAnswers(form("room-booking"), { ...room, "start-date": start }, { today: by }).problems, start).toEqual([]);
      expect(checkAnswers(form("room-booking"), { ...room, "start-date": start }, { today: addWorkingDays(by, 1) }).problems, start).toHaveLength(1);
    }
  });

  it("can reach ready on every form", () => {
    for (const def of FORMS) {
      // Answer each visible required question with a valid value until nothing is missing.
      let answers: Record<string, string | string[]> = {};
      for (let i = 0; i < 12; i++) {
        const { missing } = checkAnswers(def, answers, ctx);
        if (missing.length === 0) break;
        for (const f of missing) {
          answers = {
            ...answers,
            [f.id]: f.kind === "multi" ? [f.options![0]] : f.options ? (f.options.includes("Yes") ? "Yes" : f.options[0]) : f.kind === "number" ? "10" : f.kind === "date" ? (f.id === "meeting-date" ? "2027-02-01" : f.id.includes("end") ? "2027-06-02" : "2027-06-01") : f.kind === "time" ? (f.id.includes("end") ? "20:00" : "18:00") : "Text",
          };
        }
      }
      expect(checkAnswers(def, answers, ctx), def.id).toMatchObject({ missing: [], problems: [], ready: true });
    }
  });
});

describe("copy sheet", () => {
  it("lists the visible questions in form order with each kind of row", () => {
    const rows = copySheet(form("refund"), { type: "Individual Refund", product: "Ticket", cost: "25", student: "A. Student" });
    expect(rows.map((r) => [r.field.id, r.kind, r.value])).toEqual([
      ["type", "answer", "Individual Refund"], ["product", "answer", "Ticket"], ["cost", "answer", "25"], ["amount", "blank", ""],
      ["student", "on-form", ""], ["order", "on-form", ""], ["reason", "blank", ""], ["other", "blank", ""],
    ]);
    expect(copySheet(form("report"), {}).at(-1)).toMatchObject({ kind: "upload", value: "" });
    expect(copySheet(form("co-opting"), { reason: ["There has been a resignation", "The role is still vacant following the Summer Elections"] })[1].value).toBe("There has been a resignation; The role is still vacant following the Summer Elections");
  });

  it("writes text that names the form, never a personal detail, and says who submits", () => {
    const out = sheetText(form("refund"), { type: "Individual Refund", product: "Ticket", student: "A. Student" });
    expect(out).toContain("Refunds\nhttps://www.cognitoforms.com/");
    expect(out).toContain('choose "Refunds"');
    expect(out).toContain("Please provide the product name *\n  Ticket");
    expect(out).toContain("Student who requested refund *\n  (type this on the form: it is not kept in Society OS)");
    expect(out).not.toContain("A. Student");
    expect(out).toContain("A committee member reviews this and submits the union's form.");
  });
});

describe("pack for the browser form helper", () => {
  it("holds the form's wording and only the answers Society OS keeps", async () => {
    const { helperPack } = await import("./sheet");
    const { getForm } = await import("./registry");
    const pack = helperPack(getForm("imperial.caf.vehicle-check")!, { drivers: "A. Student", "organiser-phone": "07700 900123", "booking-ref": "MB-1", direction: "Collecting", "return-bay-why": "hidden" });
    expect(pack.fields).toEqual([
      { label: "WHAT DO YOU NEED SUPPORT WITH?", kind: "choice", value: "Vehicle Check Form" },
      { label: "Minibus booking reference number", kind: "text", value: "MB-1" },
      { label: "Are you returning or collecting the vehicle?", kind: "choice", value: "Collecting" },
    ]);
    expect(JSON.stringify(pack)).not.toMatch(/Student|07700|hidden/);
  });

  it("uses the Committee Admin Form's own wording for the part of the form the pack lands in", async () => {
    const { helperPack } = await import("./sheet");
    const { getForm } = await import("./registry");
    const def = getForm("imperial.caf.fundraising")!;
    const methods = (beneficiary: string) =>
      helperPack(def, { [def.fields[0].id]: beneficiary, methods: ["Cash", "Charity Cash Bucket(s)"] }).fields.find((f) => Array.isArray(f.value))?.value;
    expect(methods("A UK Registered Charity")).toEqual(["Cash", "Charity Cash Buckets"]);
    expect(methods("Our Student Group and another UK Registered Charity")).toEqual(["Cash", "Charity Cash Bucket"]);
  });
});
