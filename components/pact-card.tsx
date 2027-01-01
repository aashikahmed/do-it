import Link from "next/link";
import type { PactBundle } from "@/lib/data";
import { answerOn, betweenText, didTheirPart, needsMe, progressText, statusLine, weekCount } from "@/lib/view";
import { Avatar } from "./avatar";
import { buildLanes } from "@/lib/lanes";
import { buildBadges } from "@/lib/badges";
import { buildTiles } from "@/lib/tiles";
import { StraightLanes } from "./lanes";
import { TileWeek } from "./tiles";
import { WeekSquares } from "./week-strip";
import { weekDays } from "@/lib/week";

export function PactCard({ b, me }: { b: PactBundle; me: string }) {
  const g = b.goodDays;
  const line = statusLine(b, me);
  const mine = needsMe(b, me);
  const isBreak = b.pact.kind === "break";
  const ended = g.phase === "ended";
  const good = g.people[me]?.total ?? 0;
  const between = g.phase === "upcoming" ? null : betweenText(g);
  const lanes = isBreak ? null : buildLanes({ pact: b.pact, goodDays: g, members: b.members, me, today: b.today, light: ended });
  // weekly build pacts: your week, day by day, so it's clear where it ends
  const week = !isBreak ? weekDays(g, me) : null;

  // "4 of 5 this week", unless the line at the bottom of the card says it already
  const mineWeek = g.people[me]?.week;
  const pace = mineWeek && !line.text.startsWith(weekCount(mineWeek)) ? weekCount(mineWeek) : undefined;

  return (
    <Link
      href={`/p/${b.pact.id}`}
      data-color={b.pact.color}
      className={`block rounded-[28px] p-5 transition-transform active:scale-[0.985] ${
        ended ? "bg-paper text-ink" : "bg-[var(--pact)] text-[var(--pact-ink)]"
      }`}
    >
      <div className="flex items-start gap-3">
        <span
          className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-[26px] ${ended ? "bg-mist" : "bg-white/20"}`}
          aria-hidden
        >
          {b.pact.emoji}
        </span>
        <div className="min-w-0 flex-1 pt-0.5">
          <h3 className="truncate text-[20px] leading-tight font-extrabold tracking-tight">{b.pact.title}</h3>
          <p className="mt-0.5 text-[14px] font-medium opacity-75">{progressText(b)}</p>
          {between && !ended && <p className="text-[14px] font-medium opacity-75">{between}</p>}
        </div>
        {g.phase !== "upcoming" && (
          <div className="shrink-0 text-right">
            <p className="display tnum text-[44px] font-extrabold">{good}</p>
            <p className="-mt-0.5 text-[12px] font-semibold opacity-75">good {good === 1 ? "day" : "days"}</p>
          </div>
        )}
      </div>

      {g.phase !== "upcoming" && (
        <div className="mt-4">
          {isBreak ? (
            <TileWeek model={buildTiles(g, me)} badges={buildBadges(b.pact, g, me, b.before.stretches, !!b.next?.mine)} pactId={b.pact.id} pace={pace} ended={ended} />
          ) : (
            lanes && <StraightLanes model={lanes} pactId={b.pact.id} />
          )}
        </div>
      )}
      {week && (
        <div className="mt-3">
          <WeekSquares week={week} today={b.today} />
        </div>
      )}

      <div className="mt-4 flex items-center gap-3">
        <div className="flex -space-x-2">
          {b.members.slice(0, 5).map((m) => (
            <Avatar
              key={m.user_id}
              id={m.user_id}
              name={m.name}
              src={m.avatar_url}
              size={30}
              ring="#fff"
              done={g.phase === "active" && (isBreak ? answerOn(b, m.user_id, b.today) === "yes" : didTheirPart(b, m.user_id))}
            />
          ))}
        </div>
        <p className="min-w-0 flex-1 text-[15px] leading-snug font-semibold">{line.text}</p>
        {mine && <span className={`shrink-0 rounded-full px-3 py-1.5 text-[13px] font-extrabold text-ink ${ended ? "bg-mist" : "bg-white"}`}>{isBreak ? "Answer" : "Your turn"}</span>}
      </div>
    </Link>
  );
}
