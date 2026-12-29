import { describe, expect, it } from "vitest";
import { addDays, type Day } from "./dates";
import { backOnIt, canRemind, dayKind, goodDaysAfter, goodDaysState, goodDaysText, yesterdayOpen, type GoodDaysInput } from "./good-days";
import { computePactState, type CheckinCore, type MemberCore, type MissCore, type PactCore } from "./streak";
import { buildTokens } from "./tokens";

const A = "a";
const B = "b";
const START = "2026-11-01"; // a Sunday
/** the nth day of the pact, 1-based */
const d = (n: number) => addDays(START, n - 1);
const run = (user_id: string, from: number, to: number): CheckinCore[] => Array.from({ length: to - from + 1 }, (_, i) => ({ user_id, day: d(from + i) }));
const on = (user_id: string, ...ns: number[]) => ns.map((n) => ({ user_id, day: d(n) }));

const daily: PactCore = { kind: "build", cadence: "daily", times_per_week: 7, duration_days: 30, start_date: START, freezes_allowed: 3 };
const weekly: PactCore = { ...daily, cadence: "weekly", times_per_week: 5, duration_days: 28 };
const quit: PactCore = { ...daily, kind: "break" };
const quitWeekly: PactCore = { ...weekly, kind: "break" };
const solo: MemberCore[] = [{ user_id: A, joined_on: START }];
const both: MemberCore[] = [...solo, { user_id: B, joined_on: START }];

function input(pact: PactCore, today: Day, checkins: CheckinCore[] = [], misses: MissCore[] = [], members: GoodDaysInput["members"] = solo): GoodDaysInput {
  return { pact, members, checkins, misses, today };
}
const state = (...args: Parameters<typeof input>) => goodDaysState(input(...args));

describe("what makes a day good", () => {
  it("build: any check-in, whatever the number, and an old miss row says nothing", () => {
    const g = state({ ...daily, target: 20 }, d(4), [{ user_id: A, day: d(1), value: 2 }, { user_id: A, day: d(2), value: null }], on(A, 2, 3));
    expect(g.people[A].days.slice(0, 5)).toEqual(["good", "good", "empty", "today", "ahead"]);
    expect(g.people[A].good).toBe(2);
  });

  it("break: a check-in within the limit, and 'I gave in' wins over it in any order", () => {
    const g = state(quit, d(4), on(A, 1, 2), on(A, 2, 3));
    expect(g.people[A].days.slice(0, 4)).toEqual(["good", "bad", "bad", "today"]);
    expect(g.people[A].good).toBe(1);
  });

  it("break: the limit steps down each week and never below 0", () => {
    const pact = { ...quit, target: 3, limit_step: 2 };
    const at = (n: number, value: number | null) => ({ user_id: A, day: d(n), value });
    const g = state(pact, d(20), [at(7, 3), at(8, 3), at(9, 1), at(15, 1), at(16, 0), at(17, null)]);
    expect([7, 8, 9, 15, 16, 17].map((n) => dayKind(g, A, d(n)))).toEqual(["good", "bad", "good", "bad", "good", "good"]);
  });

  it("counts a day once, however many rows it has", () => {
    expect(state(daily, d(3), [...on(A, 1, 1), { user_id: A, day: d(1), made_up: true }]).people[A].good).toBe(1);
    expect(state({ ...quit, target: 2 }, d(3), [{ user_id: A, day: d(1), value: 5 }, { user_id: A, day: d(1), value: 1 }]).people[A].good).toBe(0);
    expect(state(quit, d(3), [], on(A, 1, 1)).people[A].days[0]).toBe("bad");
  });

  it("a made-up check-in counts as the day it's for", () => {
    expect(dayKind(state(daily, d(3), [{ user_id: A, day: d(2), made_up: true }]), A, d(2))).toBe("good");
  });

  it("ignores days outside the pact, days to come and people who were never in it", () => {
    const g = state(daily, d(5), [...on(A, 0, 6, 31), ...on("stranger", 1)]);
    expect(g.people[A].good).toBe(0);
    expect(g.people[A].started).toBe(false);
    expect(g.between).toBe(0);
    expect([dayKind(g, A, d(0)), dayKind(g, A, d(31)), dayKind(g, "stranger", d(1))]).toEqual(["out", "out", "out"]);
  });

  it("days off are neither good nor bad, and never asked for", () => {
    const g = state({ ...quit, rest_days: 1 }, d(8), run(A, 2, 7)); // Sundays off
    expect(g.people[A].days.slice(0, 9)).toEqual(["off", "good", "good", "good", "good", "good", "good", "off", "ahead"]);
    expect(g.possible).toEqual({ total: 25 });
  });

  it("agrees with the tokens on a break pact", () => {
    const pact = { ...quit, target: 2, rest_days: 1 };
    const checkins = [...run(A, 1, 9), { user_id: A, day: d(10), value: 3 }];
    const misses = on(A, 4, 12);
    const t = buildTokens({ pact, phase: "active", userId: A, checkins, misses, today: d(14) });
    expect(state(pact, d(14), checkins, misses).people[A].good).toBe(t.clean);
    expect(t.clean).toBe(8);
  });
});

