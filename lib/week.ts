// A weekly pact's weeks: which day they end, what someone still needs this week, and the week day by day. Pure: where
// someone stands comes from lib/good-days.ts, which the reminder cron reads too, so the app and the pushes agree.
//
// A pact's weeks start on its start day (start on a Wednesday and weeks run Wednesday to Tuesday), so we always
// name the day a week ends. The target is a pace: missing it takes nothing away, and days past it still count.
// Break pacts get no note about their pace: we never chase someone about a habit they're giving up.

import { addDays, diffDays, formatDay, weekdayOf, type Day } from "./dates";
import { dayKind, type GoodDays } from "./good-days";

const weekday = (d: Day) => formatDay(d, { weekday: "long" });

/** the last day of the week that `today` falls in, from the pact's dates alone */
export function weekEndOn(pact: { start_date: Day; duration_days: number }, today: Day): Day {
  const offset = Math.max(0, diffDays(pact.start_date, today));
  const end = addDays(pact.start_date, Math.floor(offset / 7) * 7 + 6);
  const last = addDays(pact.start_date, pact.duration_days - 1);
  return end > last ? last : end;
}

/** "Tuesday", or "today" / "tomorrow" when it's that close */
export function dayName(d: Day, today: Day) {
  if (d === today) return "today";
  if (d === addDays(today, 1)) return "tomorrow";
  return weekday(d);
}

/** "ends Tuesday", or "last day" on the week's last day: for "Week 2 of 4, ends Tuesday" */
export function weekEndsText(end: Day, today: Day) {
  return end === today ? "last day" : `ends ${weekday(end)}`;
}

/** "Nov 18 to 24", or "Nov 25 to Dec 1" across two months */
export function weekRange(start: Day, end: Day) {
  const md = { month: "short", day: "numeric" } as const;
  return `${formatDay(start, md)} to ${start.slice(0, 7) === end.slice(0, 7) ? Number(end.slice(8)) : formatDay(end, md)}`;
}

/** the days still needed when every one counts: "today and tomorrow", "tomorrow", "every day until Tuesday" */
export function daysNeeded(o: { room: number; doneToday: boolean; end: Day }, today: Day) {
  const first = o.doneToday ? addDays(today, 1) : today;
  if (o.room === 1) return dayName(first, today);
  if (o.room === 2) return `${dayName(first, today)} and ${dayName(addDays(first, 1), today)}`;
  return `every day until ${weekday(o.end)}`;
}

/**
 * One sentence on where someone stands this week, ending with a full stop. Null once they've met the target, when
 * there's no week in progress, and on break pacts. `name` is someone else's first name; leave it out for "you".
 */
export function weekNote(g: GoodDays, userId: string, name?: string): string | null {
  const w = g.people[userId]?.week;
  if (!g.week || !w || g.kind === "break") return null;
  const { end, daysLeft } = g.week;
  const needs = name ? `${name} needs` : "You need";
  switch (w.pace) {
    case "met":
      return null;
    case "ok":
      return daysLeft === 1 ? `${w.togo} more today.` : `${w.togo} more by ${weekday(end)}.`;
    case "tight":
      if (daysLeft === 1) return `Last day of the week. ${needs} ${w.togo} more.`;
      return `${needs} ${daysNeeded({ room: w.room, doneToday: dayKind(g, userId, g.today) !== "today", end }, g.today)}.`;
    case "out":
      return `${w.count} of ${w.target} this week.`;
  }
}

// ── choosing when a pact starts ──

/** "Wednesday to Tuesday": the weekdays a pact's weeks run, for one that starts on `start` */
export function weeksRun(start: Day) {
  return `${weekday(start)} to ${weekday(addDays(start, 6))}`;
}

/**
 * When a new pact can start, as days from today: today, tomorrow, and for weekly pacts the next Monday too, so
 * anyone who wants Monday-to-Sunday weeks can have them (unless today or tomorrow already is a Monday).
 */
export function startOffsets(today: Day, weekly: boolean): number[] {
  const toMonday = (8 - weekdayOf(today)) % 7;
  return weekly && toMonday > 1 ? [0, 1, toMonday] : [0, 1];
}

// ── the week, day by day (for the strip on the home card and the dots in the roster) ──

/** in: checked in; past: a day gone by without one; open: today, not yet; future: still to come */
export type DayMark = "in" | "past" | "open" | "future";

export interface WeekDays {
  start: Day;
  end: Day;
  /** first letter of each weekday, starting on the pact's own weekday: W T F S S M T */
  days: { day: Day; letter: string; mark: DayMark; today: boolean }[];
  count: number;
  need: number;
}

/** One person's current week, day by day, on a weekly build pact; null otherwise. */
export function weekDays(g: GoodDays, userId: string): WeekDays | null {
  const me = g.people[userId];
  if (!g.week || !me || g.kind === "break") return null;
  const { start, end } = g.week;
  const from = diffDays(g.startDate, start);
  const days = me.days.slice(from, diffDays(g.startDate, end) + 1).map((kind, i) => {
    const day = addDays(start, i);
    const mark: DayMark = kind === "good" ? "in" : day < g.today ? "past" : day === g.today ? "open" : "future";
    return { day, letter: formatDay(day, { weekday: "narrow" }), mark, today: day === g.today };
  });
  return { start, end, days, count: days.filter((x) => x.mark === "in").length, need: Math.min(g.perWeek, days.length) };
}
