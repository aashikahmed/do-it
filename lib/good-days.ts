// Good days: the one number in the app. Pure: the screens and the reminder cron both read it, so what the app says and
// what a push says always agree. The rules are in docs/good-days.md.
//
// A good day is a calendar day of the pact, worth one. Build: any check-in that day (targets are a promise, not a
// gate). Break: a check-in within that day's limit, unless they said they gave in. Nobody loses one for a bad day, and
// nobody's days depend on anyone else's. Everything here follows from check-ins and misses, so there's nothing to store.

import { addDays, diffDays, type Day } from "./dates";
import { isRestDay, limitOn, pactEndDate, type Cadence, type CheckinCore, type Kind, type MemberCore, type MissCore, type PactCore, type Phase } from "./streak";

/** what someone's entry makes of a day: good, or bad (gave in, or over the day's limit; break pacts only) */
export type Answer = "good" | "bad";

/**
 * One day of the pact for one person. empty: over, with nothing logged. off: a day off. today: nothing logged yet.
 * ahead: still to come. out: not theirs (before they joined, after they left, or outside the pact).
 * An entry always wins, so a check-in on the day someone joined is good even though `joined_on` is the day after.
 */
export type DayKind = Answer | "empty" | "off" | "today" | "ahead" | "out";

/** met: this week's target is reached. tight: every day left is needed. out: it can't be reached any more, which costs nothing. */
export type Pace = "met" | "ok" | "tight" | "out";

/** where someone stands in the week in progress (weekly pacts) */
export interface PersonWeek {
  /** good days so far this week; can pass the target */
  count: number;
  target: number;
  togo: number;
  /** days this week they can still make good. Break pacts include yesterday until they've answered for it. */
  room: number;
  /** never "tight" in the week someone joined partway through */
  pace: Pace;
}

/** Days with nothing logged, up to today or the last day. They run on into a stretch that starts the day after. */
export interface Idle {
  days: number;
  since: Day | null;
  /** enough of them to be quiet, which only their own next entry ends */
  quiet: boolean;
  /** someone else logged something after they stopped */
  outlasted: boolean;
}
export const NOT_IDLE: Idle = { days: 0, since: null, quiet: false, outlasted: false };

export interface PersonDays {
  /** good days in this stretch */
  good: number;
  /** their number: this stretch and every one before it */
  total: number;
  /** every day of the pact, first to last */
  days: DayKind[];
  /** still in the pact */
  here: boolean;
  /** has checked in or answered at least once, or brought good days along; until then "Hasn't started yet" */
  started: boolean;
  /** the first of 3 or more days in a row (7 on weekly pacts) that ended with nothing logged, right up to today; or null */
  quietSince: Day | null;
  /** the empty days up to now, for a stretch that follows straight on; null for someone who left */
  idle: Idle | null;
  /** build pacts: they've said they didn't do it yesterday. Still an empty day, but nobody asks again. */
  passed: boolean;
  /** break pacts: they had already joined yesterday but only count from later (`joined_on`), and haven't answered for it */
  firstDays: boolean;
  week: PersonWeek | null;
}

export interface GoodDays {
  kind: Kind;
  cadence: Cadence;
  /** good days a full week asks for (7 on daily pacts) */
  perWeek: number;
  phase: Phase;
  today: Day;
  startDate: Day;
  endDate: Day;
  /** 1-based day number inside the pact (clamped) */
  dayNumber: number;
  /** everyone who was ever in it, by user id */
  people: Record<string, PersonDays>;
  /** everyone's good days together, earlier stretches and people who left included */
  between: number;
  /** has anyone else ever been in it, earlier stretches included? */
  group: boolean;
  /** good days one person could have: every day but days off */
  possible: { total: number };
  /** weekly pacts: the week in progress. `number` is 1-based, `daysLeft` includes today. */
  week: { number: number; of: number; start: Day; end: Day; daysLeft: number } | null;
}