describe("where the pact is", () => {
  it("matches the engine's phase, day number and end date", () => {
    for (const pact of [daily, weekly, { ...weekly, duration_days: 10 }])
      for (const today of [d(-3), d(1), d(18), d(pact.duration_days), d(pact.duration_days + 1), d(60)]) {
        const g = state(pact, today);
        const s = computePactState(pact, solo, [], [], today);
        expect([g.phase, g.dayNumber, g.endDate]).toEqual([s.phase, s.dayNumber, s.endDate]);
        expect(g.week && [g.week.number, g.week.of, g.week.start, g.week.end]).toEqual(
          pact.cadence === "weekly" && s.current ? [s.current.index + 1, s.periods.length, s.current.start, s.current.end] : null,
        );
      }
  });

  it("before it starts, nothing is asked", () => {
    const g = state(weekly, d(0), [], [], both);
    expect(new Set(g.people[A].days)).toEqual(new Set(["ahead"]));
    expect(g.possible).toEqual({ total: 28 });
    expect(g.people[A].week).toBeNull();
    expect(yesterdayOpen(g, A)).toBe(false);
  });

  it("once it's over, the days stay and nobody is quiet", () => {
    const g = state(daily, d(40), run(A, 1, 24));
    expect(g.people[A].good).toBe(24);
    expect(g.possible).toEqual({ total: 30 });
    expect(g.people[A].days.slice(24)).toEqual(Array(6).fill("empty"));
    expect(g.people[A].quietSince).toBeNull();
  });
});

describe("joining and leaving", () => {
  it("a check-in on the day they joined counts, days before are not theirs", () => {
    const members = [...solo, { user_id: B, joined_on: d(11) }];
    const before = state(daily, d(10), [], [], members);
    expect(before.people[B].days.slice(8, 11)).toEqual(["out", "today", "ahead"]);
    const after = state(daily, d(12), on(B, 10), [], members);
    expect(after.people[B].days.slice(8, 12)).toEqual(["out", "good", "empty", "today"]);
    // joined and logged nothing: that day isn't held against them
    expect(state(daily, d(12), [], [], members).people[B].days.slice(9, 12)).toEqual(["out", "empty", "today"]);
  });

  it("someone who left keeps their days in the total", () => {
    const members = [...solo, { user_id: B, joined_on: START, left_on: d(5) }];
    const g = state(daily, d(10), [...run(A, 1, 9), ...run(B, 1, 3), ...on(B, 5)], [], members);
    expect(g.people[B]).toMatchObject({ good: 4, here: false, quietSince: null });
    expect(g.people[B].days.slice(3, 7)).toEqual(["empty", "good", "out", "out"]);
    expect(g.between).toBe(13);
    expect(state(weekly, d(10), [], [], members).people[B].week).toBeNull();
  });
});

