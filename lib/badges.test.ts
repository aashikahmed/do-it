import { describe, expect, it } from "vitest";
import { badgeFor, badgeLine, badgeMoment, badgeNews, buildBadges, hasShelf, MILESTONES, topBadge } from "./badges";
import { addDays } from "./dates";
import { goodDaysState } from "./good-days";
import type { PactCore } from "./streak";

const ME = "me";
const none: PactCore = { kind: "break", cadence: "daily", times_per_week: 7, duration_days: 30, start_date: "2026-11-01", freezes_allowed: 0 };
const run: PactCore = { ...none, kind: "build" };
// "some days a week": 5 good days a week
const fiveAWeek: PactCore = { ...none, cadence: "weekly", times_per_week: 5, duration_days: 28 };
/** day n of the pact, from 1 */
const d = (n: number) => addDays("2026-11-01", n - 1);
const seq = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

function badges(pact: PactCore, today: number, good: number[], bad: number[] = [], joined = 1) {
  const on = (days: number[]) => days.map((n) => ({ user_id: ME, day: d(n) }));
  const g = goodDaysState({ pact, members: [{ user_id: ME, joined_on: d(joined) }], checkins: on(good), misses: on(bad), today: d(today) });
  return buildBadges(pact, g, ME);
}
const earned = (b: ReturnType<typeof badges>) => b.earned.map((x) => [x.m, x.on]);

describe("badges", () => {
  it("are earned on the day of the good day that reached them, on build and break pacts alike", () => {
    for (const pact of [none, run]) {
      const b = badges(pact, 4, [1, 2, 3]);
      expect(earned(b)).toEqual([[1, d(1)], [3, d(3)]]);
      expect(b.next).toEqual({ m: 7, need: 4, progress: 0, bonus: false });
      expect(topBadge(b)).toBe(3);
      expect(badgeLine(b)).toBe("4 more to your 7-day badge");
    }
  });

  it("a bad or empty day only puts the next one further away", () => {
    const b = badges(none, 9, seq(1, 5), [6]);
    expect(earned(b)).toEqual([[1, d(1)], [3, d(3)]]);
    expect(b.next).toMatchObject({ m: 7, need: 2, progress: 0.5 });
  });

  it("dates follow the days when an old one is corrected", () => {
    expect(earned(badges(run, 9, [2, 4, 6]))).toEqual([[1, d(2)], [3, d(6)]]);
    expect(earned(badges(run, 9, [2, 3, 4, 6]))).toEqual([[1, d(2)], [3, d(4)]]);
    expect(earned(badges(run, 9, [2, 4]))).toEqual([[1, d(2)]]);
  });

  it("offers what fits the pact, and marks what's past a weekly pace as a bonus", () => {
    const b = badges(fiveAWeek, 22, seq(1, 20));
    expect(b.all.map((x) => x.m)).toEqual(MILESTONES.filter((m) => m <= 28));
    expect(b.all.filter((x) => x.bonus).map((x) => x.m)).toEqual([21]);
    expect(badgeLine(b)).toBe("1 more to your 21-day bonus badge");
    // Sundays off: 25 days to fill
    expect(badges({ ...none, rest_days: 1 }, 1, []).all.at(-1)?.m).toBe(21);
  });

  it("never points at a badge the days left can't reach", () => {
    // 10 good days with 3 days left, yesterday still open: 14 is just in reach
    const good = seq(1, 10);
    expect(badges(run, 28, good).next).toMatchObject({ m: 14, need: 4 });
    const b = badges(run, 29, good);
    expect(b.next).toBeNull();
    expect(badgeLine(b)).toBe("The last one comes at the finish");
    // days off to come don't count as days left (2026-11-29 is a Sunday)
    expect(badges({ ...run, rest_days: 1 }, 28, good).next).toBeNull();
  });

  it("once it's over: what they earned and the finish, or nothing at all", () => {
    const b = badges(none, 35, seq(1, 8));
    expect(b.all.map((x) => x.m)).toEqual([1, 3, 7]);
    expect([b.next, b.finish]).toEqual([null, { on: d(30) }]);
    expect(badgeLine(b)).toBe("4 badges earned");
    const nothing = badges(none, 35, [], [1]);
    expect([hasShelf(nothing), nothing.finish]).toEqual([false, null]);
  });
});

