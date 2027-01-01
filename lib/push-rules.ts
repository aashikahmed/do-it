// Who gets which push, and what it says. Pure: the reminder cron and the check-in fan-out decide here, then claim and
// send. When a push goes out on someone's own clock is lib/reminders.ts.
//
// Pushes state facts: what's still open, and what the next good day makes. Break pacts never name the habit, get no
// evening push, and only hear about each other the morning after.

import { addDays, diffDays, formatDay, type Day } from "./dates";
import { canRemind, dayKind, goodDaysState, goodDaysText, yesterdayOpen, type GoodDays, type GoodDaysInput } from "./good-days";
import { isRestDay } from "./streak";
import { moreText } from "./keep-going";
import type { PactRules } from "./edit";
import { betweenText, listNames, stretchText } from "./view";
import { dayName, daysNeeded, weeksRun } from "./week";

type Named = { emoji: string; title: string };
type Text = { title: string; body: string };
export type Message = Text & { to: string[] };

/** everyone whose message reads the same, together */
export function grouped(users: string[], text: (user: string) => Text): Message[] {
  const out = new Map<string, Message>();
  for (const u of users) {
    const t = text(u);
    const key = JSON.stringify([t.title, t.body]);
    const same = out.get(key);
    if (same) same.to.push(u);
    else out.set(key, { ...t, to: [u] });
  }
  return [...out.values()];
}

// ───────────────────────── who ─────────────────────────

/** why someone hears about today. day: a daily pact. tight: every day left this week is needed. silent: the last day of a week with nothing logged. */
export type TodayReason = "day" | "tight" | "silent";

export interface Reminders {
  /** may be reminded at all (see mayRemind) */
  reachable: Set<string>;
  /** the same for yesterday, as it stood before they logged anything today: coming back isn't a reason to ask about it */
  reachableBefore: Set<string>;
  /** yesterday is still open and worth asking about */
  yesterday: Set<string>;
  /** build pacts: today isn't logged, and why that's worth a push */
  today: Map<string, TodayReason>;
}

/**
 * canRemind(), plus: once someone went quiet while someone else carried on, their reminders don't start again when the
 * other one stops too. Only their own next entry changes that.
 */
function mayRemind(g: GoodDays, userId: string) {
  if (!canRemind(g, userId)) return false;
  const since = g.people[userId].quietSince;
  if (!since) return true;
  const at = diffDays(g.startDate, since);
  return !Object.entries(g.people).some(([u, p]) => u !== userId && p.days.some((d, i) => i > at && (d === "good" || d === "bad")));
}

export function remindersFor(x: GoodDaysInput, g: GoodDays): Reminders {
  // Nobody reads as quiet once the pact is over, so the day after the end goes by its last day.
  const now = g.phase === "ended" ? goodDaysState({ ...x, today: g.endDate }) : g;
  // A week without a check-in is what the silent-week push is about, so there it only matters whether they were
  // already quiet when the week began.
  const before = g.week && goodDaysState({ ...x, today: g.week.start });
  const yesterday = addDays(g.today, -1);

  const out: Reminders = { reachable: new Set(), reachableBefore: new Set(), yesterday: new Set(), today: new Map() };
  for (const m of x.members) {
    const u = m.user_id;
    const me = g.people[u];
    if (!me.here) continue;
    const reachable = mayRemind(now, u);
    if (reachable) out.reachable.add(u);
    const earlier = <T extends { user_id: string; day: Day }>(rows: T[]) => rows.filter((e) => e.user_id !== u || e.day !== g.today);
    const loggedToday = [...x.checkins, ...x.misses].some((e) => e.user_id === u && e.day === g.today);
    const askable = loggedToday ? mayRemind(goodDaysState({ ...x, checkins: earlier(x.checkins), misses: earlier(x.misses), today: now.today }), u) : reachable;
    if (askable) out.reachableBefore.add(u);
    // `joined_on` is the day (or week) after someone joined partway through: nothing is asked of them before it
    if (askable && m.joined_on <= yesterday && yesterdayOpen(g, u)) out.yesterday.add(u);
    if (g.kind === "break" || m.joined_on > g.today || dayKind(g, u, g.today) !== "today") continue;
    if (g.cadence === "daily") {
      if (reachable) out.today.set(u, "day");
    } else if (me.week?.pace === "tight") {
      if (reachable) out.today.set(u, "tight");
    } else if (g.week?.daysLeft === 1 && me.week?.count === 0) {
      if (reachable || (me.quietSince && before && mayRemind(before, u))) out.today.set(u, "silent");
    }
  }
  return out;
}

// ───────────────────────── reminders ─────────────────────────

/** The evening push on a build pact. `until`: the deadline on their clock. `done`: first names of who logged today.
 * `lastDayOpen`: on the first day of a stretch, the one before's last day can still be logged. */
