import { describe, expect, it } from "vitest";
import { addDays, type Day } from "./dates";
import { goodDaysState } from "./good-days";
import type { PactCore } from "./streak";
import { daysNeeded, startOffsets, weekDays, weeksRun, weekEndOn, weekEndsText, weekNote, weekRange } from "./week";

// Hit the gym, 3 times a week for 4 weeks, from Wednesday 11 November: weeks run Wednesday to Tuesday.
// Week 2 is Wed 18 to Tue 24 November.
const START = "2026-11-11";
const W2 = "2026-11-18";
const Y = "you";
const M = "maya";

/** `week2`: your check-ins in week 2, as days from W2 (0 = Wednesday … 6 = Tuesday) */
function setup(today: Day, week2: number[], over: Partial<PactCore> = {}) {
  const pact: PactCore = { cadence: "weekly", kind: "build", times_per_week: 3, duration_days: 28, start_date: START, freezes_allowed: 1, ...over };
  const members = [Y, M].map((u) => ({ user_id: u, joined_on: START, left_on: null }));
  // you kept week 1: Wednesday, Friday, Sunday
  const checkins = [...[0, 2, 4].map((d) => addDays(START, d)), ...week2.map((d) => addDays(W2, d))].map((day) => ({ user_id: Y, day }));
  return goodDaysState({ pact, members, checkins, misses: [], today });
}

const SUN = addDays(W2, 4);
const MON = addDays(W2, 5); // 2026-11-23
const TUE = addDays(W2, 6);

describe("weekNote", () => {
  it("counts down while there are more days left than good days to go", () => {
    expect(weekNote(setup(MON, [1, 3]), Y)).toBe("1 more by Tuesday.");
  });

  it("names the days when every one is needed", () => {
    expect(weekNote(setup(MON, [1]), Y)).toBe("You need today and tomorrow.");
    expect(weekNote(setup(SUN, []), Y)).toBe("You need every day until Tuesday.");
    expect(weekNote(setup(MON, [1, 5]), Y)).toBe("You need tomorrow."); // today is logged
  });

  it("says so on the week's last day", () => {
    expect(weekNote(setup(TUE, [1, 3]), Y)).toBe("Last day of the week. You need 1 more.");
    expect(weekNote(setup(TUE, [1, 3]), Y, "Jon")).toBe("Last day of the week. Jon needs 1 more.");
  });

  it("is only the count once the target is out of reach", () => {
    expect(weekNote(setup(TUE, [1]), Y)).toBe("1 of 3 this week.");
    expect(weekNote(setup(TUE, []), Y, "Jon")).toBe("0 of 3 this week.");
  });

  it("says nothing once it's met, and on break pacts, daily pacts and strangers", () => {
    expect(weekNote(setup(MON, [0, 2, 4]), Y)).toBeNull();
    expect(weekNote(setup(MON, [0, 1, 2, 4]), Y)).toBeNull();
    expect(weekNote(setup(MON, [], { kind: "break" }), Y)).toBeNull();
    expect(weekNote(setup(MON, [], { cadence: "daily" }), Y)).toBeNull();
    expect(weekNote(setup(MON, []), "stranger")).toBeNull();
    expect(weekNote(setup(addDays(START, 28), []), Y)).toBeNull();
  });
});

describe("week wording", () => {
  it("names the end", () => {
    expect(weekEndsText(TUE, MON)).toBe("ends Tuesday");
    expect(weekEndsText(TUE, TUE)).toBe("last day");
    expect(weekRange(W2, TUE)).toBe("Nov 18 to 24");
    expect(weekRange("2026-11-25", "2026-12-01")).toBe("Nov 25 to Dec 1");
  });

  it("lists the days still needed", () => {
    expect(daysNeeded({ room: 2, doneToday: false, end: TUE }, MON)).toBe("today and tomorrow");
    expect(daysNeeded({ room: 2, doneToday: true, end: TUE }, SUN)).toBe("tomorrow and Tuesday");
    expect(daysNeeded({ room: 4, doneToday: false, end: TUE }, addDays(W2, 3))).toBe("every day until Tuesday");
  });

  it("finds the week's end from the pact's dates", () => {
    expect(weekEndOn({ start_date: START, duration_days: 28 }, MON)).toBe(TUE);
    expect(weekEndOn({ start_date: START, duration_days: 28 }, W2)).toBe(TUE);
    expect(weekEndOn({ start_date: START, duration_days: 28 }, START)).toBe(addDays(START, 6));
  });
});

describe("weekDays", () => {
  it("lays out the week from the pact's own weekday", () => {
    const w = weekDays(setup(MON, [1, 5]), Y)!;
    expect(w.days.map((d) => d.letter).join("")).toBe("WTFSSMT");
    expect(w.days.map((d) => d.mark)).toEqual(["past", "in", "past", "past", "past", "in", "future"]);
    expect(w.days.find((d) => d.today)!.day).toBe(MON);
    expect([w.start, w.end, w.count, w.need]).toEqual([W2, TUE, 2, 3]);
    expect(weekDays(setup(MON, []), M)!.days[5].mark).toBe("open");
  });

  it("only for weekly build pacts", () => {
    expect(weekDays(setup(MON, [], { kind: "break" }), Y)).toBeNull();
    expect(weekDays(setup(MON, [], { cadence: "daily" }), Y)).toBeNull();
  });
});

describe("starting a pact", () => {
  it("offers next Monday for weekly pacts, unless today or tomorrow is one", () => {
    expect(startOffsets("2026-11-25", true)).toEqual([0, 1, 5]); // Wednesday: Monday 30th
    expect(startOffsets("2026-11-28", true)).toEqual([0, 1, 2]); // Saturday
    expect(startOffsets("2026-11-29", true)).toEqual([0, 1]); // Sunday: tomorrow is Monday
    expect(startOffsets(MON, true)).toEqual([0, 1]); // Monday: today is
    expect(startOffsets("2026-11-25", false)).toEqual([0, 1]);
  });

  it("names the weeks", () => {
    expect(weeksRun(START)).toBe("Wednesday to Tuesday");
    expect(weeksRun("2026-11-30")).toBe("Monday to Sunday");
  });
});
