import { describe, expect, it } from "vitest";
import type { PactBundle } from "./data";
import { addDays, type Day } from "./dates";
import { GOOD_DAYS_FROM, sawOldNumber } from "./what-changed";

const ME = "me";
const before = addDays(GOOD_DAYS_FROM, -1);
const pact = (start: Day, joined: Day, user = ME) =>
  ({ pact: { start_date: start }, allMembers: [{ user_id: user, joined_at: `${joined}T09:00:00+00:00` }] }) as unknown as Pick<PactBundle, "pact" | "allMembers">;

describe("who gets the what changed card", () => {
  it("people in a pact that started before the release", () => {
    expect(sawOldNumber([pact(GOOD_DAYS_FROM, GOOD_DAYS_FROM), pact(before, before)], ME)).toBe(true);
  });

  it("not pacts that start on the release day or later", () => {
    expect(sawOldNumber([pact(GOOD_DAYS_FROM, before)], ME)).toBe(false);
    expect(sawOldNumber([], ME)).toBe(false);
  });

  it("not someone new who joins an older pact", () => {
    expect(sawOldNumber([pact(before, GOOD_DAYS_FROM)], ME)).toBe(false);
    expect(sawOldNumber([pact(before, before, "someone-else")], ME)).toBe(false);
  });
});