describe("the week in progress", () => {
  const week = (pact: PactCore, today: number, checkins: CheckinCore[], misses: MissCore[] = [], members = solo) => state(pact, d(today), checkins, misses, members).people[A].week;

  it("counts good days toward the target, and past it", () => {
    expect(week(weekly, 10, on(A, 7, 8, 9))).toEqual({ count: 2, target: 5, togo: 3, room: 5, pace: "ok" });
    expect(week(weekly, 14, run(A, 8, 13))).toEqual({ count: 6, target: 5, togo: 0, room: 1, pace: "met" });
    expect(state(weekly, d(10)).week).toEqual({ number: 2, of: 4, start: d(8), end: d(14), daysLeft: 5 });
  });

  it("is tight when every day left is needed, and out of reach after that", () => {
    expect(week(weekly, 10, [])).toMatchObject({ togo: 5, room: 5, pace: "tight" });
    expect(week(weekly, 10, on(A, 10))).toMatchObject({ togo: 4, room: 4, pace: "tight" });
    expect(week(weekly, 11, [])).toMatchObject({ togo: 5, room: 4, pace: "out" });
  });

  it("break: a bad day uses today up, and an unanswered yesterday can still turn out good", () => {
    expect(week(quitWeekly, 10, on(A, 8, 9), on(A, 10))).toMatchObject({ count: 2, room: 4, pace: "ok" });
    expect(week(quitWeekly, 14, run(A, 8, 10), on(A, 11, 12))).toMatchObject({ count: 3, togo: 2, room: 2, pace: "tight" });
    // not a yesterday from the week before
    expect(week(quitWeekly, 8, [])).toMatchObject({ room: 7 });
  });

  it("a short last week asks for no more days than it has", () => {
    expect(week({ ...weekly, duration_days: 10 }, 8, on(A, 8))).toEqual({ count: 1, target: 3, togo: 2, room: 2, pace: "tight" });
  });

  it("never presses someone who joined partway through the week", () => {
    const members = [{ user_id: A, joined_on: d(8) }];
    expect(week(weekly, 3, [], [], members)).toMatchObject({ room: 5, pace: "ok" });
    expect(week(weekly, 4, [], [], members)).toMatchObject({ room: 4, pace: "out" });
    expect(week(weekly, 10, [], [], members)).toMatchObject({ pace: "tight" });
  });

  it("is null on daily pacts", () => {
    expect(week(daily, 3, [])).toBeNull();
    expect(state(daily, d(3)).week).toBeNull();
  });
});

describe("quiet", () => {
  const since = (pact: PactCore, today: number, checkins: CheckinCore[], misses: MissCore[] = []) => state(pact, d(today), checkins, misses).people[A].quietSince;

  it("starts after 3 full days with nothing logged, today not included", () => {
    expect(since(daily, 5, on(A, 1))).toBe(d(2));
    expect(since(daily, 4, on(A, 1))).toBeNull();
    expect(since(daily, 9, on(A, 1))).toBe(d(2));
    expect(since(daily, 5, on(A, 1, 5))).toBeNull();
  });

  it("takes 7 days on a weekly pact", () => {
    expect(since(weekly, 9, on(A, 2))).toBeNull();
    expect(since(weekly, 10, on(A, 2))).toBe(d(3));
  });

  it("skips days off", () => {
    const pact = { ...quit, rest_days: 1 }; // days 1, 8, 15 off
    expect(since(pact, 10, on(A, 6))).toBeNull();
    expect(since(pact, 11, on(A, 6))).toBe(d(7));
  });

  it("break: 'I gave in' is an answer, today's too", () => {
    expect(since(quit, 6, on(A, 1), on(A, 4))).toBeNull();
    expect(since(quit, 6, on(A, 1), on(A, 6))).toBeNull();
    expect(since(quit, 6, on(A, 1))).toBe(d(2));
  });

  it("counts \"I gave in\" as having started, and ignores it on build pacts", () => {
    const said: MissCore[] = [{ user_id: A, day: d(1) }];
    expect(state(quit, d(2), [], said).people[A].started).toBe(true);
    expect(state(daily, d(2), [], said).people[A].started).toBe(false);
  });

  it("never someone who hasn't started", () => {
    expect(since(daily, 20, [])).toBeNull();
  });
});