export interface GoodDaysInput {
  pact: Pick<PactCore, "start_date" | "duration_days" | "cadence" | "times_per_week" | "kind" | "target" | "limit_step" | "rest_days">;
  /**
   * everyone who was ever in it: people who left keep their days. `joined_day` is the calendar day they really joined,
   * in the pact's timezone. Only the screens need it (see `firstDays`).
   */
  members: (MemberCore & { joined_day?: Day })[];
  checkins: CheckinCore[];
  misses: MissCore[];
  /** in the pact's timezone */
  today: Day;
  /** good days from earlier stretches, by person and together (lib/rounds.ts) */
  before?: {
    good: Record<string, number>;
    between: number;
    /** who came straight on from the stretch before, with no days in between, and how it stood with them */
    idle?: Record<string, Idle>;
  };
}

/** Everyone's entries by day: the one place that decides what makes a day good. A miss on a build pact doesn't make a day bad. */
export function answersBy(pact: GoodDaysInput["pact"], checkins: CheckinCore[], misses: MissCore[]): Map<string, Map<Day, Answer>> {
  const out = new Map<string, Map<Day, Answer>>();
  const put = (user: string, day: Day, answer: Answer) => {
    const mine = out.get(user) ?? new Map<Day, Answer>();
    // "I gave in" wins over a yes for the same day
    if (mine.get(day) !== "bad") mine.set(day, answer);
    out.set(user, mine);
  };
  for (const c of checkins) {
    const limit = limitOn(pact, c.day);
    const over = limit !== null && c.value !== null && c.value !== undefined && Number(c.value) > limit;
    put(c.user_id, c.day, over ? "bad" : "good");
  }
  if (pact.kind === "break") for (const m of misses) put(m.user_id, m.day, "bad");
  return out;
}

const QUIET_DAYS: Record<Cadence, number> = { daily: 3, weekly: 7 };

