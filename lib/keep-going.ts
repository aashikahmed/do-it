// Keeping a pact going: when it's offered, how long for, and the rules the next stretch starts with. Pure: the pact
// screen and the server action both read it. keep_going() in SQL decides who may, when it starts, and that it happens once.

import type { PactBundle } from "./data";
import { addDays, diffDays, type Day } from "./dates";
import { DAILY_LENGTHS, WEEKLY_LENGTHS, rulesOf, type PactRules } from "./edit";
import { isRestDay, limitOn, pactEndDate } from "./streak";

/** It's offered from this many days before the last one. keep_going() has the same number. */
export const KEEP_GOING_DAYS = 3;

/** soon: the last days of a stretch. over: it has ended. null: not now, or someone already did it. */
export function offerFor(b: Pick<PactBundle, "pact" | "members" | "today" | "next">, me: string): "soon" | "over" | null {
  if (b.next || !b.members.some((m) => m.user_id === me)) return null;
  const left = diffDays(b.today, pactEndDate(b.pact));
  return left < 0 ? "over" : left <= KEEP_GOING_DAYS ? "soon" : null;
}

/** The day after the last one, or today once that's gone by. */
export function nextStart(pact: Pick<PactRules, "start_date" | "duration_days">, today: Day): Day {
  const after = addDays(pactEndDate(pact), 1);
  return after > today ? after : today;
}

/**
 * The same rules, for a new stretch. A daily limit that comes down each week carries on from where it got to instead
 * of jumping back up, and once it's at zero, it's none at all.
 */
export function carriedRules(pact: PactRules & { kind: PactBundle["pact"]["kind"] }, days: number, start: Day): PactRules {
  const rules = { ...rulesOf(pact), duration_days: days, start_date: start };
  if (pact.kind !== "break" || pact.measure !== "count" || !pact.limit_step) return rules;
  const limit = limitOn(pact, pactEndDate(pact)) ?? 0;
  if (limit > 0) return { ...rules, target: limit, limit_step: Math.min(pact.limit_step, limit) };
  return { ...rules, measure: "none", unit: null, target: null, limit_step: null };
}

/** Three lengths to choose from: the same again in the middle where possible, then shorter and longer. */
export function lengthChoices(pact: Pick<PactRules, "cadence" | "duration_days">): number[] {
  const all = [...new Set([...(pact.cadence === "weekly" ? WEEKLY_LENGTHS : DAILY_LENGTHS), pact.duration_days])].sort((a, b) => a - b);
  const from = Math.max(0, Math.min(all.length - 3, all.indexOf(pact.duration_days) - 1));
  return all.slice(from, from + 3);
}

/** "30 more days", "4 more weeks" */
export function moreText(r: Pick<PactRules, "cadence" | "duration_days">) {
  return r.cadence === "weekly" && r.duration_days % 7 === 0 ? `${r.duration_days / 7} more weeks` : `${r.duration_days} more days`;
}

/** Good days someone could add: every day but days off. */
export function room(r: Pick<PactRules, "cadence" | "duration_days" | "rest_days" | "start_date">) {
  return Array.from({ length: r.duration_days }, (_, i) => addDays(r.start_date, i)).filter((d) => !isRestDay(r, d)).length;
}