describe("yesterday and reminders", () => {
  it("asks about an empty yesterday, also the day after the pact ends", () => {
    expect(yesterdayOpen(state(daily, d(5), on(A, 1)), A)).toBe(true);
    expect(yesterdayOpen(state(daily, d(5), on(A, 4)), A)).toBe(false);
    expect(yesterdayOpen(state(quit, d(5), on(A, 1), on(A, 4)), A)).toBe(false);
    expect(yesterdayOpen(state({ ...quit, rest_days: 1 }, d(9), on(A, 2)), A)).toBe(false);
    expect(yesterdayOpen(state(daily, d(31), on(A, 1)), A)).toBe(true);
    expect(yesterdayOpen(state(daily, d(32), on(A, 1)), A)).toBe(false);
  });

  it("weekly build: only when the week just ended one short", () => {
    expect(yesterdayOpen(state(weekly, d(8), run(A, 1, 4)), A)).toBe(true);
    expect(yesterdayOpen(state(weekly, d(8), run(A, 1, 3)), A)).toBe(false);
    expect(yesterdayOpen(state(weekly, d(8), run(A, 1, 5)), A)).toBe(false);
    expect(yesterdayOpen(state(weekly, d(6), run(A, 1, 4)), A)).toBe(false);
    expect(yesterdayOpen(state({ ...weekly, duration_days: 10 }, d(11), on(A, 8, 9)), A)).toBe(true);
    expect(yesterdayOpen(state(quitWeekly, d(6), run(A, 1, 4)), A)).toBe(true);
  });

  it("leaves people alone until they've started, unless nobody has", () => {
    const g = state(daily, d(5), on(A, 3), [], both);
    expect([yesterdayOpen(g, A), yesterdayOpen(g, B)]).toEqual([true, false]);
    expect([canRemind(g, A), canRemind(g, B)]).toEqual([true, false]);
    expect(canRemind(state(daily, d(5), [], [], both), B)).toBe(true);
  });

  it("build: stops asking once they've said they didn't do it", () => {
    const g = state(daily, d(5), on(A, 1, 2), [{ user_id: A, day: d(4) }]);
    expect(dayKind(g, A, d(4))).toBe("empty");
    expect(yesterdayOpen(g, A)).toBe(false);
    expect(yesterdayOpen(state(daily, d(6), on(A, 1, 2), [{ user_id: A, day: d(4) }]), A)).toBe(true);
  });

  it("asks someone new to a break pact about yesterday, without a reminder", () => {
    const g = state(quit, d(5), on(A, 3), [], both);
    expect([yesterdayOpen(g, B), canRemind(g, B)]).toEqual([true, false]);
    const late = [...solo, { user_id: B, joined_on: d(5) }];
    expect(yesterdayOpen(state(quit, d(5), on(A, 3), [], late), B)).toBe(false);
  });

  describe("someone who joins a weekly break pact partway through", () => {
    // joined on day 3, counts from day 8
    const joiner = (joined_day?: Day) => [...solo, { user_id: B, joined_on: d(8), joined_day }];
    const at = (today: number, checkins: CheckinCore[] = [], misses: MissCore[] = [], joined_day: Day | undefined = d(3)) =>
      state(quitWeekly, d(today), [...run(A, 1, today - 1), ...checkins], misses, joiner(joined_day));

    it("is asked about their first days, from the day they joined", () => {
      expect([3, 4, 5, 8, 9].map((n) => yesterdayOpen(at(n), B))).toEqual([false, true, true, true, true]);
      expect(yesterdayOpen(at(5, [], on(B, 4)), B)).toBe(false);
      // today's answer doesn't settle yesterday
      expect(yesterdayOpen(at(5, [], on(B, 5)), B)).toBe(true);
      // the cron doesn't say when they joined, and never asks before joined_on
      expect(yesterdayOpen(state(quitWeekly, d(5), run(A, 1, 4), [], [...solo, { user_id: B, joined_on: d(8) }]), B)).toBe(false);
    });

    it("not on a build pact, a day off, or after they left", () => {
      expect(yesterdayOpen(state(weekly, d(8), run(A, 1, 4), [], joiner(d(3))), B)).toBe(false);
      const daily = [...solo, { user_id: B, joined_on: d(9), joined_day: d(8) }];
      expect(yesterdayOpen(state({ ...quit, rest_days: 1 }, d(9), [], [], daily), B)).toBe(false);
      expect(yesterdayOpen(state(quitWeekly, d(5), [], [], [...solo, { user_id: B, joined_on: d(8), joined_day: d(3), left_on: d(5) }]), B)).toBe(false);
    });

    it("starts with any answer, a \"gave in\" too", () => {
      expect(at(6, [], on(B, 3)).people[B].days.slice(1, 6)).toEqual(["out", "bad", "empty", "empty", "today"]);
      expect(at(6, on(B, 3)).people[B].days.slice(1, 6)).toEqual(["out", "good", "empty", "empty", "today"]);
    });

    it("but a \"gave in\" doesn't make the days before joined_on count toward going quiet", () => {
      expect(at(14, [], on(B, 3)).people[B].quietSince).toBeNull();
      expect(at(15, [], on(B, 3)).people[B].quietSince).toBe(d(8));
    });
  });

  it("stops reminding a quiet person while someone else carries on", () => {
    const g = state(daily, d(9), [...run(A, 1, 8), ...on(B, 1)], [], both);
    expect([canRemind(g, A), canRemind(g, B)]).toEqual([true, false]);
    expect(canRemind(state(daily, d(9), on(A, 1)), A)).toBe(true);
    const gone = [...solo, { user_id: B, joined_on: START, left_on: d(3) }];
    expect(canRemind(state(daily, d(9), run(A, 1, 8), [], gone), B)).toBe(false);
  });
});

