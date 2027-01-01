import { describe, expect, it } from "vitest";
import { addDays } from "./dates";
import { goodDaysState } from "./good-days";
import type { PactCore } from "./streak";
import { buildTiles } from "./tiles";

const ME = "me";
const quit: PactCore = { kind: "break", cadence: "daily", times_per_week: 7, duration_days: 10, start_date: "2026-11-01", freezes_allowed: 0 };
const d = (n: number) => addDays("2026-11-01", n - 1);
const on = (...days: number[]) => days.map((n) => ({ user_id: ME, day: d(n) }));
const tiles = (pact: PactCore, today: number, good: number[], bad: number[] = [], joined = 1) =>
  buildTiles(goodDaysState({ pact, members: [{ user_id: ME, joined_on: d(joined) }], checkins: on(...good), misses: on(...bad), today: d(today) }), ME);
const looks = (t: ReturnType<typeof tiles>) => t.tiles.map((x) => x.look);

describe("day tiles", () => {
  it("are green or red once answered, and empty for no answer and days off", () => {
    // 2026-11-01 is a Sunday, off
    const t = tiles({ ...quit, rest_days: 1 }, 6, [2, 3], [4]);
    expect(looks(t)).toEqual(["empty", "good", "good", "had", "empty", "today", "ahead", "ahead", "ahead", "ahead"]);
    expect(t.tiles[0].label).toMatch(/day off$/);
    expect(t.tiles[1].label).toMatch(/Monday.*: good day$/);
    expect(t.tiles[4].label).toMatch(/no answer$/);
  });

  it("a day a weekly pact allows is red too", () => {
    expect(looks(tiles({ ...quit, cadence: "weekly", times_per_week: 5, duration_days: 28 }, 3, [1], [2])).slice(0, 3)).toEqual(["good", "had", "today"]);
  });

  it("days before someone joined are empty", () => {
    const t = tiles(quit, 5, [], [], 4);
    expect(looks(t).slice(0, 5)).toEqual(["empty", "empty", "empty", "empty", "today"]);
    expect(t.tiles[0].label).toMatch(/before you joined$/);
  });

  it("fill in through today once it's answered, and show the week in progress", () => {
    expect(tiles(quit, 8, [1])).toMatchObject({ filled: 7, week: { from: 7, to: 10 } });
    expect(tiles(quit, 7, [7])).toMatchObject({ filled: 7, week: { from: 0, to: 7 } });
    expect(tiles(quit, 14, [1])).toMatchObject({ filled: 10, week: { from: 7, to: 10 } });
  });
});
