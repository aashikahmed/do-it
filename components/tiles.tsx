"use client";

import { formatDay } from "@/lib/dates";
import type { BadgesModel } from "@/lib/badges";
import type { TileLook, TilesModel } from "@/lib/tiles";
import { BadgeLine, BadgeShelf } from "./badges";
import { useRun } from "./use-run";

/**
 * Day tiles (break pacts): green for a good day, soft red for a day they had it, and nothing filled in for the rest.
 * Every time the pact opens the days pop in one by one, up to today.
 */

/** the same two colours wherever a break pact's days are shown */
export const GOOD_TILE = { backgroundColor: "#12b886", color: "#06281d" };
export const HAD_TILE = { backgroundColor: "#ee6a63", color: "#3f0d0a" };

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const backOut = (t: number) => 1 + 2.9 * Math.pow(t - 1, 3) + 1.9 * Math.pow(t - 1, 2);

/** the tick or dash, so colour isn't the only signal */
export function TileGlyph({ look, className = "h-[56%] w-[56%]" }: { look: "good" | "had"; className?: string }) {
  return (
    <svg viewBox="0 0 20 20" className={className} aria-hidden>
      <path d={look === "good" ? "M4 10.5l4 4 8-9" : "M5 10h10"} fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const OUTLINE: Record<"ink" | "light", Record<Exclude<TileLook, "good" | "had">, string>> = {
  ink: { empty: "border-[1.5px] border-white/40", today: "link-open border-[2.5px] border-sun", ahead: "border-[1.5px] border-dashed border-white/20" },
  light: { empty: "border-[1.5px] border-ink-3", today: "link-open border-[2.5px] border-[#e09a00]", ahead: "border-[1.5px] border-dashed border-ink-3/50" },
};

/** `pop`: 0 to 1 while a day lands; at 0 it isn't filled in yet */
function DayTile({ look, pop, on }: { look: TileLook; pop: number; on: "ink" | "light" }) {
  if (look !== "good" && look !== "had") return <span className={`block aspect-square rounded-[27%] ${OUTLINE[on][look]}`} aria-hidden />;
  if (pop <= 0) return <span className={`block aspect-square rounded-[27%] ${OUTLINE[on].ahead}`} aria-hidden />;
  return (
    <span
      className="flex aspect-square items-center justify-center rounded-[27%]"
      style={{ ...(look === "good" ? GOOD_TILE : HAD_TILE), transform: pop < 1 ? `scale(${Math.max(0.05, backOut(pop)).toFixed(3)})` : undefined }}
      aria-hidden
    >
      <TileGlyph look={look} />
    </span>
  );
}

/** The pact screen's version: every day of the pact on an ink panel, with the badge shelf below. */
export function TileCalendar({ model, badges, arriving }: { model: TilesModel; badges: BadgesModel; arriving: number | null }) {
  const { tiles } = model;
  const run = useRun([model.filled], { delay: 350, ms: (d) => 650 + 1300 * Math.min(1, d / Math.max(1, tiles.length)) });
  const at = run.values[0] ?? 0;
  // long pacts put two weeks on a row, or the calendar alone would fill the screen
  const wide = tiles.length > 42;
  return (
    <div className="rounded-[24px] bg-ink p-3.5 text-white">
      <ol aria-label="Your days" onClick={run.tap} className={`grid select-none ${wide ? "grid-cols-[repeat(7,minmax(0,1fr))_4px_repeat(7,minmax(0,1fr))] gap-[3px]" : "grid-cols-7 gap-1"}`}>
        {tiles.map((t, i) => (
          <li key={t.day} style={wide ? { gridColumn: (i % 14) + (i % 14 > 6 ? 2 : 1) } : undefined}>
            <DayTile look={t.look} pop={clamp((at - i) / 1.6 + (at >= model.filled ? 1 : 0))} on="ink" />
            <span className="sr-only">{t.label}</span>
          </li>
        ))}
      </ol>
      <BadgeShelf model={badges} arriving={arriving} className="mt-3.5 border-t border-white/15 pt-3" />
    </div>
  );
}

/** The home card's version: this week on a white panel, with only the next badge. Plays once per session. */
export function TileWeek({ model, badges, pactId, pace, ended = false }: { model: TilesModel; badges: BadgesModel; pactId: string; pace?: string; ended?: boolean }) {
  const { from, to } = model.week;
  const week = model.tiles.slice(from, to);
  const upTo = Math.max(0, model.filled - from);
  const run = useRun([upTo], { delay: 150, ms: (d) => 300 + 80 * d, once: `doit-tokens-${pactId}` });
  const at = run.values[0] ?? 0;
  const todayAt = ended ? -1 : week.findIndex((t) => t.look === "today");
  return (
    <div className={`rounded-[18px] p-3 text-ink ${ended ? "bg-mist" : "bg-paper"}`}>
      <ol aria-label={ended ? "The last week" : "This week"} className="grid grid-cols-7 gap-1.5">
        {week.map((t, i) => (
          <li key={t.day}>
            <DayTile look={t.look} pop={clamp((at - i) / 1.6 + (at >= upTo ? 1 : 0))} on="light" />
            {/* weeks start on the pact's own weekday, so letter each day */}
            <span className={`mt-1 block text-center text-[12px] leading-none font-bold ${i === todayAt ? "text-ink" : "text-ink-2"}`} aria-hidden>
              {formatDay(t.day, { weekday: "narrow" })}
            </span>
            <span className="sr-only">{t.label}</span>
          </li>
        ))}
      </ol>
      {pace && <p className="mt-2.5 text-[14px] leading-tight font-bold">{pace}</p>}
      <BadgeLine model={badges} />
    </div>
  );
}
