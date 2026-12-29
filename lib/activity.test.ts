import { describe, expect, it } from "vitest";
import { activityDays, canChangeDay, catchUpRun, previewText, showsAsChanged, type ActivityCheckin, type ActivityMiss, type DayChange } from "./activity";
import type { PactBundle } from "./data";
import { addDays } from "./dates";
import { goodDaysState, yesterdayOpen } from "./good-days";
import type { Kind, MemberCore, MissCore, PactCore } from "./streak";

const A = "a";
const B = "b";
const both: MemberCore[] = [
  { user_id: A, joined_on: "2026-11-01" },
  { user_id: B, joined_on: "2026-11-01" },
];
const daily: PactCore = { kind: "build", cadence: "daily", times_per_week: 7, duration_days: 30, start_date: "2026-11-01", freezes_allowed: 3 };
const weekly: PactCore = { ...daily, cadence: "weekly", times_per_week: 3, duration_days: 28 };
const range = (from: string, n: number) => Array.from({ length: n }, (_, i) => addDays(from, i));
let n = 0;
const ci = (u: string, days: string[], extra: Partial<ActivityCheckin> = {}): ActivityCheckin[] =>
  days.map((day) => ({ id: `${u}-${day}-${n++}`, user_id: u, day, created_at: `${day}T12:00:00Z`, ...extra }));
const miss = (u: string, day: string, at = `${day}T20:00:00Z`): ActivityMiss => ({ user_id: u, day, created_at: at });
const change = (day: string, before: DayChange["before"], after: DayChange["after"], at: string): DayChange => ({ user_id: A, day, before, before_value: null, after, after_value: null, created_at: at });

describe("activity", () => {
  const today = "2026-11-08";
  const feed = (kind: Kind, checkins: ActivityCheckin[], misses: ActivityMiss[] = [], changes: DayChange[] = []) => activityDays({ kind, checkins, misses, changes, today });
  const rowsOn = (days: ReturnType<typeof feed>, day: string) => days.find((d) => d.day === day)?.rows ?? [];

  it("lists check-ins, newest day and newest entry first, and nothing for days nobody logged", () => {
    const out = feed("build", [...ci(A, ["2026-11-01", "2026-11-03"]), ...ci(B, ["2026-11-03"], { created_at: "2026-11-03T18:00:00Z" })]);
    expect(out.map((d) => d.day)).toEqual(["2026-11-03", "2026-11-01"]);
    expect(rowsOn(out, "2026-11-03").map((r) => r.user)).toEqual([B, A]);
  });

  it("break pacts show 'I gave in'", () => {
    const out = feed("break", ci(A, ["2026-11-01"]), [miss(A, "2026-11-02")]);
    expect(rowsOn(out, "2026-11-02")).toMatchObject([{ type: "miss", user: A, change: null }]);
  });

  it("build pacts only show a miss that replaced a check-in", () => {
    const misses = ["2026-11-02", "2026-11-03", "2026-11-04"].map((d) => miss(A, d));
    const out = feed("build", [], misses, [change("2026-11-03", "none", "missed", "2026-11-05T10:00:00Z"), change("2026-11-04", "did", "missed", "2026-11-05T10:00:00Z")]);
    expect(out.map((d) => d.day)).toEqual(["2026-11-04"]);
    expect(out[0].rows).toMatchObject([{ type: "miss", change: { before: "did" } }]);
  });

  it("attaches the latest change to the row", () => {
    const changes = [
      change("2026-11-03", "none", "did", "2026-11-05T10:00:00Z"),
      change("2026-11-03", "missed", "did", "2026-11-07T10:00:00Z"),
      change("2026-11-03", "did", "missed", "2026-11-06T10:00:00Z"),
    ];
    expect(rowsOn(feed("build", ci(A, ["2026-11-03"]), [], changes), "2026-11-03")).toMatchObject([{ type: "checkin", change: { before: "missed", created_at: "2026-11-07T10:00:00Z" } }]);
  });
});

describe("the catch-up card", () => {
  const today = "2026-11-10";
  const run = (pact: PactCore, days: string[], { on = today, answered = [], me = both[0] }: { on?: string; answered?: string[]; me?: MemberCore } = {}) => {
    const g = goodDaysState({ pact, members: [me, both[1]], checkins: [...ci(A, days), ...ci(B, range("2026-11-01", 9))], misses: [], today: on });
    return catchUpRun(pact, g, me, answered);
  };

  it("runs from the first empty day to the day before yesterday", () => {
    expect(run(daily, range("2026-11-01", 3))).toEqual({ start: "2026-11-04", end: "2026-11-08", days: range("2026-11-04", 5) });
  });

  it("offers days before your first check-in too, but none from before you joined", () => {
    expect(run(daily, [])?.days).toEqual(range("2026-11-01", 8));
    expect(run(daily, [], { me: { user_id: A, joined_on: "2026-11-05" } })?.days).toEqual(range("2026-11-05", 4));
  });

  it("needs 3 days, and stops asking once you're back", () => {
    expect(run(daily, range("2026-11-01", 6))).toBeNull();
    expect(run(daily, [...range("2026-11-01", 3), ...range("2026-11-07", 3)])).toBeNull();
  });

  it("leaves alone the days you've answered or skipped", () => {
    expect(run(daily, range("2026-11-01", 3), { answered: ["2026-11-04"] })?.days).toEqual(range("2026-11-05", 4));
    expect(run(daily, range("2026-11-01", 3), { answered: ["2026-11-08"] })).toBeNull();
  });

  it("skips a day off without ending the run", () => {
    // Nov 6 2026 is a Friday (bit 5), Nov 8 a Sunday (bit 0)
    expect(run({ ...daily, kind: "break", rest_days: 1 << 5 }, range("2026-11-01", 3))?.days).toEqual(["2026-11-04", "2026-11-05", "2026-11-07", "2026-11-08"]);
    expect(run({ ...daily, kind: "break", rest_days: 1 }, range("2026-11-02", 2))?.days).toEqual(range("2026-11-04", 4));
  });

  it("weekly pacts: a week that met its target has nothing to fill in", () => {
    const week1 = range("2026-11-01", 3);
    expect(run(weekly, week1, { on: "2026-11-13" })?.days).toEqual(range("2026-11-08", 4));
    expect(run(weekly, [...week1, ...range("2026-11-08", 3)], { on: "2026-11-15" })).toBeNull();
  });

  it("still offers the last days just after the end, then stops", () => {
    expect(run(daily, range("2026-11-01", 20), { on: "2026-12-01" })?.end).toBe("2026-11-29");
    expect(run(daily, range("2026-11-01", 20), { on: "2026-12-03" })).toBeNull();
  });
});

