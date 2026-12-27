import { describe, expect, it } from "vitest";
import { cleanAnswers, isStored, visibleFields } from "./check";
import { MAX_PREFILL_URL, prefillLink } from "./prefill";
import { FORMS, getForm } from "./registry";
import type { Answers, FormDefinition, FormField } from "./types";

const entryOf = (url: string): Record<string, Record<string, unknown>> => JSON.parse(new URL(url).searchParams.get("entry")!);

const sample = (field: FormField): string | string[] =>
  field.kind === "multi" ? [field.options![0]]
  : field.kind === "choice" || field.kind === "confirm" ? field.options![0]
  : field.kind === "number" ? "12"
  : field.kind === "date" ? "2027-02-10"
  : field.kind === "time" ? "18:30"
  : "Sample";

/** Every way through a form's choices, so each conditional question is shown at least once. */
function walks(def: FormDefinition): Answers[] {
  const controllers = [...new Set(def.fields.flatMap((f) => (f.showIf ? [f.showIf.field] : [])))];
  let out: Answers[] = [{}];
  for (const id of controllers) {
    const options = def.fields.find((f) => f.id === id)!.options!;
    out = out.flatMap((a) => options.map((o) => ({ ...a, [id]: o })));
  }
  return out.map((picked) => Object.fromEntries(def.fields.filter(isStored).map((f) => [f.id, picked[f.id] ?? sample(f)])));
}

describe("prefilled link to the Committee Admin Form", () => {
  it("opens the right request type with the answers under the form's own names", () => {
    const link = prefillLink(getForm("imperial.caf.room-booking")!, {
      title: "Winter social", description: "Quiz & pizza night", attendees: "40", "booking-type": "Repeat weekly", "repeat-weeks": "Three weeks",
      "start-date": "2027-02-10", "start-time": "18:00", "end-time": "20:30", terms: "Agree",
    })!;
    expect(link.url.startsWith("https://www.cognitoforms.com/ICUActivities/COMMITTEEADMINFORM202627?entry=")).toBe(true);
    expect(entryOf(link.url)).toEqual({
      WhatDoYouNeedSupportWith: { WHATDOYOUNEEDSUPPORTWITH: "Room Booking" },
      RoomBookings: {
        ActivityTitle: "Winter social", ActivityDescription: "Quiz & pizza night", NumberOfAttendees: 40, BookingType: "Repeat weekly", RepeatFor: "Three weeks",
        StartDate: "2027-02-10", StartTime: "18:00", EndTime: "20:30", IHaveReadAndAgreeToTheImperialCollegeUnionRoomBookingTermsAndConditions: "Agree",
      },
    });
    expect(link.byHand).toEqual([]);
  });

  it("finds a name on the form for every answer Society OS keeps, on every path through all 12 forms", () => {
    for (const def of FORMS) {
      for (const answers of walks(def)) {
        const link = prefillLink(def, answers)!;
        // The room is picked from a list the form looks up, which a link cannot set.
        expect(link.byHand.map((f) => f.id), def.id).toEqual(def.id === "imperial.caf.room-booking" ? ["room"] : []);
        expect(link.filled.length, def.id).toBeGreaterThan(0);
      }
    }
  });

  it("never carries a personal-data field, a file, or an answer to a hidden question", () => {
    const def = getForm("imperial.caf.vehicle-check")!;
    const link = prefillLink(def, { drivers: "A. Student", "organiser-phone": "07700 900123", "booking-ref": "MB-1", direction: "Collecting", "return-bay": "No", "return-bay-why": "hidden" })!;
    expect(link.url).not.toMatch(/Student|07700|hidden/);
    expect(link.filled.map((f) => f.id)).toEqual(["booking-ref", "direction"]);
    for (const form of FORMS) for (const f of prefillLink(form, walks(form)[0])!.filled) expect(isStored(f), f.id).toBe(true);
  });

  it("puts a repeated question in the sub-section the earlier choice opened", () => {
    const def = getForm("imperial.caf.fundraising")!;
    const controller = def.fields[0];
    const charityOnly = controller.options!.find((o) => /^a uk registered charity$/i.test(o))!;
    const link = prefillLink(def, { [controller.id]: charityOnly, "proposal-id": "12345" })!;
    const section = entryOf(link.url).WhatDoYouNeedSupportWith.FUNDRAISINGREQUEST as Record<string, Record<string, unknown>>;
    expect(section.AUKRegisteredCharityOnly).toEqual({ WhatIsYourActivityProposalID: "12345" });
    expect(Object.keys(section).filter((k) => typeof section[k] === "object")).toEqual(["AUKRegisteredCharityOnly"]);
  });

  it("spells an option the way the form does in the sub-section it lands in", () => {
    const def = getForm("imperial.caf.fundraising")!;
    const methods = (beneficiary: string) => {
      const link = prefillLink(def, { [def.fields[0].id]: beneficiary, methods: ["Cash", "Charity Cash Bucket(s)"] })!;
      const section = entryOf(link.url).WhatDoYouNeedSupportWith.FUNDRAISINGREQUEST as Record<string, Record<string, unknown>>;
      return [Object.values(section).find((v) => typeof v === "object")?.WhatFundraisingMethodsWillYouUse, link.byHand.map((f) => f.id)];
    };
    expect(methods("A UK Registered Charity")).toEqual([["Cash", "Charity Cash Buckets"], []]);
    expect(methods("Our Student Group and another UK Registered Charity")).toEqual([["Cash", "Charity Cash Bucket"], []]);
    expect(methods("More than one UK Registered Charity")).toEqual([["Cash", "Charity Cash Bucket(s)"], []]);
    // A group fundraising alone is not offered charity buckets on the form: the rest are still carried.
    expect(methods("Our Student Group only")).toEqual([["Cash"], []]);
  });

  it("carries every option of every choice, whichever path shows it", () => {
    const dropped: string[] = [];
    for (const def of FORMS) {
      for (const base of walks(def)) {
        for (const field of def.fields.filter((f) => isStored(f) && f.options && !def.fields.some((g) => g.showIf?.field === f.id))) {
          for (const option of field.options!) {
            const link = prefillLink(def, { ...base, [field.id]: field.kind === "multi" ? [option] : option })!;
            if (link.filled.some((f) => f.id === field.id) || !visibleFields(def, cleanAnswers(def, { ...base, [field.id]: option })).includes(field)) continue;
            dropped.push(`${def.id} ${field.id}: ${option}`);
          }
        }
      }
    }
    // A group fundraising alone is not offered charity buckets on the form.
    expect([...new Set(dropped)]).toEqual(["imperial.caf.fundraising methods: Charity Cash Bucket(s)"]);
  });

  it("leaves the longest answers to copy by hand when the link would be too long", () => {
    const def = getForm("imperial.caf.room-booking")!;
    const link = prefillLink(def, { title: "Short", description: "é".repeat(1500), attendees: "40" })!;
    expect(link.url.length).toBeLessThanOrEqual(MAX_PREFILL_URL);
    expect(link.byHand.map((f) => f.id)).toEqual(["description"]);
    expect(link.filled.map((f) => f.id)).toEqual(["title", "attendees"]);
  });

  it("is not offered for a form at another address", () => {
    expect(prefillLink({ ...getForm("imperial.caf.refund")!, url: "https://example.com/form" }, {})).toBeNull();
  });
});
