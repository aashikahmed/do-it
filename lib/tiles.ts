// The day tiles on break pacts: how each day went, and nothing else (badges have their own shelf). Green or red only:
// a day a weekly pact allows is red too. Pure; what makes a day good is decided in lib/good-days.ts.

import { addDays, diffDays, formatDay, type Day } from "./dates";
import type { DayKind, GoodDays } from "./good-days";

/** empty: nothing logged, or a day off */
export type TileLook = "good" | "had" | "empty" | "today" | "ahead";

export interface Tile {
  day: Day;
  look: TileLook;
  /** for screen readers: "Tuesday 8 December: good day" */
  label: string;
}

const LOOK: Record<DayKind, TileLook> = { good: "good", bad: "had", empty: "empty", off: "empty", out: "empty", today: "today", ahead: "ahead" };
const SAYS: Record<DayKind, string> = { good: "good day", bad: "had some", empty: "no answer", off: "day off", out: "before you joined", today: "today, no answer yet", ahead: "to come" };

export interface TilesModel {
  tiles: Tile[];
  /** how many tiles the opening run fills in: through today once it's answered */
  filled: number;
  /** the pact's week in progress (its last one once it's over), as a range of tiles */
  week: { from: number; to: number };
}

/** One tile a day, from `start` on. Earlier stretches are drawn from these too. */
export function tilesOf(start: Day, days: DayKind[]): Tile[] {
  return days.map((kind, i) => {
    const day = addDays(start, i);
    return { day, look: LOOK[kind], label: `${formatDay(day, { weekday: "long", day: "numeric", month: "long" })}: ${SAYS[kind]}` };
  });
}

export function buildTiles(g: GoodDays, userId: string): TilesModel {
  const days = g.people[userId]?.days ?? [];
  const tiles = tilesOf(g.startDate, days);
  const at = Math.max(0, Math.min(tiles.length, diffDays(g.startDate, g.today)));
  const answered = at < days.length && (days[at] === "good" || days[at] === "bad");
  const from = Math.floor(Math.min(at, Math.max(0, tiles.length - 1)) / 7) * 7;
  return { tiles, filled: at + (answered ? 1 : 0), week: { from, to: Math.min(from + 7, tiles.length) } };
}