export function eveningText(pact: Named, g: GoodDays, userId: string, r: Reminders, until: string, done: string[], lastDayOpen = false): Text {
  const why = r.today.get(userId);
  const w = g.people[userId].week;
  const late = r.yesterday.has(userId) || lastDayOpen ? ` ${weekday(addDays(g.today, -1))} is still open too.` : "";
  if (why === "silent") return { title: `${pact.emoji} Last day of the week`, body: `Nothing logged for ${pact.title} this week. Today still counts, until ${until}.${late}` };
  if (why === "tight" && g.week && w) {
    if (g.week.daysLeft === 1) return { title: `${pact.emoji} Last day of the week`, body: `${pact.title}: one more before ${until} makes ${w.target} this week.${late}` };
    return { title: `${pact.emoji} Still time for ${pact.title}`, body: `${weekNeeds(g, w.room)} Check in before ${until}.${late}` };
  }
  const good = g.people[userId].total;
  const others = done.length ? `${listNames(done)} already did it. ` : "";
  return { title: `${pact.emoji} Still time for ${pact.title}`, body: `${others}${good ? `One more makes ${good + 1}. ` : ""}Check in before ${until}.${late}` };
}

/** The morning heads-up on a weekly build pact: the first day every day left is needed, or a silent week's last day. */
export function headsUpText(pact: Named, g: GoodDays, userId: string, why: TodayReason): Text {
  const w = g.people[userId].week;
  if (why === "silent" || !w) return { title: `${pact.emoji} Last day of the week`, body: `Nothing logged for ${pact.title} this week. Today still counts.` };
  if (g.week?.daysLeft === 1) return { title: `${pact.emoji} Last day of the week`, body: `${pact.title}: one more today makes ${w.target} this week.` };
  const needs = weekNeeds(g, w.room);
  return { title: `${pact.emoji} ${w.togo} to go, ${w.room} days left`, body: `${pact.title}: ${needs[0].toLowerCase()}${needs.slice(1)}` };
}

/** "Your week ends tomorrow, so you need today and tomorrow." Only sent while today isn't logged. */
function weekNeeds(g: GoodDays, room: number) {
  const end = g.week!.end;
  return `Your week ends ${dayName(end, g.today)}, so you need ${daysNeeded({ room, doneToday: false, end }, g.today)}.`;
}

/** The morning push about yesterday, on a build pact: it can still be logged. */
export function yesterdayText(pact: Named, g: GoodDays, until: string): Text {
  return { title: `${pact.emoji} ${weekday(addDays(g.today, -1))} is still open`, body: `${pact.title}: if you did it, you can still log it. You have until ${until}.` };
}

/** "You finished", the morning after the last day. */
export function finishedText(pact: Named, g: GoodDays, userId: string): Text {
  const n = g.cadence === "daily" ? g.people[userId].days.length : Math.ceil(g.people[userId].days.length / 7);
  const span = `${n} ${g.cadence === "daily" ? "days" : "weeks"}`;
  const { good, total } = g.people[userId];
  const between = betweenText(g);
  return {
    title: g.kind === "break" ? `${pact.emoji} ${span}, done` : `${pact.emoji} ${span} of ${pact.title}, done`,
    body: good ? `${stretchText(g, userId)}${total > good ? `, which makes ${total}${between ? `. ${between}` : ""}` : between ? `, ${between}` : ""}. Keep going?` : "It's over for now. Start again whenever you like.",
  };
}

// ───────────────────────── keep going ─────────────────────────

/**
 * Someone added more days: to everyone else, once, when they do. `changed`: the rules that are different, in words.
 * Break pacts never name the habit, and what changed could ("up to 2 cans a day"), so there it only says that they did.
 */
export function keptGoingText(pact: Named & { kind: "build" | "break" } & Pick<PactRules, "cadence" | "duration_days" | "start_date">, name: string, today: Day, changed: string[], weeksMoved: boolean): Text {
  const isBreak = pact.kind === "break";
  const starts = pact.start_date === today ? "starting today" : `from ${diffDays(today, pact.start_date) === 1 ? "tomorrow" : weekday(pact.start_date)}`;
  const rules = !changed.length ? "" : isBreak ? " The rules changed, so have a look." : ` ${changed.map((c) => `${c}.`).join(" ")}`;
  const weeks = weeksMoved ? ` Weeks run ${weeksRun(pact.start_date)}.` : "";
  return {
    title: isBreak ? `${pact.emoji} ${moreText(pact)}` : `${pact.emoji} ${pact.title} keeps going`,
    body: `${name} added ${moreText(pact)}, ${starts}. You're in, and your good days carry on.${rules}${weeks}`,
  };
}

// ───────────────────────── break pacts, in the morning ─────────────────────────

/** "How did yesterday go?" */
export function askText(pact: Named, g: GoodDays, userId: string, until: string): Text {
  const good = g.people[userId].total;
  return { title: `${pact.emoji} How did yesterday go?`, body: `${good ? `A good day makes ${good + 1}. ` : ""}You have until ${until} to answer.` };
}

