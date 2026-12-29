import type { Member, PactBundle } from "./data";
import { formatDay, diffDays, type Day } from "./dates";
import { dayKind, goodDaysText, yesterdayOpen, type GoodDays } from "./good-days";
import { unitFor } from "./measure";
import { limitOn, planFreezes, type Cadence, type Kind, type LateOutcome } from "./streak";
import { weekEndsText, weekNote } from "./week";

export function listNames(names: string[], max = 2) {
  if (names.length === 0) return "";
  if (names.length === 1) return names[0];
  if (names.length === 2 && max >= 2) return `${names[0]} and ${names[1]}`;
  const rest = names.length - (max - 1);
  return `${names.slice(0, max - 1).join(", ")} and ${rest} other${rest === 1 ? "" : "s"}`;
}

export function firstName(name: string) {
  return name.trim().split(/\s+/)[0] || name;
}

const num = (n: number) => new Intl.NumberFormat("en", { maximumFractionDigits: 2 }).format(n);

export function capitalize(s: string) {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

const WEEKDAYS = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];

/** "except Fridays", "except Saturdays and Sundays" (Monday first) */
export function restDaysText(mask: number) {
  if (!mask) return "";
  const days = [1, 2, 3, 4, 5, 6, 0].filter((d) => mask & (1 << d)).map((d) => WEEKDAYS[d]);
  return `except ${listNames(days, days.length)}`;
}

/** what a break pact gives up, for sentences: "soda" */
export function subjectOf(p: { subject?: string | null; title: string }) {
  return (p.subject || p.title).trim();
}

/** "Soda" → "soda" for use mid-sentence, but "TikTok" stays as typed. */
export function inSentence(s: string) {
  const t = s.trim();
  return /[A-Z]/.test(t.slice(1)) ? t : t.charAt(0).toLowerCase() + t.slice(1);
}

export type BreakMode = "none" | "days" | "amount";

/** What a break pact is called: "No soda" (none at all), "Less coffee" (some days, or a little each day). */
export function breakTitle(subject: string, mode: BreakMode) {
  const s = inSentence(subject);
  return s ? `${mode === "none" ? "No" : "Less"} ${s}`.slice(0, 60) : "";
}

type Nameable = {
  title?: string | null;
  kind?: Kind | null;
  subject?: string | null;
  cadence?: Cadence;
  measure?: string;
};

/** a break pact that allows none at all: daily, no amounts */
const givesUpAll = (p: Nameable) => p.cadence !== "weekly" && (p.measure ?? "none") === "none";

/**
 * What a pact is called, for either kind: its title, or for a break pact without one, "No soda".
 * Empty only when there's nothing to go on, so callers word the sentence around it.
 */
export function pactName(p: Nameable) {
  const title = (p.title ?? "").trim();
  if (title) return title;
  if (p.kind === "break") return breakTitle(p.subject ?? "", givesUpAll(p) ? "none" : "amount");
  return "";
}

/**
 * The message that goes with an invite link. The creator chooses to send it, so it can name the habit
 * (pushes never do). Never leaves empty quotes: with no name, the sentence doesn't need one.
 */
export function inviteText(p: Nameable & { emoji?: string | null }) {
  const emoji = (p.emoji ?? "").trim();
  const lead = emoji ? `${emoji} ` : "";
  const tail = "Every good day counts.";
  const subject = inSentence(p.subject ?? "");
  if (p.kind === "break" && subject) return `${lead}${givesUpAll(p) ? "Give up" : "Cut down on"} ${subject} with me. ${tail}`;
  const name = pactName(p);
  return name ? `${lead}Do "${name}" with me. ${tail}` : `${lead}Join my pact. ${tail}`;
}

type ScheduleBits = {
  cadence: "daily" | "weekly";
  times_per_week: number;
  duration_days: number;
  kind?: Kind;
  subject?: string | null;
  measure?: string;
  target?: number | null;
  unit?: string | null;
  rest_days?: number;
  limit_step?: number | null;
};

/** The days a break pact allows each week ("some days a week"). */
export function allowedDays(p: { times_per_week: number }) {
  return 7 - p.times_per_week;
}