export function goodDaysState({ pact, members, checkins, misses, today, before }: GoodDaysInput): GoodDays {
  const startDate = pact.start_date;
  const endDate = pactEndDate(pact);
  const length = pact.duration_days;
  const phase: Phase = today < startDate ? "upcoming" : today > endDate ? "ended" : "active";
  const kind = pact.kind ?? "build";
  // today, in days from the start: below 0 before the pact, `length` or more after it
  const at = diffDays(startDate, today);
  const all = Array.from({ length }, (_, i) => addDays(startDate, i));
  const off = all.map((d) => isRestDay(pact, d));

  let week: GoodDays["week"] = null;
  if (pact.cadence === "weekly" && phase === "active") {
    const from = Math.floor(at / 7) * 7;
    const to = Math.min(from + 6, length - 1);
    week = { number: from / 7 + 1, of: Math.ceil(length / 7), start: all[from], end: all[to], daysLeft: to - at + 1 };
  }

  const answers = answersBy(pact, checkins, misses);
  const people: GoodDays["people"] = {};
  for (const m of members) {
    const mine = answers.get(m.user_id) ?? new Map<Day, Answer>();
    const here = !m.left_on || m.left_on > today;
    const checkedIn = checkins.filter((c) => c.user_id === m.user_id && c.day >= startDate && c.day <= endDate && c.day <= today).map((c) => c.day);
    // theirs from the day they joined. `joined_on` is the next day (or week) for someone who joined partway through,
    // but they can check in straight away, and then it's from there.
    // "I gave in" is an answer too, but only a check-in makes the days up to `joined_on` count toward going quiet.
    const earliest = (days: Day[], first: Day) => days.reduce((a, b) => (b < a ? b : a), first);
    const quietAfter = earliest(checkedIn, m.joined_on);
    const from = earliest([...mine.keys()].filter((d) => d >= startDate && d <= today), quietAfter);
    const days = all.map((day, i): DayKind => {
      const answer = mine.get(day);
      if (answer && i <= at) return answer;
      if (m.left_on && day >= m.left_on) return "out";
      if (i > at) return "ahead";
      if (day < from && i < at) return "out";
      if (off[i]) return "off";
      return i === at ? "today" : "empty";
    });
    // on a break pact "I gave in" is an answer too: they're taking part
    // Good days from the stretch right before this one mean they're in the middle of it: the first day asks them like any
    // other. After days off in between, they start again with their first entry, as in a new pact.
    const straightOn = before?.good[m.user_id] ? before.idle?.[m.user_id] : undefined;
    const started = checkedIn.length > 0 || days.includes("bad") || !!straightOn;
    const idle = started ? idleRun(all, days, at, QUIET_DAYS[pact.cadence], quietAfter, straightOn) : NOT_IDLE;
    const good = days.filter((d) => d === "good").length;
    people[m.user_id] = {
      good,
      total: good + (before?.good[m.user_id] ?? 0),
      days,
      here,
      started,
      quietSince: phase === "active" && here && idle.quiet ? idle.since : null,
      idle: here ? idle : null,
      passed: kind === "build" && misses.some((x) => x.user_id === m.user_id && x.day === addDays(today, -1)),
      firstDays: kind === "break" && days[at - 1] === "out" && !off[at - 1] && !!m.joined_day && m.joined_day <= all[at - 1] && all[at - 1] < m.joined_on,
      week: week && here ? personWeek(days, at, { from: diffDays(startDate, week.start), to: diffDays(startDate, week.end) }, pact.times_per_week, kind, m.joined_on > week.start) : null,
    };
  }

  for (const [u, { idle }] of Object.entries(people)) {
    if (!idle?.since || idle.outlasted) continue;
    const from = diffDays(startDate, idle.since);
    if (Object.entries(people).some(([v, p]) => v !== u && p.days.some((d, i) => i > from && (d === "good" || d === "bad")))) people[u].idle = { ...idle, outlasted: true };
  }

  return {
    kind,
    cadence: pact.cadence,
    perWeek: pact.cadence === "daily" ? 7 : pact.times_per_week,
    phase,
    today,
    startDate,
    endDate,
    dayNumber: Math.min(Math.max(at + 1, 1), length),
    people,
    between: Object.values(people).reduce((n, p) => n + p.good, before?.between ?? 0),
    group: new Set([...Object.keys(people), ...Object.keys(before?.good ?? {})]).size > 1,
    possible: { total: off.filter((o) => !o).length },
    week,
  };
}

/**
 * Walks back from yesterday (or the last day) over empty days, no further than `first`; days off neither count nor end
 * the run. If it gets all the way to the first day, `earlier` carries on from there. `outlasted` needs everyone, so
 * that's filled in after.
 */
function idleRun(all: Day[], days: DayKind[], at: number, limit: number, first: Day, earlier: Idle = NOT_IDLE): Idle {
  if (days[at] === "good" || days[at] === "bad") return NOT_IDLE;
  let run = 0;
  let since: Day | null = null;
  let i = Math.min(at, all.length) - 1;
  for (; i >= 0 && all[i] >= first; i--) {
    if (days[i] === "off") continue;
    if (days[i] !== "empty") break;
    run++;
    since = all[i];
  }
  if (i < 0) return { days: run + earlier.days, since: earlier.since ?? since, quiet: earlier.quiet || run + earlier.days >= limit, outlasted: earlier.outlasted };
  return { days: run, since, quiet: run >= limit, outlasted: false };
}

function personWeek(days: DayKind[], at: number, { from, to }: { from: number; to: number }, perWeek: number, kind: Kind, joining: boolean): PersonWeek {
  const span = days.slice(from, to + 1);
  const count = span.filter((d) => d === "good").length;
  // a short last week only asks for as many days as it has
  const target = Math.min(perWeek, span.length);
  const togo = Math.max(0, target - count);
  const yesterday = kind === "break" && at > from && days[at - 1] === "empty" ? 1 : 0;
  const room = span.filter((d) => d === "today" || d === "ahead").length + yesterday;
  const pace: Pace = togo === 0 ? "met" : togo > room ? "out" : togo === room && !joining ? "tight" : "ok";
  return { count, target, togo, room, pace };
}

