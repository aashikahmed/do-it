// A pact that keeps going is a chain of stretches: each one is a pact of its own (own dates, rules and people), linked by
// previous_id. This adds up what came before one. Pure; what makes a day good is still decided in lib/good-days.ts,
// under the rules each stretch had.
//
// The data comes from earlier_stretches(), which also reads stretches the viewer wasn't in: a partner's number and the
// total between everyone include them. Only those totals leave here. Days, dates and links are for stretches they know.

import { addDays, diffDays, type Day } from "./dates";
import { NOT_IDLE, goodDaysState, yesterdayOpen, type DayKind, type GoodDays, type Idle } from "./good-days";
import type { Direction, Measure } from "./measure";
import { pactEndDate, type Cadence, type Kind } from "./streak";

/** One earlier stretch, as earlier_stretches() returns it. Server only. */
export interface EarlierStretch {
  id: string;
  previous_id: string | null;
  start_date: Day;
  duration_days: number;
  cadence: Cadence;
  times_per_week: number;
  kind: Kind;
  target: number | null;
  limit_step: number | null;
  rest_days: number;
  measure: Measure;
  direction: Direction;
  unit: string | null;
  /** the viewer is in it, so they may open it */
  mine: boolean;
  members: { user_id: string; joined_on: Day; left_on: Day | null; joined_day: Day }[];
  checkins: { user_id: string; day: Day; value: number | null }[];
  misses: { user_id: string; day: Day }[];
}

/** The stretch after a pact, once someone has added more days. */
export interface NextStretch {
  id: string;
  previous_id: string;
  start_date: Day;
  duration_days: number;
  /** the viewer is in it */
  mine: boolean;
}

export interface EarlierData {
  before: EarlierStretch[];
  next: NextStretch[];
}

/** An earlier stretch the viewer was in, with their own days. */
export interface Stretch {
  id: string;
  start: Day;
  end: Day;
  good: number;
  /** the days it had for them, days off left out */
  possible: number;
  days: DayKind[];
  /** still theirs to open (someone who left it can't) */
  open: boolean;
}

/** Everything before a pact's own first day. Safe to send to the viewer. */
export interface Before {
  /** which lap this one is: 1 when nothing came before */
  lap: number;
  /** good days brought along, by user id */
  good: Record<string, number>;
  /** everyone's together, people who left included */
  between: number;
  /** who came straight on from the stretch before this one, with no days off in between, and the empty days it ended on */
  idle: Record<string, Idle>;
  /** the ones the viewer was in, oldest first */
  stretches: Stretch[];
  /** everyone's days in the stretch right before this one; null when the viewer may not open it */
  last: Record<string, DayKind[]> | null;
  /** days off between the viewer's last stretch and this one */
  gap: number;
  /** the last day of the stretch right before this one, whoever was in it: this one can't start until it's over */
  lastDay: Day | null;
  /** the day after a stretch ends: its last day, when the viewer should still be asked about it */
  yesterday: { id: string; day: Day } | null;
  /** the viewer's numbers from stretches that counted the same thing */
  values: { day: Day; value: number }[];
}

export const NOTHING_BEFORE: Before = { lap: 1, good: {}, between: 0, idle: {}, stretches: [], last: null, gap: 0, lastDay: null, yesterday: null, values: [] };

/**
 * How a stretch left everyone still in it, for one that starts the day after. Someone who wasn't in it isn't told since
 * when a person has been quiet. Empty days that weren't enough to be quiet mean something else on another schedule.
 */
function idleAfter(s: EarlierStretch, g: GoodDays, next: Pick<Current, "start_date"> & { cadence: Cadence }, me: string | null): Before["idle"] {
  if (addDays(g.endDate, 1) !== next.start_date) return {};
  const keep = (x: Idle) => (!me || s.mine) && (x.quiet || s.cadence === next.cadence);
  return Object.fromEntries(Object.entries(g.people).flatMap(([u, p]) => (p.idle ? [[u, keep(p.idle) ? p.idle : NOT_IDLE]] : [])));
}

type Current = { previous_id: string | null; start_date: Day; cadence: Cadence; measure: Measure; direction: Direction; unit: string | null };

/** The stretches before this one, oldest first. */
export function chainBefore(pact: Pick<Current, "previous_id">, all: EarlierStretch[]): EarlierStretch[] {
  const byId = new Map(all.map((s) => [s.id, s]));
  const chain: EarlierStretch[] = [];
  for (let s = byId.get(pact.previous_id ?? ""); s && !chain.includes(s); s = byId.get(s.previous_id ?? "")) chain.unshift(s);
  return chain;
}

/** `me`: whose screen it's for; null for pushes, which only need the totals. */
export function buildBefore(pact: Current, all: EarlierStretch[], me: string | null, today: Day): Before {
  const chain = chainBefore(pact, all);
  const last = chain.at(-1);
  if (!last) return NOTHING_BEFORE;
  const out: Before = { ...NOTHING_BEFORE, lap: chain.length + 1, good: {}, idle: {}, stretches: [], values: [], lastDay: pactEndDate(last) };
  let g: GoodDays | null = null;
  for (const [i, s] of chain.entries()) {
    g = goodDaysState({ pact: s, members: s.members, checkins: s.checkins, misses: s.misses, today, before: { good: out.good, between: 0, idle: out.idle } });
    out.idle = idleAfter(s, g, chain[i + 1] ?? pact, me);
    for (const [u, p] of Object.entries(g.people)) out.good[u] = (out.good[u] ?? 0) + p.good;
    out.between += g.between;
    const mine = me ? g.people[me] : undefined;
    if (!mine) continue;
    out.stretches.push({ id: s.id, start: s.start_date, end: g.endDate, good: mine.good, possible: g.possible.total, days: mine.days, open: s.mine });
    if (pact.measure !== "none" && s.measure === pact.measure && s.unit === pact.unit && s.direction === pact.direction) {
      for (const c of s.checkins) if (c.user_id === me && c.value !== null) out.values.push({ day: c.day, value: Number(c.value) });
    }
  }
  const theirs = out.stretches.at(-1);
  if (theirs) out.gap = Math.max(0, diffDays(theirs.end, pact.start_date) - 1);
  if (me && last.mine && g) {
    out.last = Object.fromEntries(Object.entries(g.people).map(([u, p]) => [u, p.days]));
    if (g.endDate === addDays(today, -1) && pact.start_date <= today && yesterdayOpen(g, me)) out.yesterday = { id: last.id, day: g.endDate };
  }
  return out;
}

/** What's safe to send with a pact: numbers for the people in it. Anyone else is only in the total. */
export function onlyFor(before: Before, users: string[]): Before {
  const only = <T>(x: Record<string, T>) => Object.fromEntries(users.filter((u) => x[u]).map((u) => [u, x[u]]));
  return { ...before, good: only(before.good), idle: only(before.idle) };
}