export function cadenceText(p: ScheduleBits) {
  if (p.kind === "break") {
    const weeks = Math.round(p.duration_days / 7);
    const off = p.rest_days ? `, ${restDaysText(p.rest_days)}` : "";
    if (p.cadence === "weekly") {
      const n = allowedDays(p);
      return `Up to ${n} ${n === 1 ? "day" : "days"} a week, for ${weeks} weeks`;
    }
    if (p.measure === "count" && p.target) {
      const less = p.limit_step ? `, ${num(p.limit_step)} less each week` : "";
      return `Up to ${num(p.target)} ${unitFor(p.target, p.unit ?? null)} a day${less}${off}, for ${p.duration_days} days`.replace(/ +/g, " ");
    }
    return `Every day${off}, for ${p.duration_days} days`;
  }
  if (p.cadence === "daily") return `Every day for ${p.duration_days} days`;
  const weeks = Math.round(p.duration_days / 7);
  const freq = p.times_per_week === 1 ? "Once a week" : `${p.times_per_week} times a week`;
  return `${freq} for ${weeks} weeks`;
}

export function startsText(start: string, today: string) {
  const d = diffDays(today, start);
  if (d <= 0) return "Starts today";
  if (d === 1) return "Starts tomorrow";
  return `Starts ${formatDay(start)}`;
}

export function progressText(b: Pick<PactBundle, "goodDays" | "pact" | "today">) {
  const { goodDays: g, pact } = b;
  if (g.phase === "upcoming") return startsText(pact.start_date, b.today);
  const round = pact.round > 1 ? `Round ${pact.round}` : "";
  if (g.phase === "ended") return round ? `${round} finished` : "Finished";
  // weeks run from the pact's own start day, so always say which day this one ends
  const where = g.week ? `week ${g.week.number} of ${g.week.of}, ${weekEndsText(g.week.end, b.today)}` : `day ${g.dayNumber} of ${pact.duration_days}`;
  return round ? `${round}, ${where}` : capitalize(where);
}

/** "25 between you", once a group has any; null for solo pacts, where it would only repeat their own number */
export function betweenText(g: Pick<GoodDays, "people" | "between">) {
  return Object.keys(g.people).length > 1 && g.between > 0 ? `${g.between} between you` : null;
}

/** act: something to do today. wait: someone else still has today to log. done: nothing left today. info: the rest. */
export type Tone = "act" | "wait" | "done" | "info";

/** One line that tells the viewer what's going on in this pact right now. */
export function statusLine(b: PactBundle, me: string): { text: string; tone: Tone } {
  const { goodDays: g, members, pact } = b;
  const others = members.filter((m) => m.user_id !== me);
  if (g.phase === "upcoming") {
    return others.length ? { text: `${startsText(pact.start_date, b.today)} with ${names(others)}`, tone: "info" } : { text: "Invite someone before it starts", tone: "info" };
  }
  if (owesYesterdayAnswer(b, me)) return { text: "How did yesterday go?", tone: "act" };
  if (g.phase === "ended") {
    if (yesterdayAsk(b, me)) return { text: "That was the last day. You can still log it.", tone: "info" };
    const total = `${goodDaysText(g.people[me]?.good ?? 0)} in ${g.possible.total}`;
    const between = betweenText(g);
    return { text: between ? `${total}, and ${between}` : total, tone: "info" };
  }
  if (pact.kind === "break") return breakLine(b, me);

  const line = g.cadence === "weekly" ? weekLine(b, me, others) : todayLine(b, me, others);
  // offered, never counted as something to do: maybe they didn't do it, and that's fine
  return yesterdayAsk(b, me) ? { ...line, text: `${line.text.replace(/\.$/, "")}. You can still log yesterday.` } : line;
}

const names = (people: { name: string }[]) => listNames(people.map((m) => firstName(m.name)));

/** Someone who joined a pact the others already started. Not on the first day: everybody is new then. */
function isNew(g: GoodDays, me: string) {
  return g.dayNumber > 1 && !g.people[me]?.started && Object.values(g.people).some((p) => p.here && p.started);
}

