import { describe, expect, it } from "vitest";
import { BANK_HOLIDAYS_ENGLAND_WALES } from "./bank-holidays";
import {
  addDays,
  addWorkingDays,
  isCovered,
  isIsoDate,
  isWorkingDay,
  lastWorkingDay,
  subtractWorkingDays,
  workingDayDeadline,
  workingDaysBetween,
  type WorkingCalendar,
} from "./working-days";

const WINTER: WorkingCalendar = { closures: [{ from: "2026-12-24", to: "2027-01-01", label: "Closure" }] };

describe("bank holiday table", () => {
  it("has 8 England & Wales holidays for each of 2026, 2027 and 2028", () => {
    for (const year of ["2026", "2027", "2028"]) {
      expect(Object.keys(BANK_HOLIDAYS_ENGLAND_WALES).filter((d) => d.startsWith(year))).toHaveLength(8);
    }
  });

  it("uses substitute days when a holiday falls on a weekend", () => {
    // 26 Dec 2026 is a Saturday, 25/26 Dec 2027 a weekend, 1 Jan 2028 a Saturday.
    expect(BANK_HOLIDAYS_ENGLAND_WALES).toHaveProperty("2026-12-28");
    expect(BANK_HOLIDAYS_ENGLAND_WALES).not.toHaveProperty("2026-12-26");
    expect(BANK_HOLIDAYS_ENGLAND_WALES).toHaveProperty("2027-12-27");
    expect(BANK_HOLIDAYS_ENGLAND_WALES).toHaveProperty("2027-12-28");
    expect(BANK_HOLIDAYS_ENGLAND_WALES).toHaveProperty("2028-01-03");
    expect(BANK_HOLIDAYS_ENGLAND_WALES).not.toHaveProperty("2028-01-01");
  });

  it("never lists a weekend date", () => {
    for (const iso of Object.keys(BANK_HOLIDAYS_ENGLAND_WALES)) {
      expect([0, 6]).not.toContain(new Date(`${iso}T00:00:00Z`).getUTCDay());
    }
  });
});

describe("isIsoDate", () => {
  it.each(["2027-02-28", "2028-02-29"])("accepts %s", (d) => expect(isIsoDate(d)).toBe(true));
  it.each(["2027-02-29", "2027-13-01", "27-01-01", "2027-1-1", "", null, 20270101])("rejects %s", (d) =>
    expect(isIsoDate(d)).toBe(false),
  );
});

describe("isWorkingDay", () => {
  it.each([
    ["2027-03-05", true, "Friday"],
    ["2027-03-06", false, "Saturday"],
    ["2027-03-07", false, "Sunday"],
    ["2027-03-08", true, "Monday"],
    ["2027-03-26", false, "Good Friday"],
    ["2027-03-29", false, "Easter Monday"],
    ["2027-03-30", true, "Tuesday after Easter"],
  ])("%s -> %s (%s)", (iso, expected) => expect(isWorkingDay(iso)).toBe(expected));

  it("treats closure days as non-working, inclusive at both ends", () => {
    expect(isWorkingDay("2026-12-23", WINTER)).toBe(true);
    expect(isWorkingDay("2026-12-24", WINTER)).toBe(false);
    expect(isWorkingDay("2026-12-31", WINTER)).toBe(false);
    expect(isWorkingDay("2027-01-01", WINTER)).toBe(false);
    expect(isWorkingDay("2027-01-04", WINTER)).toBe(true);
    expect(isWorkingDay("2026-12-24")).toBe(true);
  });

  it("throws on an invalid date", () => expect(() => isWorkingDay("2027-02-30")).toThrow(RangeError));
});

describe("subtractWorkingDays", () => {
  it("returns the event date for zero days", () => expect(subtractWorkingDays("2027-03-10", 0)).toBe("2027-03-10"));

  it("counts back one working day at a time", () => {
    expect(subtractWorkingDays("2027-03-10", 1)).toBe("2027-03-09");
    expect(subtractWorkingDays("2027-03-10", 2)).toBe("2027-03-08");
    expect(subtractWorkingDays("2027-03-10", 3)).toBe("2027-03-05"); // skips the weekend
  });

  it("gives the same deadline for Saturday, Sunday and Monday events", () => {
    for (const event of ["2027-03-13", "2027-03-14", "2027-03-15"]) {
      expect(subtractWorkingDays(event, 5)).toBe("2027-03-08");
    }
  });

  it("15 and 20 working days are three and four calendar weeks in a plain stretch", () => {
    expect(subtractWorkingDays("2027-03-12", 15)).toBe("2027-02-19");
    expect(subtractWorkingDays("2027-03-12", 20)).toBe("2027-02-12");
  });

  it("skips both Easter bank holidays", () => {
    // Working days before Wed 31 Mar 2027: Tue 30, (Mon 29 BH), (Fri 26 BH), Thu 25, Wed 24.
    expect(subtractWorkingDays("2027-03-31", 1)).toBe("2027-03-30");
    expect(subtractWorkingDays("2027-03-31", 2)).toBe("2027-03-25");
    expect(subtractWorkingDays("2027-03-31", 3)).toBe("2027-03-24");
  });

  it("skips a closure window only when the calendar has one", () => {
    // Mon 4 Jan 2027, one working day back.
    expect(subtractWorkingDays("2027-01-04", 1)).toBe("2026-12-31");
    expect(subtractWorkingDays("2027-01-04", 1, WINTER)).toBe("2026-12-23");
    expect(subtractWorkingDays("2027-01-04", 2, WINTER)).toBe("2026-12-22");
  });

  it("rejects negative or fractional days", () => {
    expect(() => subtractWorkingDays("2027-03-10", -1)).toThrow(RangeError);
    expect(() => subtractWorkingDays("2027-03-10", 1.5)).toThrow(RangeError);
  });
});

