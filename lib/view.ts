import type { Member, PactBundle } from "./data";
import { formatDay, diffDays, type Day } from "./dates";
import { dayKind, goodDaysText, yesterdayOpen, type GoodDays, type PersonWeek } from "./good-days";
import { unitFor } from "./measure";
import { limitOn, type Cadence, type Kind } from "./streak";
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

/** "4 of 5 this week", or "6 days this week" past the target */
export const weekCount = (w: Pick<PersonWeek, "count" | "target">) => (w.count > w.target ? `${w.count} days this week` : `${w.count} of ${w.target} this week`);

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

export function progressText(b: Pick<PactBundle, "goodDays" | "pact" | "today" | "next">) {
  const { goodDays: g, pact } = b;
  if (g.phase === "upcoming") return startsText(pact.start_date, b.today);
  // it carried on, so it isn't over: this is only where these days stop
  if (g.phase === "ended") return b.next?.mine ? `Up to ${formatDay(g.endDate, { weekday: "long", day: "numeric", month: "short" })}` : "Finished";
  // weeks run from the pact's own start day, so always say which day this one ends
  const where = g.week ? `week ${g.week.number} of ${g.week.of}, ${weekEndsText(g.week.end, b.today)}` : `day ${g.dayNumber} of ${pact.duration_days}`;
  return capitalize(where);
}

/** "25 between you", once a group has any; null when it was only ever you, where it would repeat your own number */
export function betweenText(g: Pick<GoodDays, "group" | "between">) {
  return g.group && g.between > 0 ? `${g.between} between you` : null;
}

/** "24 good days in 30", or "27 more good days in 30" when there were some before */
export function stretchText(g: GoodDays, me: string) {
  const p = g.people[me];
  const good = p?.good ?? 0;
  return `${p && p.total > good ? `${good} more good ${good === 1 ? "day" : "days"}` : goodDaysText(good)} in ${g.possible.total}`;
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
    const total = stretchText(g, me);
    const between = betweenText(g);
    return { text: between ? `${total}, and ${between}` : total, tone: "info" };
  }
  if (pact.kind === "break") return breakLine(b, me);

  const line = g.cadence === "weekly" ? weekLine(b, me, others) : todayLine(b, me, others);
  // offered, never counted as something to do: maybe they didn't do it, and that's fine
  return yesterdayAsk(b, me) ? { ...line, text: `${line.text.replace(/\.$/, "")}. You can still log yesterday.` } : line;
}

const names = (people: { name: string }[]) => listNames(people.map((m) => firstName(m.name)));

/** Someone who joined a pact the others already started. Not on the first day: everybody is new then. Nor with days from before. */
function isNew(g: GoodDays, me: string) {
  return g.dayNumber > 1 && !g.people[me]?.started && !g.people[me]?.total && Object.values(g.people).some((p) => p.here && p.started);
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
export function sinceDay(day: Day, today: Day) {
  return diffDays(day, today) < 7 ? formatDay(day, { weekday: "long" }) : formatDay(day, { month: "short", day: "numeric" });
}

/** Where a break pact stands right now. Never a nudge to answer today: the app asks in the morning. */
function breakLine(b: PactBundle, me: string): { text: string; tone: Tone } {
  const { goodDays: g, pact } = b;
  const mine = g.people[me];
  const n = mine?.total ?? 0;
  const today = dayKind(g, me, b.today);
  if (today === "off") return { text: "Day off today", tone: "info" };
  // they gave in: what they have is still theirs
  if (today === "bad") return { text: n === 0 ? "Tomorrow is a new day" : n === 1 ? "Your good day is still yours" : `Your ${goodDaysText(n)} are still yours`, tone: "info" };
  if (mine?.week) {
    const { count, target, pace } = mine.week;
    return pace === "met" ? { text: "Target met this week", tone: "done" } : { text: `${count} of ${target} this week`, tone: "info" };
  }
  if (n === 0) return { text: "A fresh start today", tone: "info" };
  // "3 days without soda" would read as a run, and after a slip or time off it isn't one. The card has the number itself already.
  if (mine && (mine.days.includes("bad") || mine.total > mine.good)) return today === "good" ? { text: "Done for today", tone: "done" } : { text: `One more makes ${n + 1}`, tone: "info" };
  const days = n === 1 ? "day" : "days";
  return { text: pact.measure === "count" ? `${n} ${days} within your limit` : `${n} ${days} without ${inSentence(subjectOf(pact))}`, tone: "done" };
}

/** Keeping a pact going brings everyone along, in the moment the new stretch is made: they didn't just join. */
export function cameAlong(pact: Pick<PactBundle["pact"], "round" | "created_at">, m: Pick<Member, "joined_at">) {
  return pact.round > 1 && Date.parse(m.joined_at) <= Date.parse(pact.created_at);
}

/** The roster's words for someone with no entry yet. */
export function notStartedText(b: Pick<PactBundle, "pact" | "yesterday">, m: Pick<Member, "joined_at">) {
  const came = cameAlong(b.pact, m);
  const joined = m.joined_at.slice(0, 10);
  // more days can be added ahead of time: nobody is late before they begin
  if ((came && b.pact.start_date > joined ? b.pact.start_date : joined) < b.yesterday) return "Hasn't started yet";
  return came ? "Not yet" : "Just joined";
}

type Yesterday = Pick<PactBundle, "goodDays"> & Partial<Pick<PactBundle, "before">>;

/** On the first day after a stretch, yesterday is that one's last day. Only known for the viewer. */
const yesterdayAsks = (b: Yesterday, me: string) => yesterdayOpen(b.goodDays, me) || !!b.before?.yesterday;

/** Break pacts: does the viewer still need to answer for yesterday? */
export function owesYesterdayAnswer(b: Yesterday, me: string) {
  return b.goodDays.kind === "break" && yesterdayAsks(b, me);
}

/** Build pacts: is yesterday worth offering, in case they did it and forgot to log it? */
export function yesterdayAsk(b: Yesterday, me: string) {
  return b.goodDays.kind !== "break" && yesterdayAsks(b, me);
}

/**
 * Home's cards: one for each pact, however many stretches it has. While more days wait to start, that's the one still
 * on; from their first day it's the new one, which also says that the old last day can still be answered.
 */
export function homeCards(bundles: PactBundle[], me: string): { active: PactBundle[]; ended: PactBundle[] } {
  const byId = new Map(bundles.map((b) => [b.pact.id, b]));
  const nextPhase = (b: PactBundle) => (b.next?.mine ? byId.get(b.next.id)?.goodDays.phase : undefined);
  // one that ended yesterday stays up top while its last day can still be logged, unless the days after it have begun
  const on = (b: PactBundle) => b.goodDays.phase === "active" || (b.goodDays.phase === "ended" && (nextPhase(b) ?? "upcoming") === "upcoming" && yesterdayAsks(b, me));
  const active = bundles.filter((b) => {
    if (b.goodDays.phase !== "upcoming") return on(b);
    const last = byId.get(b.pact.previous_id ?? "");
    return !last || !on(last);
  });
  return { active, ended: bundles.filter((b) => b.goodDays.phase === "ended" && !on(b) && !b.next?.mine) };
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
export function needsMe(b: Pick<PactBundle, "goodDays" | "today"> & Partial<Pick<PactBundle, "before">>, me: string) {
  // break pacts only ever need you for yesterday; today is answered when you like, never chased
  if (b.goodDays.kind === "break") return owesYesterdayAnswer(b, me);
  // once today is logged there's nothing left to do, even in a week with more to go
  return dayKind(b.goodDays, me, b.today) === "today" && !didTheirPart(b, me);
}