/** Daily build pacts: whose turn it is today. */
function todayLine(b: PactBundle, me: string, others: Member[]): { text: string; tone: Tone } {
  const g = b.goodDays;
  if (dayKind(g, me, b.today) === "today") {
    const did = others.filter((m) => dayKind(g, m.user_id, b.today) === "good");
    if (isNew(g, me)) return { text: "You're in. Check in for your first good day.", tone: "act" };
    if (!others.length) return { text: "Your turn today", tone: "act" };
    return { text: did.length ? `${names(did)} did it. Your turn.` : "Nobody's in yet. Go first.", tone: "act" };
  }
  if (!others.length) return yesterdayAsk(b, me) ? { text: "Done for today", tone: "done" } : { text: "Done. Invite someone to join you.", tone: "done" };
  return othersLine(b, others, (u) => (dayKind(g, u, b.today) === "today" ? "open" : "in"), { mine: "Done for today", all: "Everyone's in today" });
}

/** Weekly build pacts: the pace, as information. A target that's out of reach costs nothing, so it never sounds like it does. */
function weekLine(b: PactBundle, me: string, others: Member[]): { text: string; tone: Tone } {
  const g = b.goodDays;
  if (g.people[me]?.week?.pace !== "met") {
    if (isNew(g, me)) return { text: "You're in. Check in for your first good day.", tone: "act" };
    const open = dayKind(g, me, b.today) === "today" && g.people[me]?.week?.pace !== "out";
    return { text: (weekNote(g, me) ?? "").replace(/\.$/, ""), tone: open ? "act" : "info" };
  }
  if (!others.length) return { text: "Target met this week. More days still count.", tone: "done" };
  const paceOf = (u: string) => g.people[u]?.week?.pace;
  return othersLine(b, others, (u) => (paceOf(u) === "met" ? "in" : paceOf(u) === "out" ? "past" : "open"), { mine: "Target met this week", all: "Everyone met the target this week" });
}

/**
 * The viewer is done: who still has something to log, and who hasn't started or has gone quiet. Said as it is, no more.
 * past: someone whose week can't reach the target any more. Nobody's waiting on them, so they aren't mentioned.
 */
function othersLine(b: PactBundle, others: Member[], of: (userId: string) => "in" | "open" | "past", text: { mine: string; all: string }): { text: string; tone: Tone } {
  const g = b.goodDays;
  const not = others.filter((m) => of(m.user_id) !== "in");
  const notYet = not.filter((m) => !g.people[m.user_id]?.started);
  const quiet = not.filter((m) => g.people[m.user_id]?.quietSince);
  const togo = not.filter((m) => of(m.user_id) === "open" && !notYet.includes(m) && !quiet.includes(m));
  if (togo.length) return { text: `${text.mine}. ${names(togo)} ${togo.length === 1 ? "is" : "are"} still to go.`, tone: "wait" };
  const bits = [
    notYet.length ? `${names(notYet)} ${notYet.length === 1 ? "hasn't" : "haven't"} started yet.` : "",
    quiet.length === 1 ? `${names(quiet)} has been quiet since ${sinceDay(g.people[quiet[0].user_id].quietSince!, b.today)}.` : "",
    quiet.length > 1 ? `${names(quiet)} have been quiet for a while.` : "",
  ].filter(Boolean);
  return { text: bits.length ? `${text.mine}. ${bits.join(" ")}` : not.length ? text.mine : text.all, tone: "done" };
}

/** "Tuesday", or "Nov 3" once a weekday could mean two of them */
function sinceDay(day: Day, today: Day) {
  return diffDays(day, today) < 7 ? formatDay(day, { weekday: "long" }) : formatDay(day, { month: "short", day: "numeric" });
}

/** Where a break pact stands right now. Never a nudge to answer today: the app asks in the morning. */
function breakLine(b: PactBundle, me: string): { text: string; tone: Tone } {
  const { goodDays: g, pact } = b;
  const mine = g.people[me];
  const n = mine?.good ?? 0;
  const today = dayKind(g, me, b.today);
  if (today === "off") return { text: "Day off today", tone: "info" };
  // they gave in: what they have is still theirs
  if (today === "bad") return { text: n === 0 ? "Tomorrow is a new day" : n === 1 ? "Your good day is still yours" : `Your ${goodDaysText(n)} are still yours`, tone: "info" };
  if (mine?.week) {
    const { count, target, pace } = mine.week;
    return pace === "met" ? { text: "Target met this week", tone: "done" } : { text: `${count} of ${target} this week`, tone: "info" };
  }
  if (n === 0) return { text: "A fresh start today", tone: "info" };
  const days = n === 1 ? "day" : "days";
  return { text: pact.measure === "count" ? `${n} ${days} within your limit` : `${n} ${days} without ${inSentence(subjectOf(pact))}`, tone: "done" };
}