describe("which days can be changed", () => {
  const me = { joined_on: "2026-11-01", left_on: null };
  it("any day of the round that's over, until a week after it ends", () => {
    expect(canChangeDay(daily, me, "2026-11-03", "2026-11-10")).toBe(true);
    expect(canChangeDay(daily, me, "2026-11-10", "2026-11-10")).toBe(false);
    expect(canChangeDay(daily, me, "2026-10-31", "2026-11-10")).toBe(false);
    // ends Nov 30: changeable through Dec 7
    expect(canChangeDay(daily, me, "2026-11-30", "2026-12-07")).toBe(true);
    expect(canChangeDay(daily, me, "2026-11-30", "2026-12-08")).toBe(false);
  });
  it("not before you joined, after you left, or on a day off", () => {
    expect(canChangeDay(daily, { joined_on: "2026-11-05", left_on: null }, "2026-11-04", "2026-11-10")).toBe(false);
    expect(canChangeDay(daily, { joined_on: "2026-11-01", left_on: "2026-11-08" }, "2026-11-04", "2026-11-10")).toBe(false);
    expect(canChangeDay({ ...daily, rest_days: 1 << 3 }, me, "2026-11-04", "2026-11-10")).toBe(false);
  });
});

describe("what a change makes", () => {
  const today = "2026-11-10";
  const preview = (pact: PactCore, days: string[], answers: Parameters<typeof previewText>[2], misses: MissCore[] = []) => {
    const checkins = ci(A, days);
    const goodDays = goodDaysState({ pact, members: both, checkins, misses, today });
    return previewText({ pact, allMembers: both, checkins, misses, today, goodDays } as unknown as PactBundle, A, answers);
  };
  const quit: PactCore = { ...daily, kind: "break" };

  it("says what your number becomes, either way", () => {
    expect(preview(daily, range("2026-11-01", 3), [{ day: "2026-11-05", did: true, value: null }])).toEqual({ text: "That makes 4 good days.", up: true });
    expect(preview(quit, range("2026-11-01", 2), [{ day: "2026-11-02", did: false, value: null }])).toEqual({ text: "That makes 1 good day.", up: false });
  });

  it("says it stays the same, and nothing at all at 0", () => {
    expect(preview(quit, range("2026-11-01", 3), [{ day: "2026-11-05", did: false, value: null }])).toEqual({ text: "Still 3 good days.", up: false });
    expect(preview(daily, [], [{ day: "2026-11-05", did: false, value: null }])).toBeNull();
  });

  it("adds up several days at once, and a day over the limit isn't one", () => {
    const answers = [{ day: "2026-11-04", did: true, value: 1 }, { day: "2026-11-05", did: true, value: 4 }, { day: "2026-11-06", did: false, value: null }];
    expect(preview({ ...quit, target: 2 }, range("2026-11-01", 3), answers)?.text).toBe("That makes 4 good days.");
  });
});

describe("what partners see as changed", () => {
  it("mirrors activityDays(): an empty build day answered \"I didn't do it\" shows nothing", () => {
    expect(showsAsChanged("build", false, false)).toBe(false);
    expect(showsAsChanged("build", false, null)).toBe(false);
    expect(showsAsChanged("build", true, false)).toBe(true);
    expect(showsAsChanged("build", false, true)).toBe(true);
    expect(showsAsChanged("break", false, false)).toBe(true);
  });
});

describe("yesterday for someone who joined midweek", () => {
  it("can be logged, but not answered \"I didn't do it\" before joined_on", () => {
    const pact: PactCore = { kind: "build", cadence: "weekly", times_per_week: 3, duration_days: 28, start_date: "2026-11-01", freezes_allowed: 0 };
    const member = { user_id: "z", joined_on: "2026-11-08" };
    const g = goodDaysState({ pact, members: [member], checkins: [{ user_id: "z", day: "2026-11-04" }, { user_id: "z", day: "2026-11-05" }], misses: [], today: "2026-11-08" });
    expect(yesterdayOpen(g, "z")).toBe(true);
    expect(canChangeDay(pact, member, "2026-11-07", "2026-11-08")).toBe(false);
  });
});
