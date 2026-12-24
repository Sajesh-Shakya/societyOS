import { describe, expect, it } from "vitest";
import { getProcess } from "../processes/registry";
import { imperialRulebook, IMPERIAL } from "../rules/rulebooks/imperial";
import { emptyFacts } from "../event";
import { approvalChain, payRunMayMove, claimEvidence, IMPERIAL_FINANCE as F, invoiceChase, paymentRoute, payRun, sponsorshipVatCode, VAT_CODES, withVat, moneyNote } from "./imperial";

describe("paymentRoute", () => {
  const route = (amountGbp: number, supplierInvoices = false) => paymentRoute({ amountGbp, supplierInvoices });

  it("refuses anything under the £5 minimum, on both sides", () => {
    expect(route(4.99).route).toBe("none");
    expect(route(4.99, true).route).toBe("none");
    expect(route(5).route).toBe("claim");
    expect(route(5, true).route).toBe("purchase-order");
    expect(route(0).processId).toBeNull();
  });

  it("uses a purchase order whenever the supplier can invoice, at any size", () => {
    for (const amount of [5, 49, 250, 20_000]) expect(route(amount, true)).toMatchObject({ route: "purchase-order", processId: "imperial.purchase-order", confidence: "verified" });
    expect(route(100, true).warnings.join(" ")).toContain("Beit Quadrangle");
  });

  it("moves from a claim to the credit card at £200, and flags the disputed band up to £250", () => {
    expect(route(199.99)).toMatchObject({ route: "claim", confidence: "verified" });
    expect(route(200)).toMatchObject({ route: "credit-card", confidence: "policy-check" });
    expect(route(200).why).toContain("£250");
    expect(route(249.99).confidence).toBe("policy-check");
    expect(route(250)).toMatchObject({ route: "credit-card", confidence: "verified", processId: "imperial.credit-card" });
  });

  it("warns about claims over £50 and VAT invoices from £250, on both sides", () => {
    const avoid = (amount: number) => route(amount).warnings.some((w) => w.includes("avoid claims over £50"));
    expect(avoid(50)).toBe(false);
    expect(avoid(50.01)).toBe(true);
    const vat = (amount: number) => route(amount).warnings.some((w) => w.includes("VAT invoice"));
    expect(vat(249.99)).toBe(false);
    expect(vat(250)).toBe(true);
    expect(vat(250.01)).toBe(true);
  });

  it("only names processes that exist and cites a source for every route", () => {
    for (const [amount, invoices] of [[1, false], [20, false], [20, true], [220, false], [900, false]] as const) {
      const r = route(amount, invoices);
      if (r.processId) expect(getProcess(r.processId), r.processId).toBeDefined();
      expect(r.sources.length).toBeGreaterThan(0);
      for (const s of r.sources) expect(s.url).toMatch(/^https:\/\//);
    }
  });

  it("agrees with the event rulebook about when a member should not pay and claim", () => {
    expect(F.claimStrictLimitGbp).toBe(IMPERIAL.purchaseOrderThresholdGbp);
    for (const spend of [0, 5, 199.99, 200, 250, 5000]) {
      for (const hasSupplierInvoice of [false, true]) {
        const facts = { ...emptyFacts("imperial", "icu"), hasSupplierInvoice };
        const planned = imperialRulebook.rules(facts, spend).payment.id;
        const helper = paymentRoute({ amountGbp: spend, supplierInvoices: hasSupplierInvoice }).route;
        if (helper === "none") continue;
        expect(planned === "imperial.expense-claim", `${spend} ${hasSupplierInvoice}`).toBe(helper === "claim");
      }
    }
  });

  it("rejects amounts that are not real", () => {
    expect(() => route(-1)).toThrow(RangeError);
    expect(() => route(Number.NaN)).toThrow(RangeError);
    expect(() => route(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });
});

describe("payRunMayMove", () => {
  const cal = imperialRulebook.calendar;
  it("flags a run that touches the winter closure or a bank holiday, and no ordinary run", () => {
    expect(payRunMayMove(payRun("2027-03-10", 0), cal)).toBe(false);
    // Paid on 31 December, inside the closure.
    expect(payRunMayMove(payRun("2026-12-28", 0), cal)).toBe(true);
    // Reaches the account on Easter Monday.
    expect(payRunMayMove(payRun("2027-03-22", 0), cal)).toBe(true);
    expect(moneyNote("imperial.claim", { status: "preparing" }, "2027-03-22", cal)?.text).toContain("may move");
    expect(moneyNote("imperial.claim", { status: "preparing" }, "2027-03-08", cal)?.text).not.toContain("may move");
    // On a Wednesday both runs are given: the warning sits with the one it is about (here the first, which clears on Easter Monday).
    expect(moneyNote("imperial.claim", { status: "preparing" }, "2027-03-24", cal)?.text).toMatch(/2027-03-29\. The Union is closed.*After midday.*\d\.$/);
  });
});

describe("approvalChain", () => {
  it("adds an approver one penny above each limit", () => {
    const n = (amount: number) => approvalChain(amount).approvers.length;
    expect([n(0), n(50), n(50.01), n(1000), n(1000.01), n(10_000), n(10_000.01), n(50_000), n(50_000.01)]).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 5]);
    expect(approvalChain(50.01).approvers).toEqual(["Chair or Treasurer", "Management Group Chair"]);
    expect(approvalChain(60_000).approvers.at(-1)).toBe("Board of Trustees");
  });

  it("allows 10 working days for each approver after the group's own", () => {
    expect(approvalChain(20).worstCaseWorkingDays).toBe(0);
    expect(approvalChain(500).worstCaseWorkingDays).toBe(10);
    expect(approvalChain(1500).worstCaseWorkingDays).toBe(20);
    expect(approvalChain(60_000).worstCaseWorkingDays).toBe(40);
  });

  it("flags the bands where the Union's sources name different approvers", () => {
    expect(approvalChain(10_000).confidence).toBe("verified");
    expect(approvalChain(10_000.01).confidence).toBe("policy-check");
    expect(() => approvalChain(-5)).toThrow(RangeError);
  });
});

describe("claimEvidence", () => {
  const ids = (amountGbp: number, foreignCurrency = false) => claimEvidence({ amountGbp, foreignCurrency, receiptCount: 1 }).needed.map((e) => e.id);

  it("asks for a till receipt under £250 and a VAT invoice from £250", () => {
    expect(ids(249.99)).toEqual(["receipt", "bank-proof", "bank-details"]);
    expect(ids(250)).toEqual(["vat-invoice", "bank-proof", "bank-details"]);
    expect(claimEvidence({ amountGbp: 250, foreignCurrency: false, receiptCount: 1 }).needed[0].text).toContain("Imperial College Union, Beit Quadrangle");
  });

  it("adds exchange-rate evidence for foreign currency", () => {
    expect(ids(40, true)).toContain("exchange-rate");
    expect(ids(40)).not.toContain("exchange-rate");
  });

  it("blocks claims that are too small, too large or carry too many receipts, on both sides", () => {
    const blockers = (amountGbp: number, receiptCount = 1) => claimEvidence({ amountGbp, foreignCurrency: false, receiptCount }).blockers.length;
    expect([blockers(4.99), blockers(5), blockers(250), blockers(250.01)]).toEqual([1, 0, 0, 1]);
    expect([blockers(40, 10), blockers(40, 11)]).toEqual([0, 1]);
  });
});

describe("payRun", () => {
  const NOON = 12 * 60;

  it("catches this week's run up to Wednesday 12:00 exactly", () => {
    // Wednesday 10 March 2027.
    expect(payRun("2027-03-10", NOON)).toEqual({ cutoff: "2027-03-10", paid: "2027-03-11", clears: "2027-03-15" });
    expect(payRun("2027-03-10", 0).cutoff).toBe("2027-03-10");
    expect(payRun("2027-03-08", 23 * 60).cutoff).toBe("2027-03-10");
  });

  it("rolls to next week one minute after the cut-off", () => {
    expect(payRun("2027-03-10", NOON + 1)).toEqual({ cutoff: "2027-03-17", paid: "2027-03-18", clears: "2027-03-22" });
    expect(payRun("2027-03-11", 0).cutoff).toBe("2027-03-17");
    expect(payRun("2027-03-14", 600).cutoff).toBe("2027-03-17");
  });

  it("always pays on a Thursday and clears on a Monday", () => {
    for (let d = 1; d <= 28; d++) {
      const run = payRun(`2027-02-${String(d).padStart(2, "0")}`, 700);
      expect(new Date(`${run.cutoff}T00:00:00Z`).getUTCDay()).toBe(3);
      expect(new Date(`${run.paid}T00:00:00Z`).getUTCDay()).toBe(4);
      expect(new Date(`${run.clears}T00:00:00Z`).getUTCDay()).toBe(1);
      expect(run.cutoff >= `2027-02-${String(d).padStart(2, "0")}`).toBe(true);
    }
  });

  it("rejects bad input", () => {
    expect(() => payRun("2027-02-30", 0)).toThrow(RangeError);
    expect(() => payRun("2027-03-10", -1)).toThrow(RangeError);
    expect(() => payRun("2027-03-10", 1440)).toThrow(RangeError);
    expect(() => payRun("2027-03-10", 1.5)).toThrow(RangeError);
  });
});

describe("VAT", () => {
  it("charges 20% on UK sponsorship and nothing outside the UK", () => {
    expect(sponsorshipVatCode(true)).toBe("S1");
    expect(sponsorshipVatCode(false)).toBe("SN");
    expect(withVat(500, "S1")).toEqual({ net: 500, vat: 100, total: 600 });
    expect(withVat(500, "SN")).toEqual({ net: 500, vat: 0, total: 500 });
    expect(withVat(500, "SE").vat).toBe(0);
    expect(withVat(500, "ST").vat).toBe(0);
    expect(Object.keys(VAT_CODES)).toEqual(["S1", "SN", "SE", "ST"]);
  });

  it("rounds to the penny", () => {
    expect(withVat(33.33, "S1")).toEqual({ net: 33.33, vat: 6.67, total: 40 });
    expect(withVat(0.01, "S1")).toEqual({ net: 0.01, vat: 0, total: 0.01 });
    expect(() => withVat(-1, "S1")).toThrow(RangeError);
  });
});

describe("invoiceChase", () => {
  it("waits 30 days, then says chase, then at 60 says tell Finance", () => {
    const at = (today: string) => invoiceChase("2027-01-01", today).stage;
    expect(at("2027-01-30")).toBe("waiting");
    expect(at("2027-01-31")).toBe("chase-customer");
    expect(at("2027-03-01")).toBe("chase-customer");
    expect(at("2027-03-02")).toBe("tell-finance");
    expect(invoiceChase("2027-01-01", "2027-01-05")).toMatchObject({ chaseOn: "2027-01-31", escalateOn: "2027-03-02" });
    expect(invoiceChase("2027-01-01", "2027-01-05").next).toContain("2027-01-31");
  });

  it("rejects bad dates", () => {
    expect(() => invoiceChase("nope", "2027-01-01")).toThrow(RangeError);
  });
});

describe("moneyNote", () => {
  const note = (processId: string, status: string, today: string) => moneyNote(processId, { status }, today)?.text;

  it("tells the treasurer how to chase an approved invoice, without dating it from the day it went to Finance", () => {
    const text = note("imperial.sales-invoice", "approved", "2027-02-03");
    expect(text).toContain("the day you sent the approved invoice to the customer");
    expect(text).toContain("30 days");
    expect(text).toContain("60");
    expect(text).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });

  it("says nothing about an invoice Finance has not approved, or one that is finished", () => {
    for (const status of ["preparing", "submitted", "changes_requested", "rejected", "closed"]) {
      expect(note("imperial.sales-invoice", status, "2027-03-05"), status).toBeUndefined();
    }
  });

  it("gives a claim the next Wednesday cut-off", () => {
    // 2027-01-04 is a Monday.
    expect(note("imperial.claim", "preparing", "2027-01-04")).toBe(
      "A claim that is fully approved by 12:00 midday 2027-01-06 is paid on 2027-01-07 and should reach the account by 2027-01-11.",
    );
    expect(note("imperial.claim", "approved", "2027-01-07")).toContain("midday 2027-01-13");
  });

  it("on the Wednesday gives both runs, because the date alone cannot say whether noon has passed", () => {
    expect(note("imperial.claim", "preparing", "2027-01-06")).toBe(
      "A claim that is fully approved by 12:00 midday today is paid on 2027-01-07 and should reach the account by 2027-01-11. After midday it waits for the run paid on 2027-01-14.",
    );
  });

  it("makes a purchase order's payment depend on the invoice and goods receipt, not approval alone", () => {
    const text = note("imperial.purchase-order", "submitted", "2027-01-04");
    expect(text).toContain("with a valid invoice uploaded and the goods receipted");
    expect(text).toContain("midday 2027-01-06");
  });

  it("sends a credit card request to the Monday drop-in, never the pay run", () => {
    expect(note("imperial.credit-card", "approved", "2027-01-05")).toContain("The next one is 2027-01-11.");
    expect(note("imperial.credit-card", "approved", "2027-01-10")).toContain("The next one is 2027-01-11.");
    const monday = note("imperial.credit-card", "submitted", "2027-01-04");
    expect(monday).toContain("That is today until 4pm; after that the next one is 2027-01-11.");
    expect(monday).toContain("2pm to 4pm");
    expect(monday).not.toContain("pay run");
  });

  it("skips Mondays when the Union is closed", () => {
    const cal = imperialRulebook.calendar;
    const card = (today: string) => moneyNote("imperial.credit-card", { status: "approved" }, today, cal)?.text;
    // 28 December 2026 is a bank holiday inside the winter closure; 29 March 2027 is Easter Monday.
    const afterChristmas = card("2026-12-23");
    expect(afterChristmas).not.toContain("2026-12-28");
    expect(afterChristmas).toMatch(/The next one is 2027-01-\d{2}\./);
    expect(card("2027-03-27")).toContain("The next one is 2027-04-05.");
    expect(card("2027-03-29")).toContain("The next one is 2027-04-05.");
    expect(card("2027-03-22")).toContain("today until 4pm; after that the next one is 2027-04-05.");
  });

  it("has nothing to add for finished payments or other processes, and refuses a bad date", () => {
    for (const id of ["imperial.claim", "imperial.purchase-order", "imperial.credit-card"]) {
      expect(note(id, "closed", "2027-01-04")).toBeUndefined();
      expect(note(id, "rejected", "2027-01-04")).toBeUndefined();
    }
    expect(note("imperial.room-booking", "approved", "2027-02-03")).toBeUndefined();
    expect(() => moneyNote("imperial.claim", { status: "preparing" }, "tomorrow")).toThrow(RangeError);
  });
});