/** Break pacts: does this person still need to answer for yesterday? */
export function owesYesterdayAnswer(b: Pick<PactBundle, "goodDays">, userId: string) {
  return b.goodDays.kind === "break" && yesterdayOpen(b.goodDays, userId);
}

/** Build pacts: is yesterday worth offering, in case they did it and forgot to log it? */
export function yesterdayAsk(b: Pick<PactBundle, "goodDays">, userId: string) {
  return b.goodDays.kind !== "break" && yesterdayOpen(b.goodDays, userId);
}

/** A break pact's answer for a day: "yes" (stayed off it / within the limit), "no" (gave in), or none yet. */
export function answerOn(b: PactBundle, userId: string, day: Day): "yes" | "no" | null {
  if (b.misses.some((m) => m.user_id === userId && m.day === day)) return "no";
  const c = b.checkins.find((x) => x.user_id === userId && x.day === day);
  if (!c) return null;
  const limit = limitOn(b.pact, day);
  return limit !== null && c.value !== null && c.value > limit ? "no" : "yes";
}

/** has this person done their part: today on daily pacts, the week's target on weekly ones? */
export function didTheirPart(b: Pick<PactBundle, "goodDays" | "today">, id: string) {
  const g = b.goodDays;
  if (g.phase !== "active") return false;
  return g.cadence === "weekly" ? g.people[id]?.week?.pace === "met" : dayKind(g, id, b.today) === "good";
}

/** Is there something for them to do in this pact today? */
export function needsMe(b: Pick<PactBundle, "goodDays" | "today">, me: string) {
  // break pacts only ever need you for yesterday; today is answered when you like, never chased
  if (b.goodDays.kind === "break") return owesYesterdayAnswer(b, me);
  // once today is logged there's nothing left to do, even in a week with more to go
  return dayKind(b.goodDays, me, b.today) === "today" && !didTheirPart(b, me);
}

// good days: remove once nobody imports it
/** how to name the link that can still be made up: "Tuesday" (daily) or "last week" (weekly) */
export function makeUpLabel(cadence: Cadence, late: { start: Day }) {
  return cadence === "daily" ? formatDay(late.start, { weekday: "long" }) : "last week";
}

// good days: remove once nobody imports it
/** does this person still have to make up yesterday? */
export function owesMakeUp(b: PactBundle, id: string) {
  return !!b.state.late?.owing.includes(id);
}

// good days: remove once nobody imports it
function nameOf(b: Pick<PactBundle, "allMembers">, id: string) {
  return firstName(b.allMembers.find((m) => m.user_id === id)?.name ?? "Someone");
}

// good days: remove once nobody imports it
/** what happens to someone who still owes yesterday if they don't make it up (a freeze covers it unless told otherwise) */
export function lateOutcome(b: Pick<PactBundle, "state">, id: string): LateOutcome | null {
  const late = b.state.late;
  if (!late?.owing.includes(id)) return null;
  return late.ifMissed[id] ?? "freeze";
}

// good days: remove once nobody imports it
/**
 * First names of everyone else whose missed yesterday would break the chain. Anyone else who owes it is covered
 * either way (their own freeze, or a pause), so nobody waits on them.
 */
export function othersRiskingChain(b: PactBundle, me: string) {
  return (b.state.late?.owing ?? []).filter((u) => u !== me && lateOutcome(b, u) === "break").map((u) => nameOf(b, u));
}

// good days: remove once nobody imports it
/** "3 quiet days" (daily) or "a quiet week" (weekly) */
export function quietSpan(cadence: Cadence) {
  return cadence === "daily" ? "3 quiet days" : "a quiet week";
}

// good days: remove once nobody imports it
/** Has the chain paused this person (3 quiet days, or a miss with no freezes left)? Their next check-in brings them back. */
export function isPaused(b: Pick<PactBundle, "state">, id: string) {
  return !!b.state.paused[id];
}

// good days: remove once nobody imports it
/**
 * In the pact and free to check in now, but not counted by the chain yet: they haven't checked in at all, or they
 * joined mid-pact and count from the next period (joining never reopens a period the group already closed).
 */
export function isStarting(b: Pick<PactBundle, "state" | "members">, id: string) {
  const cur = b.state.current;
  return b.state.phase === "active" && !!cur && b.members.some((m) => m.user_id === id) && !cur.required.includes(id);
}

