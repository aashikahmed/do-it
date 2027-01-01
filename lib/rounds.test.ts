import { describe, expect, it } from "vitest";
import { addDays } from "./dates";
import { goodDaysState } from "./good-days";
import { buildBefore, chainBefore, onlyFor, type EarlierStretch } from "./rounds";

const ME = "me";
const SAM = "sam";
const LEO = "leo";
const d = (n: number) => addDays("2026-11-01", n - 1);
const seq = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

/** 30 days from day `start`; `did`: the good days of whoever was in it */
function stretch(id: string, previous_id: string | null, start: number, did: Record<string, number[]>, over: Partial<EarlierStretch> = {}): EarlierStretch {
  return {
    id, previous_id, start_date: d(start), duration_days: 30, cadence: "daily", times_per_week: 7, kind: "build", target: null, limit_step: null, rest_days: 0,
    measure: "none", direction: "up", unit: null, mine: ME in did,
    members: Object.keys(did).map((user_id) => ({ user_id, joined_on: d(start), left_on: null, joined_day: d(start) })),
    checkins: Object.entries(did).flatMap(([user_id, ns]) => ns.map((n) => ({ user_id, day: d(n), value: null }))),
    misses: [],
    ...over,
  };
}
const now = (previous_id: string | null, start: number) => ({ previous_id, start_date: d(start), cadence: "daily" as const, measure: "none" as const, direction: "up" as const, unit: null });

const one = stretch("one", null, 1, { [ME]: seq(1, 24), [SAM]: seq(1, 20), [LEO]: seq(1, 5) });
const two = stretch("two", "one", 31, { [ME]: seq(31, 39), [SAM]: seq(31, 32) });