/** what `day` is for someone; "out" for days outside the pact and people who were never in it */
export function dayKind(g: GoodDays, userId: string, day: Day): DayKind {
  return g.people[userId]?.days[diffDays(g.startDate, day)] ?? "out";
}

/** in the pact and has started. While nobody has, everyone: someone has to go first. */
function taking(g: GoodDays, userId: string) {
  const me = g.people[userId];
  return !!me?.here && (me.started || !Object.values(g.people).some((p) => p.here && p.started));
}

/**
 * Is yesterday worth asking this person about? It's empty and can still be logged. On weekly build pacts only when it
 * was the week's last day and it would make the target, since any other day is theirs to skip. Also true the day after
 * the pact ends, for its last day. (Logging yesterday is allowed whenever it's empty, asked about or not.)
 */
export function yesterdayOpen(g: GoodDays, userId: string): boolean {
  const yesterday = addDays(g.today, -1);
  if (!g.people[userId]?.here) return false;
  // the first days on a break pact, before they count: asked on screen, never pushed
  if (g.people[userId].firstDays) return true;
  if (dayKind(g, userId, yesterday) !== "empty") return false;
  // break pacts ask new people too: their first answer is how they start. Pushes also check canRemind().
  if (g.kind === "break") return true;
  if (!taking(g, userId) || g.people[userId].passed) return false;
  if (g.cadence === "daily") return true;
  const at = diffDays(g.startDate, yesterday);
  const days = g.people[userId].days;
  if ((at + 1) % 7 !== 0 && at !== days.length - 1) return false;
  const span = days.slice(at - (at % 7), at + 1);
  return span.filter((d) => d === "good").length === Math.min(g.perWeek, span.length) - 1;
}

/**
 * May the cron push this person a reminder? Not before their first check-in, and not once they've gone quiet while
 * someone else carries on (these people were paused before, and got no reminders either).
 */
export function canRemind(g: GoodDays, userId: string): boolean {
  if (!taking(g, userId)) return false;
  return !g.people[userId].quietSince || !Object.entries(g.people).some(([u, p]) => u !== userId && p.here && p.started && !p.quietSince);
}

/**
 * Does a good day on `day` bring this person back ("Back on it")? Break: the day before was a bad one. Build: the day
 * before was empty, or nothing for 7 days on a weekly pact. Days off are looked past, and it's never their first good
 * day, in this stretch or an earlier one. It only looks for a gap inside this one: time off between two is just time off.
 * The same before and after `day` itself is logged.
 */
export function backOnIt(g: GoodDays, userId: string, day: Day = g.today): boolean {
  const at = diffDays(g.startDate, day);
  const me = g.people[userId];
  const before = me?.days.slice(0, Math.max(0, at)) ?? [];
  if (!before.includes("good") && !(me && me.total > me.good)) return false;
  if (g.kind === "break") return before.findLast((d) => d !== "off") === "bad";
  if (g.cadence === "weekly") return before.length >= 7 && !before.slice(-7).includes("good");
  return before.findLast((d) => d !== "off") === "empty";
}

/** Someone's number once these days are answered this way, for previews. On build pacts `did: false` empties the day. */
export function goodDaysAfter(x: GoodDaysInput, userId: string, answers: { day: Day; did: boolean; value?: number | null }[]): number {
  const kept = <T extends { user_id: string; day: Day }>(rows: T[]) => rows.filter((r) => r.user_id !== userId || !answers.some((a) => a.day === r.day));
  const said = (did: boolean) => answers.filter((a) => a.did === did).map((a) => ({ user_id: userId, day: a.day, value: a.value ?? null }));
  return goodDaysState({ ...x, checkins: [...kept(x.checkins), ...said(true)], misses: [...kept(x.misses), ...said(false)] }).people[userId]?.total ?? 0;
}

/** "1 good day", "15 good days" */
export function goodDaysText(n: number) {
  return `${n} good ${n === 1 ? "day" : "days"}`;
}
