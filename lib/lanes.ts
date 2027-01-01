import { diffDays, type Day } from "./dates";
import type { DayKind, GoodDays } from "./good-days";
import type { PactCore } from "./streak";

export type PactColorName = "blue" | "sun" | "ember" | "mint" | "violet" | "rose";

/**
 * Runner colors, per pact color: picked to stand out on that pact's track (its deep shade). A person keeps the same
 * color for everyone who looks at the pact: colors go by join order, not by who's looking.
 */
const ON_COLOR: Record<PactColorName, string[]> = {
  blue: ["#FFC23D", "#FF8FB1", "#7CF0C5", "#FFFFFF", "#FFA45C", "#C9F27A"],
  violet: ["#FFC23D", "#FF8FB1", "#7CF0C5", "#FFFFFF", "#FFA45C", "#C9F27A"],
  rose: ["#FFC23D", "#FFFFFF", "#7CF0C5", "#10143A", "#C9F27A", "#B9C4FF"],
  ember: ["#FFFFFF", "#10143A", "#7CF0C5", "#FFE08A", "#B9C4FF", "#2B3CF0"],
  mint: ["#FFC23D", "#FFFFFF", "#10143A", "#FF8FB1", "#B9C4FF", "#2B3CF0"],
  sun: ["#10143A", "#F2457F", "#2B3CF0", "#FFFFFF", "#7B4DFF", "#0B8E67"],
};
/** finished pacts sit on a white card on the home screen */
const ON_LIGHT = ["#2B3CF0", "#F2457F", "#12B886", "#FF5B3A", "#7B4DFF", "#E09A00"];
const DARK = new Set(["#10143A", "#2B3CF0", "#7B4DFF", "#0B8E67", "#12B886", "#F2457F", "#FF5B3A", "#E09A00"]);

/** the most lanes a track shows; with more people, you and the first to join get lanes */
export const MAX_LANES = 6;

export function laneColor(pactColor: string, order: number, light = false) {
  const list = light ? ON_LIGHT : ON_COLOR[pactColor as PactColorName] ?? ON_COLOR.blue;
  return list[order % list.length];
}

/** text on top of a lane color */
export function inkOn(color: string) {
  return DARK.has(color.toUpperCase()) ? "#FFFFFF" : "#10143A";
}

/** good = a good day; rest = a day off, painted faintly. Everything else is left unpainted. */
export type LaneMark = "good" | "rest";

export interface LaneSeg {
  /** days from the pact's first day */
  from: number;
  to: number;
  mark: LaneMark;
}

export interface LanePerson {
  user_id: string;
  name: string;
  avatar_url: string | null;
  joined_at: string;
}

export interface Lane {
  userId: string;
  name: string;
  avatar: string | null;
  color: string;
  ink: string;
  segs: LaneSeg[];
  /** where their runner stands, in days from the start: today's start, or its end once they've logged today */
  pos: number;
  /** their good days in this lap, and their whole number */
  good: number;
  total: number;
  /** their good days in the lap before, as shares of that lap (0 to 1); empty for someone new */
  last: { from: number; to: number }[];
}

export interface LanesModel {
  /** pact length in days: the finish line */
  total: number;
  /** today, in days from the start */
  today: number;
  lanes: Lane[];
  /** everyone past the finish */
  finished: boolean;
  /** members without a lane (more people than lanes) */
  hidden: number;
  /** weekly pacts: where each week ends, in days from the start (not the finish line) */
  weekEnds: number[];
  /** weekly pacts: the end of the week in progress, in days from the start, or null */
  weekEnd: number | null;
}

type Inputs = {
  pact: Pick<PactCore, "start_date" | "duration_days" | "cadence"> & { color: string };
  goodDays: Pick<GoodDays, "people" | "phase" | "week">;
  members: LanePerson[];
  me: string;
  today: Day;
  light?: boolean;
  /** everyone's days in the lap before (Before.last) */
  last?: Record<string, DayKind[]> | null;
};

