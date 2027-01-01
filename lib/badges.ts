// Badges: one for each milestone in someone's own good days, on build and break pacts alike. Pure: everything follows
// from lib/good-days.ts, so there's nothing to store and old pacts have theirs from day one.
//
// A badge's date is the day that good day was. A bad day never takes one away. Correcting an entry can: the date moves
// with the days, and a badge whose days were undone is there to earn again (but is only celebrated once, see badgeNews).

import { addDays, type Day } from "./dates";
import { goodDaysText, type GoodDays } from "./good-days";
import { isRestDay, type PactCore } from "./streak";

/** Milestones, in good days */
export const MILESTONES = [1, 3, 7, 10, 14, 21, 30, 40, 50, 60, 75, 90];

export interface Badge {
  m: number;
  /** the day it was earned, or null */
  on: Day | null;
  /** past the pace a weekly pact asks for (5 a week, say) */
  bonus: boolean;
}

export interface BadgesModel {
  good: number;
  /** every badge this pact has room for, smallest first; once it's over, only the ones they earned */
  all: Badge[];
  earned: Badge[];
  /** the one they're working toward; null once the pact is over, or when the days left can't reach another */
  next: { m: number; need: number; progress: number; bonus: boolean } | null;
  /** the badge for the finish. `on` is the pact's last day once it's over; null if there's none for them (no good days). */
  finish: { on: Day | null } | null;
}

export function buildBadges(pact: Pick<PactCore, "rest_days" | "cadence">, g: GoodDays, userId: string): BadgesModel {
  const me = g.people[userId];
  const good = me?.good ?? 0;
  const days = me?.days ?? [];
  const ended = g.phase === "ended";
  const reached = days.flatMap((d, i) => (d === "good" ? [addDays(g.startDate, i)] : []));
  const { total } = g.possible;
  const goal = g.cadence === "weekly" ? Math.floor((total * g.perWeek) / 7) : total;
  const every = MILESTONES.filter((m) => m <= total).map((m) => ({ m, on: reached[m - 1] ?? null, bonus: m > goal }));
  const earned = every.filter((b) => b.on !== null);

  // the good days still open to them: from today on without days off, and yesterday while it can be logged
  const at = days.findIndex((_, i) => addDays(g.startDate, i) === g.today);
  const open = days.filter((d, i) => d === "today" || (d === "ahead" && !isRestDay(pact, addDays(g.startDate, i))) || (d === "empty" && i === at - 1)).length;
  const up = every.find((b) => b.on === null);
  const prev = earned.at(-1)?.m ?? 0;
  const next = !ended && up && up.m - good <= open ? { m: up.m, need: up.m - good, progress: (good - prev) / (up.m - prev), bonus: up.bonus } : null;

  return { good, all: ended ? earned : every, earned, next, finish: ended ? (good > 0 ? { on: g.endDate } : null) : { on: null } };
}

/** The line under the shelf: "7 more to your 21-day badge" */
export function badgeLine(b: Pick<BadgesModel, "earned" | "next" | "finish">): string {
  if (b.next?.m === 1) return "Your first good day earns a badge";
  if (b.next) return `${b.next.need} more to your ${b.next.m}-day ${b.next.bonus ? "bonus " : ""}badge`;
  if (b.finish && !b.finish.on) return "The last one comes at the finish";
  const n = b.earned.length + (b.finish ? 1 : 0);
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

/**
 * Is there a badge to celebrate, and what counts as seen from now on? `seen` is the highest one this device has shown
 * or known about; null the first time it looks, when badges from before go on the shelf quietly. `opening` is the first
 * look since the screen opened: a pact that's over has nothing new to say then, only when a last day is logged on it.
 */
export function badgeNews(o: { top: number; seen: number | null; ended: boolean; opening: boolean }): { celebrate: number | null; seen: number } {
  const seen = Math.max(o.seen ?? 0, o.top);
  const quiet = o.seen === null || (o.opening && o.ended);
  return { celebrate: !quiet && o.top > (o.seen ?? 0) ? o.top : null, seen };
}

/** The full-screen moment for a badge */
export function badgeMoment(m: number) {
  return { title: `${m}-day badge`, subtitle: `${goodDaysText(m)}. It's yours to keep.`, badge: m };
}
