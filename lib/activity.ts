import type { PactBundle } from "./data";
import { addDays, diffDays, type Day } from "./dates";
import { dayKind, goodDaysAfter, goodDaysText, type GoodDays } from "./good-days";
import { isRestDay, pactEndDate, type CheckinCore, type Kind, type MemberCore, type MissCore, type PactCore } from "./streak";

/**
 * What a pact's Activity shows: every check-in, and every "I gave in" on a break pact, under the day it's about. A day
 * with nothing logged is empty, neither good nor bad, so it has no row.
 */

/** what a change in set_day() recorded: what the day said before and after (did / missed / nothing logged) */
export interface DayChange {
  user_id: string;
  day: Day;
  before: "did" | "missed" | "none";
  before_value: number | null;
  after: "did" | "missed";
  after_value: number | null;
  created_at: string;
}

export interface ActivityCheckin extends CheckinCore {
  id: string;
  created_at: string;
}

export interface ActivityMiss extends MissCore {
  created_at: string;
}

export type ActivityRow =
  | { type: "checkin"; key: string; user: string; day: Day; checkin: ActivityCheckin; change: DayChange | null }
  /** break pacts: "I gave in". Build pacts: a check-in that was changed to "I didn't do it". */
  | { type: "miss"; key: string; user: string; day: Day; change: DayChange | null };

export interface ActivityDay {
  day: Day;
  rows: ActivityRow[];
}

export function activityDays(input: { kind: Kind; checkins: ActivityCheckin[]; misses: ActivityMiss[]; changes: DayChange[]; today: Day }): ActivityDay[] {
  const { kind, checkins, misses, changes, today } = input;
  // the latest change per person per day
  const lastChange = new Map<string, DayChange>();
  for (const c of [...changes].sort((a, b) => a.created_at.localeCompare(b.created_at))) lastChange.set(`${c.user_id}|${c.day}`, c);
  const changeOf = (u: string, d: Day) => lastChange.get(`${u}|${d}`) ?? null;

  const byDay = new Map<Day, { at: string; row: ActivityRow }[]>();
  const add = (at: string, row: ActivityRow) => {
    if (row.day > today) return;
    byDay.set(row.day, [...(byDay.get(row.day) ?? []), { at, row }]);
  };

  const logged = new Set<string>();
  for (const c of checkins) {
    logged.add(`${c.user_id}|${c.day}`);
    add(c.created_at, { type: "checkin", key: `c:${c.id}`, user: c.user_id, day: c.day, checkin: c, change: changeOf(c.user_id, c.day) });
  }
  for (const m of misses) {
    const key = `${m.user_id}|${m.day}`;
    if (logged.has(key)) continue;
    const change = changeOf(m.user_id, m.day);
    // on a build pact it only says something when it replaced a check-in
    if (kind === "build" && !(change?.before === "did" && change.after === "missed")) continue;
    add(m.created_at, { type: "miss", key: `m:${key}`, user: m.user_id, day: m.day, change });
  }

  return [...byDay.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .map(([day, list]) => ({ day, rows: list.sort((a, b) => b.at.localeCompare(a.at)).map((x) => x.row) }));
}

/** a run of your own days with nothing logged: `days` skips days off, `start` and `end` are its first and last */
export interface EmptyRun {
  start: Day;
  end: Day;
  days: Day[];
}

/** days in a row with nothing logged before the catch-up card offers to fill them in */
export const CATCH_UP_DAYS = 3;

/**
 * The catch-up card: your run of empty days that reaches the day before yesterday (yesterday has its own card), when
 * it's long enough. Once you've been back a couple of days, it stops asking. `answered` are days to leave alone: "I
 * didn't do it" on build pacts, and days skipped in an earlier catch-up. Days off don't end a run, and a week that
 * already met its target has nothing to fill in.
 */
export function catchUpRun(pact: PactCore, g: GoodDays, me: MemberCore, answered: Day[]): EmptyRun | null {
  const days: Day[] = [];
  for (let d = addDays(g.today, -2); d >= g.startDate; d = addDays(d, -1)) {
    const kind = dayKind(g, me.user_id, d);
    if (kind === "off") continue;
    if (kind !== "empty" || answered.includes(d) || !canChangeDay(pact, me, d, g.today) || metWeek(g, me.user_id, d)) break;
    days.unshift(d);
  }
  return days.length >= CATCH_UP_DAYS ? { start: days[0], end: days[days.length - 1], days } : null;
}

/** weekly pacts: did this person's week holding `day` meet its target? */
function metWeek(g: GoodDays, userId: string, day: Day) {
  if (g.cadence !== "weekly") return false;
  const all = g.people[userId]?.days ?? [];
  const at = diffDays(g.startDate, day);
  const from = at - (at % 7);
  const span = all.slice(from, from + 7);
  return span.filter((k) => k === "good").length >= Math.min(g.perWeek, span.length);
}

/** a pact can be changed until a week after it ends */
export const CHANGE_GRACE_DAYS = 7;

/** can `me` change `day` with set_day()? Days that are over, inside the pact, not a day off. Mirrors set_day() in SQL. */
export function canChangeDay(
  pact: PactCore,
  member: Pick<MemberCore, "joined_on" | "left_on"> | undefined,
  day: Day,
  today: Day,
): boolean {
  if (!member || member.left_on) return false;
  const end = pactEndDate(pact);
  if (day >= today || day > end) return false;
  if (day < pact.start_date || day < member.joined_on) return false;
  if (today > addDays(end, CHANGE_GRACE_DAYS)) return false;
  return !isRestDay(pact, day);
}

/** one answer about a day: did it (with a number) or not */
export interface DayAnswer {
  day: Day;
  did: boolean;
  value: number | null;
}

/**
 * Will a day answered with set_day() show up as changed? "I didn't do it" on a build pact only has a row when it
 * replaces a check-in (see activityDays()).
 */
export function showsAsChanged(kind: Kind, hadCheckin: boolean, did: boolean | null) {
  return kind === "break" || hadCheckin || did === true;
}

/** What your number becomes once these days are answered this way. Null when there's nothing to say: 0 stays 0. */
export function previewText(b: Pick<PactBundle, "pact" | "allMembers" | "checkins" | "misses" | "today" | "goodDays"> & Partial<Pick<PactBundle, "before">>, me: string, answers: DayAnswer[]): { text: string; up: boolean } | null {
  const before = b.goodDays.people[me]?.total ?? 0;
  const after = goodDaysAfter({ pact: b.pact, members: b.allMembers, checkins: b.checkins, misses: b.misses, today: b.today, before: b.before }, me, answers);
  if (after !== before) return { text: `That makes ${goodDaysText(after)}.`, up: after > before };
  return before ? { text: `Still ${goodDaysText(before)}.`, up: false } : null;
}