describe("workingDaysBetween", () => {
  it("is zero for the same day", () => expect(workingDaysBetween("2027-03-10", "2027-03-10")).toBe(0));
  it("counts the start day and not the end day", () => {
    expect(workingDaysBetween("2027-03-08", "2027-03-09")).toBe(1);
    expect(workingDaysBetween("2027-03-05", "2027-03-08")).toBe(1);
    expect(workingDaysBetween("2027-03-06", "2027-03-08")).toBe(0);
  });
  it("is negative when the target is in the past", () =>
    expect(workingDaysBetween("2027-03-10", "2027-03-08")).toBe(-2));

  it("inverts subtractWorkingDays across a year of dates, with and without closures", () => {
    for (const cal of [undefined, WINTER]) {
      for (let event = "2026-09-01"; event < "2027-09-01"; event = addDays(event, 1)) {
        for (const n of [1, 5, 10, 15, 20]) {
          const due = subtractWorkingDays(event, n, cal);
          expect(isWorkingDay(due, cal)).toBe(true);
          expect(workingDaysBetween(due, event, cal)).toBe(n);
          // One day later would leave fewer than n working days.
          expect(workingDaysBetween(addDays(due, 1), event, cal)).toBe(n - 1);
        }
      }
    }
  });
});

describe("isCovered", () => {
  it("is true only inside 2026-2028", () => {
    expect(isCovered("2026-01-01", "2028-12-31")).toBe(true);
    expect(isCovered("2025-12-31", "2026-01-02")).toBe(false);
    expect(isCovered("2028-12-31", "2029-01-01")).toBe(false);
  });
});

describe("workingDayDeadline", () => {
  it("is subtractWorkingDays for a working day", () => {
    expect(workingDayDeadline("2027-03-15", 5)).toBe("2027-03-08");
    expect(workingDayDeadline("2027-03-12", 5)).toBe(subtractWorkingDays("2027-03-12", 5));
    expect(workingDayDeadline("2027-03-15", 0)).toBe("2027-03-15");
  });

  it("counts back from the Friday for a weekend date", () => {
    expect(lastWorkingDay("2027-03-13")).toBe("2027-03-12");
    expect(lastWorkingDay("2027-03-14")).toBe("2027-03-12");
    expect(lastWorkingDay("2027-03-12")).toBe("2027-03-12");
    expect(workingDayDeadline("2027-03-13", 5)).toBe("2027-03-05");
    expect(workingDayDeadline("2027-03-14", 5)).toBe("2027-03-05");
    expect(workingDayDeadline("2027-03-13", 0)).toBe("2027-03-12");
  });

  it("steps over bank holidays and closures at either end", () => {
    // Monday 3 May 2027 is a bank holiday: the last working day is Friday 30 April.
    expect(lastWorkingDay("2027-05-03")).toBe("2027-04-30");
    expect(workingDayDeadline("2027-05-03", 5)).toBe("2027-04-23");
    const cal = { closures: [{ from: "2027-03-10", to: "2027-03-13", label: "Closed" }] };
    expect(lastWorkingDay("2027-03-13", cal)).toBe("2027-03-09");
    expect(workingDayDeadline("2027-03-13", 2, cal)).toBe("2027-03-05");
  });

  it("always leaves the full notice and never a day more", () => {
    for (let i = 0; i < 60; i++) {
      const date = addDays("2027-03-01", i);
      for (const days of [1, 5, 10]) {
        const due = workingDayDeadline(date, days);
        expect(addWorkingDays(due, days) <= date, `${date} ${days}`).toBe(true);
        expect(addWorkingDays(addWorkingDays(due, 1), days) <= date, `${date} ${days}`).toBe(false);
      }
    }
  });

  it("rejects bad input", () => {
    expect(() => workingDayDeadline("2027-02-30", 5)).toThrow(RangeError);
    expect(() => workingDayDeadline("2027-03-15", -1)).toThrow(RangeError);
    expect(() => lastWorkingDay("nope")).toThrow(RangeError);
  });
});
