import { describe, expect, it } from "vitest";
import type { PactBundle } from "./data";
import { addDays } from "./dates";
import type { PactRules } from "./edit";
import { carriedRules, lengthChoices, moreText, nextStart, offerFor, room } from "./keep-going";

const d = (n: number) => addDays("2026-11-01", n - 1);
const daily: PactRules = { cadence: "daily", times_per_week: 7, duration_days: 30, start_date: d(1), measure: "none", direction: "up", unit: null, target: null, rest_days: 0, limit_step: null, ask_next_morning: false };

describe("when it's offered", () => {
  const offer = (day: number, over: object = {}) => offerFor({ pact: daily, members: [{ user_id: "me" }], today: d(day), next: null, ...over } as unknown as PactBundle, "me");
  it("from three days before the end, and for as long as nobody has", () => {
    expect(offer(26)).toBeNull();
    expect(offer(27)).toBe("soon");
    expect(offer(30)).toBe("soon");
    expect(offer(31)).toBe("over");
    expect(offer(400)).toBe("over");
  });
  it("not once more days are added, nor to someone who left", () => {
    expect(offer(31, { next: { mine: false } })).toBeNull();
    expect(offer(31, { members: [] })).toBeNull();
  });
});

describe("what carries on", () => {
  it("starts the day after the last one, or today once that's gone by", () => {
    expect(nextStart(daily, d(28))).toBe(d(31));
    expect(nextStart(daily, d(31))).toBe(d(31));
    expect(nextStart(daily, d(90))).toBe(d(90));
  });
  it("the same rules, with new dates", () => {
    expect(carriedRules({ ...daily, rest_days: 32, kind: "build" }, 60, d(31))).toEqual({ ...daily, rest_days: 32, duration_days: 60, start_date: d(31) });
  });
  it("a limit that comes down carries on from where it got to", () => {
    const cups = { ...daily, kind: "break" as const, measure: "count" as const, direction: "down" as const, unit: "cups", target: 10, limit_step: 1 };
    expect(carriedRules(cups, 30, d(31))).toMatchObject({ target: 6, limit_step: 1 });
    expect(carriedRules({ ...cups, target: 5, limit_step: 2 }, 30, d(31))).toMatchObject({ measure: "none", unit: null, target: null, limit_step: null });
    expect(carriedRules({ ...cups, limit_step: null }, 30, d(31))).toMatchObject({ target: 10, limit_step: null });
  });
});

describe("how long for", () => {
  it("the same again, one shorter and one longer", () => {
    expect(lengthChoices(daily)).toEqual([21, 30, 60]);
    expect(lengthChoices({ ...daily, duration_days: 7 })).toEqual([7, 14, 21]);
    expect(lengthChoices({ ...daily, duration_days: 90 })).toEqual([30, 60, 90]);
    expect(lengthChoices({ ...daily, duration_days: 45 })).toEqual([30, 45, 60]);
    expect(lengthChoices({ cadence: "weekly", duration_days: 56 })).toEqual([28, 56, 84]);
  });
  it("in words, and how many good days fit", () => {
    expect(moreText(daily)).toBe("30 more days");
    expect(moreText({ cadence: "weekly", duration_days: 28 })).toBe("4 more weeks");
    expect(room(daily)).toBe(30);
    expect(room({ ...daily, duration_days: 7, rest_days: 1 })).toBe(6);
  });
});