describe("celebrating a badge", () => {
  const news = (top: number, seen: number | null, o = {}) => badgeNews({ top, seen, ended: false, opening: false, ...o });

  it("plays once for one earned since the last look", () => {
    expect(news(7, 3)).toEqual({ celebrate: 7, seen: 7 });
    expect(news(7, 7)).toEqual({ celebrate: null, seen: 7 });
    // earned on another device in the meantime
    expect(news(7, 3, { opening: true }).celebrate).toBe(7);
    expect(badgeMoment(7)).toEqual({ title: "7-day badge", subtitle: "7 good days. It's yours to keep.", badge: 7 });
  });

  it("puts badges from before the first look on the shelf quietly", () => {
    expect(news(14, null, { opening: true })).toEqual({ celebrate: null, seen: 14 });
    expect(news(21, 14).celebrate).toBe(21);
  });

  it("doesn't play again after an undo", () => {
    expect(news(3, 7)).toEqual({ celebrate: null, seen: 7 });
    expect(news(7, 7).celebrate).toBeNull();
  });

  it("a pact that's over only celebrates a last day logged there and then", () => {
    expect(news(30, 21, { ended: true, opening: true })).toEqual({ celebrate: null, seen: 30 });
    expect(news(30, 21, { ended: true }).celebrate).toBe(30);
  });

  it("doesn't count down to the very first badge", () => {
    expect(badgeLine({ earned: [], next: { m: 1, need: 1, progress: 0, bonus: false }, finish: { on: null }, goesOn: false })).toBe("Your first good day earns a badge");
  });
});

describe("badges over more than one stretch", () => {
  // 24 good days from 1 November, then a second stretch from 1 December
  const first = goodDaysState({ pact: run, members: [{ user_id: ME, joined_on: d(1) }], checkins: seq(1, 24).map((n) => ({ user_id: ME, day: d(n) })), misses: [], today: d(31) });
  const before = [{ start: d(1), end: d(30), days: first.people[ME].days, good: 24 }];
  const second = (today: number, good: number[]) => {
    const pact = { ...run, start_date: d(31) };
    const g = goodDaysState({ pact, members: [{ user_id: ME, joined_on: d(31) }], checkins: good.map((n) => ({ user_id: ME, day: d(n) })), misses: [], today: d(today), before: { good: { [ME]: 24 }, between: 24 } });
    return buildBadges(pact, g, ME, before);
  };

  it("count the whole number, with the day each was really earned", () => {
    const b = second(37, seq(31, 36));
    expect(b.good).toBe(30);
    expect(earned(b)).toEqual([[1, d(1)], [3, d(3)], [7, d(7)], [10, d(10)], [14, d(14)], [21, d(21)], [30, d(36)]]);
    expect(b.next).toMatchObject({ m: 40, need: 10 });
    expect(b.all.at(-1)?.m).toBe(50);
  });

  it("the finish one is from the first time they finished", () => {
    expect(second(37, []).finish).toEqual({ on: d(30) });
    expect(second(70, seq(31, 60)).finish).toEqual({ on: d(30) });
  });

  it("only what's new is celebrated", () => {
    expect(badgeFor(24)).toBe(21);
    // the first look since the days were added up
    expect(badgeNews({ top: 21, seen: null, ended: false, opening: true, brought: 21 })).toEqual({ celebrate: null, seen: 21 });
    // seen on another device, or kept as 0
    expect(badgeNews({ top: 21, seen: 0, ended: false, opening: true, brought: 21 })).toEqual({ celebrate: null, seen: 21 });
    expect(badgeNews({ top: 30, seen: 21, ended: false, opening: false, brought: 21 })).toEqual({ celebrate: 30, seen: 30 });
  });

  it("go up to a year", () => {
    expect(MILESTONES.slice(-6)).toEqual([90, 120, 150, 180, 250, 365]);
  });
});

describe("once more days are added", () => {
  const at = (pact: PactCore, today: number, good: number[], goesOn: boolean) => {
    const g = goodDaysState({ pact, members: [{ user_id: ME, joined_on: d(1) }], checkins: good.map((n) => ({ user_id: ME, day: d(n) })), misses: [], today: d(today) });
    return buildBadges(pact, g, ME, [], goesOn);
  };
  it("there's a next badge, even when the days left don't reach it", () => {
    expect(badgeLine(at(run, 28, seq(1, 24), false))).toBe("The last one comes at the finish");
    const b = at(run, 28, seq(1, 24), true);
    expect(badgeLine(b)).toBe("6 more to your 30-day badge");
    expect(b.next).toMatchObject({ m: 30, need: 6 });
  });
  it("also past this one's length, and never as a bonus", () => {
    const b = at(fiveAWeek, 27, seq(1, 22), true);
    expect(b.next).toMatchObject({ m: 30, need: 8, bonus: false });
    expect(b.all.at(-1)).toEqual({ m: 30, on: null, bonus: false });
    expect(badgeLine(at(run, 30, seq(1, 30), true))).toBe("10 more to your 40-day badge");
  });
});
