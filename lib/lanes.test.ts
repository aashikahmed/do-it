import { describe, expect, it } from "vitest";
import { addDays } from "./dates";
import { goodDaysState } from "./good-days";
import { buildLanes, fitName, inkOn, laneColor, MAX_LANES } from "./lanes";
import type { CheckinCore, PactCore } from "./streak";

const pact: PactCore & { color: string } = { cadence: "daily", times_per_week: 7, duration_days: 10, start_date: "2026-11-01", freezes_allowed: 2, color: "blue" };
const A = "a";
const B = "b";
const people = [
  { user_id: B, name: "Bea", avatar_url: null, joined_at: "2026-10-30T10:00:00Z" },
  { user_id: A, name: "Ann", avatar_url: null, joined_at: "2026-10-30T09:00:00Z" },
];
const ci = (u: string, ...days: string[]): CheckinCore[] => days.map((day) => ({ user_id: u, day }));
const range = (from: string, n: number) => Array.from({ length: n }, (_, i) => addDays(from, i));

function lanes(checkins: CheckinCore[], today: string, me = B, p = pact, members = people) {
  const goodDays = goodDaysState({ pact: p, members: members.map((m) => ({ user_id: m.user_id, joined_on: "2026-10-31" })), checkins, misses: [], today });
  return buildLanes({ pact: p, goodDays, members, me, today });
}

describe("lanes", () => {
  it("puts the viewer in the first lane but keeps colors by join order", () => {
    const m = lanes([], "2026-11-01");
    expect(m.lanes.map((l) => l.userId)).toEqual([B, A]);
    // Ann joined first, so she gets the first color, whoever is looking
    expect(m.lanes[1].color).toBe(laneColor("blue", 0));
    expect(m.lanes[0].color).toBe(laneColor("blue", 1));
    expect(lanes([], "2026-11-01", A).lanes[0].color).toBe(laneColor("blue", 0));
  });

  it("paints each good day, and moves the runner past today once it's logged", () => {
    const days = range("2026-11-01", 3);
    const m = lanes([...ci(A, ...days, "2026-11-04"), ...ci(B, ...days)], "2026-11-04");
    const [bea, ann] = m.lanes;
    expect(bea.segs).toEqual([{ from: 0, to: 3, mark: "good" }]);
    expect(bea.pos).toBe(3);
    expect(ann.segs).toEqual([{ from: 0, to: 4, mark: "good" }]);
    expect(ann.pos).toBe(4);
    expect(ann.good).toBe(4);
    expect(m.finished).toBe(false);
  });

  it("leaves days with nothing logged unpainted, and the runner still moves on", () => {
    const [bea] = lanes(ci(B, "2026-11-01", "2026-11-03"), "2026-11-05").lanes;
    expect(bea.segs).toEqual([
      { from: 0, to: 1, mark: "good" },
      { from: 2, to: 3, mark: "good" },
    ]);
    expect(bea.pos).toBe(4);
    expect(bea.good).toBe(2);
  });

  it("gives people without a good day a lane and a runner too", () => {
    const ann = lanes(ci(B, "2026-11-01"), "2026-11-05").lanes[1];
    expect(ann).toMatchObject({ userId: A, segs: [], pos: 4, good: 0 });
  });

  it("marks days off faintly", () => {
    // Fridays off: 6 November
    const m = lanes(ci(B, "2026-11-05", "2026-11-07"), "2026-11-08", B, { ...pact, kind: "break", rest_days: 1 << 5 });
    expect(m.lanes[0].segs).toEqual([
      { from: 4, to: 5, mark: "good" },
      { from: 5, to: 6, mark: "rest" },
      { from: 6, to: 7, mark: "good" },
    ]);
  });

  it("waits on the start line before the pact starts", () => {
    const m = lanes([], "2026-10-31");
    expect(m.lanes.every((l) => l.pos === 0)).toBe(true);
    expect(m.finished).toBe(false);
  });

  it("puts everyone past the finish once the pact has ended, however many days they have", () => {
    const m = lanes([...ci(A, ...range("2026-11-01", 10)), ...ci(B, "2026-11-02")], "2026-11-20");
    expect(m.finished).toBe(true);
    expect(m.lanes.map((l) => [l.pos, l.good])).toEqual([
      [10, 1],
      [10, 10],
    ]);
  });

  it("caps the lanes and counts the rest", () => {
    const many = Array.from({ length: 8 }, (_, i) => ({ user_id: `u${i}`, name: `U${i}`, avatar_url: null, joined_at: `2026-10-30T0${i}:00:00Z` }));
    const m = lanes([], "2026-11-02", "u5", pact, many);
    expect(m.lanes).toHaveLength(MAX_LANES);
    expect(m.lanes[0].userId).toBe("u5");
    expect(m.hidden).toBe(2);
  });

  it("picks readable text for each lane color", () => {
    expect(inkOn("#10143A")).toBe("#FFFFFF");
    expect(inkOn("#FFC23D")).toBe("#10143A");
    // sun pacts never get a sun-colored runner
    expect(Array.from({ length: 6 }, (_, i) => laneColor("sun", i))).not.toContain("#FFC23D");
  });
});

describe("weekly lanes", () => {
  // 3 a week for 4 weeks from Sunday 1 November: weeks run Sunday to Saturday
  const weekly = { ...pact, cadence: "weekly" as const, times_per_week: 3, duration_days: 28 };

  it("marks where each week ends, and the one in progress", () => {
    const m = lanes([], "2026-11-10", B, weekly);
    expect(m.weekEnds).toEqual([7, 14, 21]);
    expect(m.weekEnd).toBe(14);
    expect(lanes([], "2026-12-10", B, weekly).weekEnd).toBe(null);
  });

  it("paints the days themselves, whether or not the week met its target", () => {
    const [bea] = lanes(ci(B, "2026-11-01", "2026-11-03", "2026-11-08", "2026-11-09", "2026-11-10"), "2026-11-10", B, weekly).lanes;
    expect(bea.segs).toEqual([
      { from: 0, to: 1, mark: "good" },
      { from: 2, to: 3, mark: "good" },
      { from: 7, to: 10, mark: "good" },
    ]);
    expect(bea.good).toBe(5);
    expect(bea.pos).toBe(10);
  });
});

describe("names in the middle of the track", () => {
  it("are cut with … when they don't fit", () => {
    expect(fitName("Maya", 4.5)).toBe("Maya");
    expect(fitName("Bartholomew", 4.5)).toBe("Bartho…");
    expect(fitName("Bartholomew", 9)).toBe("Bartholomew");
    expect(fitName("MMMMMMMM", 4.5)).toBe("MMM…");
  });
  it("never through the middle of a letter", () => {
    expect(fitName("👩‍👩‍👧👩‍👩‍👧👩‍👩‍👧👩‍👩‍👧👩‍👩‍👧", 3)).toBe("👩‍👩‍👧👩‍👩‍👧…");
  });
});