describe("back on it", () => {
  it("build, daily: yesterday was empty and it isn't their first", () => {
    expect(backOnIt(state(daily, d(5), on(A, 1, 3)), A)).toBe(true);
    expect(backOnIt(state(daily, d(5), on(A, 1, 3, 5)), A)).toBe(true); // same once it's logged
    expect(backOnIt(state(daily, d(5), on(A, 4)), A)).toBe(false);
    expect(backOnIt(state(daily, d(5), []), A)).toBe(false);
    expect(backOnIt(state(daily, d(1), []), A)).toBe(false);
  });

  it("build, weekly: nothing for 7 days", () => {
    expect(backOnIt(state(weekly, d(10), on(A, 2)), A)).toBe(true);
    expect(backOnIt(state(weekly, d(9), on(A, 2)), A)).toBe(false);
    expect(backOnIt(state(weekly, d(4), on(A, 1)), A)).toBe(false);
  });

  it("break: the day before was a bad one, looking past days off", () => {
    expect(backOnIt(state(quit, d(5), on(A, 1), on(A, 4)), A)).toBe(true);
    expect(backOnIt(state(quit, d(5), on(A, 1), on(A, 3)), A)).toBe(false);
    expect(backOnIt(state({ ...quit, target: 1 }, d(5), [{ user_id: A, day: d(1) }, { user_id: A, day: d(4), value: 2 }]), A)).toBe(true);
    expect(backOnIt(state({ ...quit, rest_days: 1 }, d(9), on(A, 2), on(A, 7)), A)).toBe(true);
    // asked the next morning: the good day is yesterday's
    expect(backOnIt(state(quit, d(6), on(A, 1), on(A, 4)), A, d(5))).toBe(true);
  });
});

describe("previews and totals", () => {
  it("says what the number becomes, without touching anyone else's", () => {
    const x = input(quit, d(6), [...run(A, 1, 4), ...on(B, 1)], on(A, 5), both);
    expect(goodDaysAfter(x, A, [{ day: d(5), did: true }])).toBe(5);
    expect(goodDaysAfter(x, A, [{ day: d(2), did: false }, { day: d(3), did: false }])).toBe(2);
    expect(goodDaysAfter({ ...x, pact: { ...quit, target: 2 } }, A, [{ day: d(5), did: true, value: 3 }])).toBe(4);
    expect(goodDaysAfter(input(daily, d(6), run(A, 1, 4)), A, [{ day: d(2), did: false }])).toBe(3);
    expect(x.checkins).toHaveLength(5);
  });

  it("adds everyone up, and a bad day takes nothing away", () => {
    const checkins = [...run(A, 1, 5), ...run(B, 2, 4)];
    expect(state(quit, d(7), checkins, [], both).between).toBe(8);
    expect(state(quit, d(7), checkins, on(A, 6), both).between).toBe(8);
  });

  it("words the number", () => {
    expect([goodDaysText(0), goodDaysText(1), goodDaysText(15)]).toEqual(["0 good days", "1 good day", "15 good days"]);
  });
});