// good days: remove once nobody imports it
/**
 * When the chain starts counting someone: after their first check-in, or once started, "from tomorrow" (or "from
 * Monday", the next pact week). Counting after the last period means this round ends first. No full stop, callers add one.
 */
export function chainCountsText(b: Pick<PactBundle, "state" | "members" | "today">, id: string, who: "you" | "them") {
  if (b.state.paused[id]) return `The chain counts ${who} again from ${who === "you" ? "your" : "their"} next check-in`;
  const from = b.state.countsFrom[id];
  if (!from) return `The chain starts counting ${who} after ${who === "you" ? "your" : "their"} first check-in`;
  if (from > b.state.endDate) return `This round ends before the chain counts ${who}`;
  const when = diffDays(b.today, from) === 1 ? "tomorrow" : formatDay(from, { weekday: "long" });
  return `The chain counts ${who} from ${when}`;
}

// good days: remove once nobody imports it
/** your own freezes left in this pact */
export function myFreezes(b: Pick<PactBundle, "state">, me: string) {
  return b.state.freezesLeftBy[me] ?? 0;
}

// good days: remove once nobody imports it
/**
 * What tapping "use a freeze" for `periods` would do, from `me`'s side: whether it can, the button, and one line on
 * whose freezes it uses. Each person's miss uses their own; when they're out, `me` gives one of theirs.
 */
export function freezeOffer(b: Pick<PactBundle, "state" | "members">, me: string, periods: Day[]) {
  const plan = planFreezes(b.state, periods, me);
  const name = (u: string) => firstName(b.members.find((m) => m.user_id === u)?.name ?? "Someone");
  const n = plan.payments.length;
  const mine = myFreezes(b, me);
  const notes: string[] = [];
  const own = plan.payments.filter((p) => p.paidBy === me && p.covers === me).length;
  if (own) notes.push(`Uses ${own === 1 ? "1" : own} of your ${mine}.`);
  const theirs = [...new Set(plan.payments.filter((p) => p.paidBy === p.covers && p.covers !== me).map((p) => p.covers))];
  if (theirs.length) notes.push(theirs.length === 1 ? `Uses one of ${name(theirs[0])}'s own freezes.` : `Uses ${listNames(theirs.map(name))}'s own freezes.`);
  if (plan.gifts.length) {
    const g = listNames(plan.gifts.map(name));
    notes.push(`${g} ${plan.gifts.length === 1 ? "is" : "are"} out, so ${plan.gifts.length === 1 ? "it comes" : "they come"} from yours (${mine} left).`);
  }
  if (!plan.ok) {
    if (plan.stuck.includes(me)) {
      const givers = b.members.filter((m) => m.user_id !== me && myFreezes(b, m.user_id) > 0).map((m) => firstName(m.name));
      notes.splice(0, notes.length, `You're out of freezes.${givers.length ? ` ${listNames(givers)} can give you one.` : ""}`);
    } else {
      const s = listNames(plan.stuck.map(name));
      notes.splice(0, notes.length, `${s} ${plan.stuck.length === 1 ? "is" : "are"} out of freezes, and so are you.`);
    }
  }
  const button = plan.gifts.length
    ? `🎁 Give ${listNames(plan.gifts.map(name))} ${n === 1 ? "a freeze" : `${n} freezes`}`
    : `🧊 Use ${n === 1 ? "a freeze" : `${n} freezes`}`;
  return { ok: plan.ok, n, button, note: notes.join(" "), gifts: plan.gifts, payments: plan.payments };
}

// good days: remove once nobody imports it
/**
 * What a miss of yours does now: your own freeze covers it, or (out of freezes) you're paused and the chain carries
 * on without you. Only alone, with no freezes left, does it break. One or two sentences, ends with a full stop.
 */
export function missOutcome(b: Pick<PactBundle, "state" | "members">, me: string) {
  const left = myFreezes(b, me);
  if (left > 0) return `One of your freezes covers it, so the streak keeps going. You'll have ${left - 1} left.`;
  if (b.members.length > 1) return "You're out of freezes, so you're paused and the chain carries on without you. Check in any day to jump back in.";
  return `You're out of freezes, so the chain breaks. Your best stays ${b.state.best}.`;
}
