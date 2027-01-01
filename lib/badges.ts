// Badges: one for each milestone in someone's own good days, on build and break pacts alike. Pure: everything follows
// from lib/good-days.ts, so there's nothing to store and old pacts have theirs from day one. They count someone's whole
// number, earlier stretches included, so a pact that keeps going carries on to the next one and none is earned twice.
//
// A badge's date is the day that good day was. A bad day never takes one away. Correcting an entry can: the date moves
// with the days, and a badge whose days were undone is there to earn again (but is only celebrated once, see badgeNews).

import { addDays, type Day } from "./dates";
import { goodDaysText, type GoodDays } from "./good-days";
import type { Stretch } from "./rounds";
import { isRestDay, type PactCore } from "./streak";

/** Milestones, in good days */
export const MILESTONES = [1, 3, 7, 10, 14, 21, 30, 40, 50, 60, 75, 90, 120, 150, 180, 250, 365];

export interface Badge {
  m: number;
  /** the day it was earned, or null */
  on: Day | null;
  /** past the pace a weekly pact asks for (5 a week, say) */
  bonus: boolean;
}

export interface BadgesModel {
  good: number;
  /** every badge there's room for, smallest first; once it's over, only the ones they earned */
  all: Badge[];
  earned: Badge[];
  /** the one they're working toward; null once the pact is over, or when the days left can't reach another */
  next: { m: number; need: number; progress: number; bonus: boolean } | null;
  /** the badge for finishing, once: `on` is the last day of the first stretch they finished with a good day. null if it's over and there's none for them. */
  finish: { on: Day | null } | null;
  /** more days have been added after these */
  goesOn: boolean;
}

/**
 * `before`: their earlier stretches, oldest first (Before.stretches). `goesOn`: more days have been added after this
 * stretch, so there's always a next one, whether or not the days left here reach it.
 */
export function buildBadges(pact: Pick<PactCore, "rest_days" | "cadence">, g: GoodDays, userId: string, before: Pick<Stretch, "start" | "end" | "days" | "good">[] = [], goesOn = false): BadgesModel {
  const me = g.people[userId];
  const good = me?.total ?? 0;
  const brought = good - (me?.good ?? 0);
  const days = me?.days ?? [];
  const ended = g.phase === "ended";
  const reached = [...before, { start: g.startDate, days }].flatMap((s) => s.days.flatMap((d, i) => (d === "good" ? [addDays(s.start, i)] : [])));
  const { total } = g.possible;
  const goal = g.cadence === "weekly" ? Math.floor((total * g.perWeek) / 7) : total;
  const upTo = goesOn ? (MILESTONES.find((m) => m > good) ?? 0) : 0;
  const every = MILESTONES.filter((m) => m <= Math.max(brought + total, upTo)).map((m) => {
    const on = reached[m - 1] ?? null;
    // what's past this stretch's pace is within reach of the next one's
    return { m, on, bonus: m > brought + goal && !(goesOn && !on) };
  });
  const earned = every.filter((b) => b.on !== null);

  // the good days still open to them: from today on without days off, and yesterday while it can be logged
  const at = days.findIndex((_, i) => addDays(g.startDate, i) === g.today);
  const open = days.filter((d, i) => d === "today" || (d === "ahead" && !isRestDay(pact, addDays(g.startDate, i))) || (d === "empty" && i === at - 1)).length;
  const up = every.find((b) => b.on === null);
  const prev = earned.at(-1)?.m ?? 0;
  const next = !ended && up && (goesOn || up.m - good <= open) ? { m: up.m, need: up.m - good, progress: (good - prev) / (up.m - prev), bonus: up.bonus } : null;

  // an earlier stretch that's still running hasn't been finished yet
  const finished = [...before, { start: g.startDate, end: g.endDate, good: me?.good ?? 0 }].find((s) => s.good > 0 && s.end < g.today);
  return { good, goesOn, all: ended ? earned : every, earned, next, finish: finished ? { on: finished.end } : ended ? null : { on: null } };
}

/** The line under the shelf: "7 more to your 21-day badge" */
export function badgeLine(b: Pick<BadgesModel, "earned" | "next" | "finish" | "goesOn">): string {
  if (b.next?.m === 1) return "Your first good day earns a badge";
  if (b.next) return `${b.next.need} more to your ${b.next.m}-day ${b.next.bonus ? "bonus " : ""}badge`;
  if (b.finish && !b.finish.on && !b.goesOn) return "The last one comes at the finish";
  const n = b.earned.length + (b.finish?.on ? 1 : 0);
  return `${n} ${n === 1 ? "badge" : "badges"} earned`;
}

/** nothing earned and nothing left to earn: no shelf */
export function hasShelf(b: Pick<BadgesModel, "earned" | "next">) {
  return b.earned.length > 0 || b.next !== null;
}

/** The highest badge earned, or 0 */
export function topBadge(b: Pick<BadgesModel, "earned">) {
  return b.earned.at(-1)?.m ?? 0;
}

/** The highest badge a number of good days comes to, or 0 */
export function badgeFor(good: number) {
  return MILESTONES.findLast((m) => m <= good) ?? 0;
}

/**
 * Is there a badge to celebrate, and what counts as seen from now on? `seen` is the highest one this device has shown
 * or known about; null the first time it looks, when badges from before go on the shelf quietly. `opening` is the first
 * look since the screen opened: a pact that's over has nothing new to say then, only when a last day is logged on it.
 * `brought` is the highest badge from earlier stretches: that one had its moment there.
 */
export function badgeNews(o: { top: number; seen: number | null; ended: boolean; opening: boolean; brought?: number }): { celebrate: number | null; seen: number } {
  const known = Math.max(o.seen ?? 0, o.brought ?? 0);
  const quiet = o.seen === null || (o.opening && o.ended);
  return { celebrate: !quiet && o.top > known ? o.top : null, seen: Math.max(known, o.top) };
}

/** The full-screen moment for a badge */
export function badgeMoment(m: number) {
  return { title: `${m}-day badge`, subtitle: `${goodDaysText(m)}. It's yours to keep.`, badge: m };
}