/**
 * How yesterday went, once everyone has answered: every day on daily pacts, the morning after the week ends on weekly
 * ones. Only in a group, never to whoever had the tough day, and null when there's nothing to say.
 */
export function breakNews(pact: Named, x: GoodDaysInput, g: GoodDays, r: Reminders, name: (user: string) => string): Message | null {
  const yesterday = addDays(g.today, -1);
  const at = diffDays(g.startDate, yesterday);
  if (r.yesterday.size || at < 0 || at >= x.pact.duration_days || isRestDay(x.pact, yesterday)) return null;
  const weekly = g.cadence === "weekly";
  if (weekly && (at + 1) % 7 !== 0 && at !== x.pact.duration_days - 1) return null;

  const from = weekly ? at - (at % 7) : at;
  const target = weekly ? Math.min(g.perWeek, at - from + 1) : 1;
  const people = x.members.filter((m) => r.reachableBefore.has(m.user_id) && m.joined_on <= addDays(g.startDate, from)).map((m) => m.user_id);
  const span = (u: string) => g.people[u].days.slice(from, at + 1);
  const short = people.filter((u) => span(u).filter((d) => d === "good").length < target);
  if (people.length < 2) return null;
  if (!short.length) return { to: people, title: `${pact.emoji} You all made it through`, body: `${goodDaysText(g.between)} between you.` };
  const tough = short.filter((u) => span(u).includes("bad"));
  const to = people.filter((u) => !tough.includes(u));
  if (!tough.length || !to.length) return null;
  return { to, title: `${pact.emoji} ${listNames(tough.map(name))} had a tough ${weekly ? "week" : "day"}`, body: "A quick message from you would help." };
}

// ───────────────────────── after a check-in (build pacts) ─────────────────────────

/**
 * What everyone else hears when `actor` logs `day` (today or yesterday) on a build pact. `did`: " (5 km)", or empty.
 * `until`: when yesterday closes, on their clock.
 */
export function checkinMessages(
  pact: Named,
  x: GoodDaysInput,
  g: GoodDays,
  { actor, name, day, did, until }: { actor: string; name: string; day: Day; did: string; until: (user: string) => string },
): Message[] {
  const r = remindersFor(x, g);
  const others = x.members.map((m) => m.user_id).filter((u) => u !== actor && g.people[u].here);
  const at = diffDays(g.startDate, day);
  const from = g.cadence === "weekly" ? at - (at % 7) : at;
  const to = g.cadence === "weekly" ? Math.min(from + 6, x.pact.duration_days - 1) : at;
  const target = g.cadence === "weekly" ? Math.min(g.perWeek, to - from + 1) : 1;
  /** good days in the day or week this check-in is for */
  const count = (u: string) => g.people[u].days.slice(from, to + 1).filter((d) => d === "good").length;
  // who the day or week is waiting for: people who joined partway through or went quiet don't hold it up
  const counted = others.filter((u) => r.reachable.has(u) && x.members.some((m) => m.user_id === u && m.joined_on <= addDays(g.startDate, from)));
  // exactly the target: a sixth day on a 5 a week pact doesn't announce the week again
  const everyone = count(actor) === target && counted.every((u) => count(u) >= target);
  const between = `${goodDaysText(g.between)} between you on ${pact.title}.`;
  const yourTurn = (to: string[]): Message => ({ to, title: `${pact.emoji} ${name} just did it${did}`, body: `${pact.title}. Your turn.` });

  let out: Message[] = [];
  if (g.today >= addDays(g.startDate, from) && g.today <= addDays(g.startDate, to)) {
    const waiting = others.filter((u) => count(u) < target);
    if (everyone) {
      out = [{ to: counted, title: `${pact.emoji} Everyone's in`, body: `${name} was the last one in. ${between}` }];
      if (day === g.today) out.push(yourTurn(waiting));
    } else if (day === g.today) {
      out = [yourTurn(waiting)];
      // in bigger groups, only ping people who still have a check-in to go
      if (others.length <= 2) out.push({ to: others.filter((u) => !waiting.includes(u)), title: `${pact.emoji} ${name} checked in${did}`, body: between });
    }
  } else if (day === addDays(g.today, -1)) {
    // yesterday, or the week that ended with it
    const title = `${pact.emoji} ${name} logged ${weekday(day)}${did}`;
    const open = others.filter((u) => r.yesterday.has(u));
    out = open.length
      ? grouped(open, (u) => ({ title, body: `${pact.title}. If you did it too, you can still log it, until ${until(u)}.` }))
      : everyone
        ? [{ to: others, title, body: between }]
        : [];
  }
  return out.filter((m) => m.to.length);
}

const weekday = (d: Day) => formatDay(d, { weekday: "long" });
