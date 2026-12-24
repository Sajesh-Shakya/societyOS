import { describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => [], set: () => undefined }) }));
vi.mock("next/navigation", () => ({ redirect: (path: string) => { throw new Error(`redirect:${path}`); } }));

import { emptyFacts } from "@/domain/event";
import { dueReminders } from "@/domain/plan-eval";
import { GET } from "@/app/api/cron/reminders/route";
import { safeNextPath } from "./db/session";
import { emailProvider } from "./email/provider";
import { reminderEmail, requestReminderEmail } from "./reminders";
import { toRequest } from "./store/requests";
import { hashInviteToken } from "./store/workspace";

describe("safeNextPath", () => {
  it("follows only same-site paths", () => {
    expect(safeNextPath("/app/s/abc/events/def")).toBe("/app/s/abc/events/def");
    for (const bad of ["//evil.example", "/\\evil.example", "https://evil.example", "javascript:alert(1)", "", null, undefined, "/a b"]) {
      expect(safeNextPath(bad)).toBe("/app");
    }
  });
});

describe("email", () => {
  it("falls back to the console when neither Resend nor Supabase is configured", () => {
    expect(emailProvider().name).toBe("console");
  });

  it("uses Resend only when the key and the sender are both set", () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    expect(emailProvider().name).toBe("console");
    vi.stubEnv("EMAIL_FROM", "Society OS <reminders@example.org>");
    expect(emailProvider().name).toBe("resend");
    vi.unstubAllEnvs();
  });

  it("writes a reminder that names each submission and links to the plan", () => {
    const facts = { ...emptyFacts("imperial", "icu"), title: "Guest talk", eventDate: "2027-03-13", headcount: 40, hasExternalSpeaker: true };
    const due = dueReminders({ facts, riskItems: [], budgetItems: [], faqItems: [] }, {}, "2027-03-01");
    expect(due.length).toBeGreaterThan(0);
    const mail = reminderEmail("Guest talk", "Chess Society", due, "https://example.org/app/s/1/events/2");
    expect(mail.subject).toContain("overdue");
    expect(mail.text).toContain(due[0].requirement.title);
    expect(mail.text).toContain("https://example.org/app/s/1/events/2");
  });
});

describe("union requests", () => {
  const row = { id: "r1", society_id: "s1", process_id: "imperial.room-booking", title: "Dojo", needed_by: "2027-03-15", status: "preparing", submitted_on: null, reference: "", notes: "" };

  it("reads a stored row and attaches its process", () => {
    const request = toRequest(row);
    expect(request).toMatchObject({ id: "r1", societyId: "s1", neededBy: "2027-03-15", status: "preparing" });
    expect(request?.process.title).toBe("Room booking");
  });

  it("loads form answers only for a form of the same process, and cleans them", () => {
    const withForm = toRequest({ ...row, form_id: "imperial.caf.room-booking", answers: { title: "Grading", injected: "x", terms: "Maybe" } });
    expect(withForm?.form?.id).toBe("imperial.caf.room-booking");
    expect(withForm?.answers).toEqual({ title: "Grading" });
    expect(toRequest({ ...row, form_id: "imperial.caf.refund", answers: { product: "Ticket" } })).toMatchObject({ form: null, answers: {} });
    expect(toRequest({ ...row, form_id: "imperial.caf.gone", answers: { a: "b" } })).toMatchObject({ form: null, answers: {} });
    expect(toRequest(row)).toMatchObject({ form: null, answers: {} });
  });

  it("drops rows it cannot trust rather than rendering them", () => {
    expect(toRequest({ ...row, process_id: "imperial.removed-process" })).toBeNull();
    expect(toRequest({ ...row, status: "sent" })).toBeNull();
    expect(toRequest({ ...row, status: "submitted" })).toBeNull();
    expect(toRequest({ ...row, needed_by: "not a date" })).toBeNull();
  });

  it("writes a reminder that says who submits and links to the request", () => {
    const mail = requestReminderEmail({ title: "Dojo", processTitle: "Room booking", system: "Committee Admin Form" }, "Judo", "3d", "2027-03-08", "Submit within 1 working day.", "https://example.org/app/s/1/requests/2");
    expect(mail.subject).toBe("Dojo: submit soon");
    expect(mail.text).toMatch(/Submit by .*8 Mar.* 2027 in Committee Admin Form\./);
    expect(mail.text).toContain("https://example.org/app/s/1/requests/2");
    expect(mail.text).toContain("does not submit anything for you");
  });

  it("words the overdue and chase reminders differently", () => {
    const mail = (stage: "overdue" | "chase") =>
      requestReminderEmail({ title: "Dojo", processTitle: "Room booking", system: "Committee Admin Form" }, "Judo", stage, "2027-03-08", "next", "https://example.org/x");
    expect(mail("overdue").subject).toBe("Dojo: overdue");
    expect(mail("chase").subject).toBe("Dojo: chase the union");
    expect(mail("chase").text).toContain("An answer was expected by");
  });
});

describe("invites", () => {
  it("hashes tokens the way accept_invite() does", () => {
    expect(hashInviteToken("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});

describe("cron endpoint", () => {
  const call = (auth?: string) => GET(new Request("http://localhost/api/cron/reminders", { headers: auth ? { authorization: auth } : {} }));

  it("is closed without a secret, and rejects a wrong one", async () => {
    expect((await call("Bearer anything")).status).toBe(503);
    vi.stubEnv("CRON_SECRET", "s3cret");
    expect((await call()).status).toBe(401);
    expect((await call("Bearer wrong")).status).toBe(401);
    expect((await call("s3cret")).status).toBe(401);
    vi.unstubAllEnvs();
  });
});