/** the runs of good days, as shares of the whole */
function runs(days: DayKind[]) {
  const out: { from: number; to: number }[] = [];
  days.forEach((d, i) => {
    if (d !== "good") return;
    if (i && days[i - 1] === "good") out[out.length - 1].to = (i + 1) / days.length;
    else out.push({ from: i / days.length, to: (i + 1) / days.length });
  });
  return out;
}

/** Everyone's lane: a stretch per run of good days, and where their runner stands today. Runners move with the days passed. */
export function buildLanes({ pact, goodDays, members, me, today, light = false, last = null }: Inputs): LanesModel {
  const total = pact.duration_days;
  const order = [...members].sort((a, b) => a.joined_at.localeCompare(b.joined_at) || a.user_id.localeCompare(b.user_id));
  const colorOf = new Map(order.map((m, i) => [m.user_id, laneColor(pact.color, i, light)]));
  const meFirst = [...order.filter((m) => m.user_id === me), ...order.filter((m) => m.user_id !== me)];
  const shown = meFirst.slice(0, MAX_LANES);
  const ended = goodDays.phase === "ended";
  const todayAt = Math.max(0, Math.min(total, diffDays(pact.start_date, today)));

  const lanes = shown.map((m) => {
    const person = goodDays.people[m.user_id];
    const days = person?.days ?? [];
    const segs: LaneSeg[] = [];
    days.forEach((day, i) => {
      const mark: LaneMark | null = day === "good" ? "good" : day === "off" ? "rest" : null;
      if (!mark) return;
      const last = segs[segs.length - 1];
      if (last && last.mark === mark && last.to === i) last.to = i + 1;
      else segs.push({ from: i, to: i + 1, mark });
    });
    const loggedToday = days[todayAt] === "good" || days[todayAt] === "bad";
    const color = colorOf.get(m.user_id)!;
    return {
      userId: m.user_id,
      name: m.name,
      avatar: m.avatar_url,
      color,
      ink: inkOn(color),
      segs,
      pos: ended ? total : Math.min(total, todayAt + (loggedToday ? 1 : 0)),
      good: person?.good ?? 0,
      total: person?.total ?? 0,
      last: runs(last?.[m.user_id] ?? []),
    };
  });

  const weekEnds = pact.cadence === "weekly" ? Array.from({ length: Math.ceil(total / 7) - 1 }, (_, i) => (i + 1) * 7) : [];
  const weekEnd = goodDays.week ? diffDays(pact.start_date, goodDays.week.end) + 1 : null;
  return { total, today: todayAt, lanes, finished: ended, hidden: Math.max(0, members.length - shown.length), weekEnds, weekEnd };
}

/** About how wide a letter is in bold, as a share of the font size. On the wide side: names have to fit, not fill. */
function letterWidth(c: string) {
  if (/^[ijlIı.,'’|\-]/.test(c)) return 0.34;
  if (/^[frtJ1 ]/.test(c)) return 0.46;
  if (/^[mwMW@]/.test(c)) return 0.96;
  if (/^[A-Z]/.test(c)) return 0.74;
  // Latin letters with accents are as wide as without; other scripts and emoji can take a full square
  return /^[\u0020-\u024f]/.test(c) ? 0.62 : 1.05;
}

/** A name cut to `width` (in font sizes) with "…", for drawings, where text can't shorten itself. */
export function fitName(name: string, width: number) {
  const letters = Array.from(new Intl.Segmenter().segment(name), (s) => s.segment);
  const wide = (xs: string[]) => xs.reduce((n, c) => n + letterWidth(c), 0);
  if (wide(letters) <= width) return name;
  let n = letters.length;
  while (n > 1 && wide(letters.slice(0, n)) + 0.8 > width) n--;
  return `${letters.slice(0, n).join("")}…`;
}