describe("what came before", () => {
  it("adds up, oldest first, wherever the rows come in", () => {
    expect(chainBefore(now("two", 61), [two, one]).map((s) => s.id)).toEqual(["one", "two"]);
    const b = buildBefore(now("two", 61), [two, one], ME, d(70));
    expect(b).toMatchObject({ lap: 3, good: { [ME]: 33, [SAM]: 22, [LEO]: 5 }, between: 60, gap: 0, lastDay: d(60), yesterday: null });
    expect(b.stretches.map((s) => [s.id, s.start, s.end, s.good, s.possible, s.open])).toEqual([["one", d(1), d(30), 24, 30, true], ["two", d(31), d(60), 9, 30, true]]);
  });

  it("is nothing for a first stretch, one that's gone, and a loop ends", () => {
    expect(buildBefore(now(null, 1), [one], ME, d(5)).lap).toBe(1);
    expect(buildBefore(now("gone", 31), [one], ME, d(35))).toMatchObject({ lap: 1, between: 0 });
    expect(chainBefore(now("a", 1), [stretch("a", "b", 1, {}), stretch("b", "a", 1, {})])).toHaveLength(2);
  });

  it("people who left stay in the total, and only a number of those still here is sent", () => {
    const b = onlyFor(buildBefore(now("two", 61), [one, two], ME, d(70)), [ME, SAM]);
    expect(b.good).toEqual({ [ME]: 33, [SAM]: 22 });
    expect(b.between).toBe(60);
    const left = stretch("one", null, 1, { [ME]: [1], [SAM]: [1, 2] });
    left.members[1].left_on = d(10);
    expect(buildBefore(now("one", 31), [left], ME, d(35)).between).toBe(3);
  });

  it("someone who sat one out picks up their own number, and sees nothing of what they missed", () => {
    const without = stretch("two", "one", 31, { [SAM]: seq(31, 50) });
    const b = buildBefore(now("two", 61), [one, without], ME, d(70));
    expect(b.good[ME]).toBe(24);
    expect(b.stretches.map((s) => s.id)).toEqual(["one"]);
    expect(b.gap).toBe(30);
    expect(b.last).toBeNull();
    expect(JSON.stringify(b)).not.toContain("two");
  });

  it("someone new starts at 0 and sees no earlier days", () => {
    const b = buildBefore(now("two", 61), [one, two].map((s) => ({ ...s, mine: false })), "new", d(70));
    expect(b).toMatchObject({ stretches: [], last: null, gap: 0, yesterday: null, values: [] });
    expect(b.good.new).toBeUndefined();
  });

  it("each stretch goes by its own rules, and a day is only ever in one", () => {
    const limit = stretch("one", null, 1, { [ME]: [] }, { kind: "break", measure: "count", direction: "down", unit: "cups", target: 2, checkins: [1, 2, 3].map((v, i) => ({ user_id: ME, day: d(i + 1), value: v })) });
    expect(buildBefore(now("one", 31), [limit], ME, d(40)).good[ME]).toBe(2);
    // an entry outside its own days (there can't be one) wouldn't count
    expect(buildBefore(now("one", 31), [stretch("one", null, 1, { [ME]: [30, 31] })], ME, d(40)).good[ME]).toBe(1);
  });

  it("on the first day, the last one before it is still asked about, once", () => {
    const first = (today: number, did: number[]) => buildBefore(now("one", 31), [stretch("one", null, 1, { [ME]: did })], ME, d(today)).yesterday;
    expect(first(31, seq(1, 29))).toEqual({ id: "one", day: d(30) });
    expect(first(31, seq(1, 30))).toBeNull();
    expect(first(32, seq(1, 29))).toBeNull();
  });

  it("days off between two, and numbers only from stretches that counted the same", () => {
    const km = { measure: "distance" as const, unit: "km" };
    const ran = stretch("one", null, 1, { [ME]: [] }, { ...km, checkins: [{ user_id: ME, day: d(1), value: 5 }, { user_id: SAM, day: d(1), value: 9 }] });
    expect(buildBefore({ ...now("one", 50), ...km }, [ran], ME, d(50))).toMatchObject({ gap: 19, values: [{ day: d(1), value: 5 }] });
    expect(buildBefore({ ...now("one", 50), measure: "distance", unit: "mi" }, [ran], ME, d(50)).values).toEqual([]);
  });

  describe("who went quiet", () => {
    const quiet = stretch("one", null, 1, { [ME]: seq(1, 30), [SAM]: seq(1, 10) });
    const after = (today: number, start = 31, prev = quiet, me: string | null = ME, did: number[] = [], cadence: "daily" | "weekly" = "daily") => {
      const pact = { ...prev, previous_id: "one", start_date: d(start), cadence, times_per_week: cadence === "weekly" ? 3 : 7 };
      const before = buildBefore(pact, [prev], me, d(today));
      return goodDaysState({ pact, members: [ME, SAM].map((user_id) => ({ user_id, joined_on: d(start) })), checkins: did.map((n) => ({ user_id: SAM, day: d(n) })), misses: [], today: d(today), before }).people[SAM];
    };

    it("still is in the days right after, until their next entry", () => {
      for (const today of [31, 32, 40]) expect(after(today).quietSince).toBe(d(11));
      expect(after(33, 31, quiet, ME, [32]).quietSince).toBeNull();
      expect(after(36, 31, quiet, ME, [32]).quietSince).toBe(d(33));
      // on another schedule too
      expect(after(31, 31, quiet, ME, [], "weekly").quietSince).toBe(d(11));
    });

    it("empty days run on, but not onto another schedule", () => {
      const nearly = stretch("one", null, 1, { [ME]: seq(1, 30), [SAM]: seq(1, 28) });
      expect(after(31, 31, nearly).quietSince).toBeNull();
      expect(after(32, 31, nearly).quietSince).toBe(d(29));
      expect(after(36, 31, nearly, ME, [], "weekly").quietSince).toBeNull();
    });

    it("carries over more than one stretch", () => {
      const empty = stretch("two", "one", 31, { [ME]: seq(31, 60), [SAM]: [] });
      const b = buildBefore(now("two", 61), [quiet, empty], ME, d(61));
      expect(b.idle[SAM]).toEqual({ days: 50, since: d(11), quiet: true, outlasted: true });
    });

    it("starts over after days off, like in a new pact", () => {
      expect(after(36, 33)).toMatchObject({ started: false, quietSince: null, total: 10 });
    });

    it("someone who wasn't there isn't told since when", () => {
      const theirs = { ...quiet, mine: false };
      expect(after(31, 31, theirs, "new")).toMatchObject({ started: true, quietSince: null });
      expect(after(34, 31, theirs, "new").quietSince).toBe(d(31));
      // pushes do know
      expect(after(31, 31, theirs, null).quietSince).toBe(d(11));
    });
  });
});
