import type { PactBundle } from "./data";
import type { Day } from "./dates";

/** The first full day of good days: they went live late on the 29th, and people who joined earlier that day saw the old number too. */
export const GOOD_DAYS_FROM: Day = "2026-12-30";

/**
 * Did this person ever see the old number? Only they get the "what changed" card: they were in a pact that started
 * before the release, and joined it before then too. Someone who signs up later has nothing to unlearn.
 */
export function sawOldNumber(bundles: Pick<PactBundle, "pact" | "allMembers">[], me: string) {
  return bundles.some((b) => b.pact.start_date < GOOD_DAYS_FROM && b.allMembers.some((m) => m.user_id === me && m.joined_at < GOOD_DAYS_FROM));
}
