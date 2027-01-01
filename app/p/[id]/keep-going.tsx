"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Sheet } from "@/components/sheet";
import { toast } from "@/components/toast";
import { keepGoing } from "@/lib/client-actions";
import type { PactBundle } from "@/lib/data";
import { diffDays, formatDay, type Day } from "@/lib/dates";
import type { PactRules } from "@/lib/edit";
import { goodDaysText } from "@/lib/good-days";
import { carriedRules, lengthChoices, moreText, nextStart, offerFor, room } from "@/lib/keep-going";
import { formatAvg, progressStats } from "@/lib/measure";
import { firstName, listNames } from "@/lib/view";
import { dayName, weeksRun } from "@/lib/week";
import { NextRules } from "./edit-pact";

/**
 * Keep going: offered from three days before the last day, and for as long as nobody has. One tap adds the days for
 * everyone still in it (app/actions.ts, keepGoing()). Plus what the screen shows of the days before these.
 */

/** The next level of the idea a pact came from. */
export type LevelUp = { name: string; text: string; weekly: boolean };

const date = (d: Day) => formatDay(d, { day: "numeric", month: "long" });

/** `b` is the shared pact: the rules that carry on are everyone's, not the viewer's own number. */
export function KeepGoing({ b, me, up }: { b: PactBundle; me: string; up: LevelUp | null }) {
  const [open, setOpen] = useState(false);
  const { pact, next } = b;
  const ended = b.goodDays.phase === "ended";
  const total = b.goodDays.people[me]?.total ?? 0;

  if (next && !next.mine) {
    return !ended ? null : (
      <section className="rounded-[24px] bg-paper p-5">
        <p className="text-[19px] leading-tight font-extrabold">This one went on without you</p>
        <p className="mt-1.5 text-[15px] leading-snug text-ink-2">{total ? `Your ${goodDaysText(total)} ${total === 1 ? "stays" : "stay"} yours.` : "You can start a new one whenever you like."}</p>
      </section>
    );
  }
  if (next) {
    const more = moreText({ cadence: pact.cadence, duration_days: next.duration_days });
    return (
      <Link href={`/p/${next.id}`} className="flex items-center gap-3 rounded-[24px] bg-paper p-5 active:scale-[0.99]">
        <span className="min-w-0 flex-1">
          <span className="block text-[19px] leading-tight font-extrabold">{ended ? "It keeps going" : `${more} added`}</span>
          <span className="mt-1 block text-[15px] leading-snug text-ink-2">
            {next.start_date > b.today ? `From ${dayName(next.start_date, b.today)}. Your good days carry on.` : `${next.start_date === b.today ? "Started today" : `Since ${date(next.start_date)}`}. Your good days carried on.`}
          </span>
        </span>
        <svg viewBox="0 0 24 24" width="20" height="20" className="shrink-0 text-ink-3" aria-hidden>
          <path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </Link>
    );
  }

  const offer = offerFor(b, me);
  if (!offer) return null;
  if (offer === "over") {
    // right after the finish it's a next step; weeks later it's a way back
    const back = diffDays(b.goodDays.endDate, b.today) > 7;
    return (
      <section className="rounded-[24px] bg-[var(--pact)] p-5 text-[var(--pact-ink)]">
        <h2 className="display text-[32px] font-extrabold">{back ? "Pick it up again?" : total ? `Keep going from ${total}?` : "Keep going?"}</h2>
        {back && total > 0 && <p className="mt-2 text-[16px] font-medium opacity-85">You carry on from {total}.</p>}
        <Offer b={b} me={me} up={up} cta={back ? "Pick it up again" : "Keep going"} on="pact" />
        <Link href="/" className="mt-1 flex h-11 items-center justify-center text-[15px] font-bold opacity-90">
          I&apos;m done for now
        </Link>
      </section>
    );
  }
  const left = diffDays(b.today, b.goodDays.endDate);
  return (
    <section className="rounded-[24px] bg-paper p-5">
      <p className="text-[19px] leading-tight font-extrabold">{left ? `${left} ${left === 1 ? "day" : "days"} left after today` : "Today is the last day"}</p>
      <p className="mt-1.5 text-[15px] leading-snug text-ink-2">Add more days now and there&apos;s no gap.</p>
      <button onClick={() => setOpen(true)} className="mt-4 h-12 rounded-full bg-ink px-5 text-[16px] font-extrabold text-white">
        Add more days
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={total ? `Keep going from ${total}?` : "Keep going?"}>
        <Offer b={b} me={me} up={up} cta="Keep going" on="paper" onDone={() => setOpen(false)} />
      </Sheet>
    </section>
  );
}

/** How much longer, and the ways to do it. `on` is what it sits on. */
function Offer({ b, me, up, cta, on, onDone }: { b: PactBundle; me: string; up: LevelUp | null; cta: string; on: "pact" | "paper"; onDone?: () => void }) {
  const { pact } = b;
  const router = useRouter();
  const [days, setDays] = useState(pact.duration_days);
  const [busy, setBusy] = useState(false);
  const [changing, setChanging] = useState(false);
  const total = b.goodDays.people[me]?.total ?? 0;
  const start = nextStart(pact, b.today);
  const others = b.members.filter((m) => m.user_id !== me).map((m) => firstName(m.name));
  const dark = on === "pact";
  // the days that start today or later begin a new week, which may not be on this pact's weekday
  const weeks = weeksRun(start);

  async function go(how: { days?: number; levelUp?: boolean; rules?: PactRules }) {
    if (busy) return;
    setBusy(true);
    const r = how.rules;
    const res = await keepGoing({
      pactId: pact.id,
      days: how.days,
      levelUp: how.levelUp,
      rules: r && {
        cadence: r.cadence,
        timesPerWeek: r.times_per_week,
        durationDays: r.duration_days,
        measure: r.measure,
        direction: r.direction,
        unit: r.unit,
        target: r.target,
        restDays: r.rest_days,
        limitStep: r.limit_step,
        askNextMorning: r.ask_next_morning,
      },
    });
    setBusy(false);
    if (!res.ok) return toast(res.error, "error");
    setChanging(false);
    onDone?.();
    toast(res.data!.created ? "More days added" : "Someone already added more days");
    // these days aren't over yet: stay with them
    if (start > b.today) router.refresh();
    else router.push(`/p/${res.data!.id}`);
  }

  return (
    <div className="pb-1">
      <p className={dark ? "mt-2 text-[16px] font-medium opacity-85" : "-mt-2 text-[15px] leading-snug text-ink-2"}>
        {start > b.today ? `Starts ${dayName(start, b.today)}.` : "Starts today."}
        {others.length > 0 && ` ${listNames(others)} ${others.length === 1 ? "comes along and gets" : "come along and get"} a heads-up.`}
        {pact.cadence === "weekly" && weeks !== weeksRun(pact.start_date) && ` Weeks will run ${weeks}.`}
      </p>
      <div role="radiogroup" aria-label="How much longer" className="mt-4 space-y-2">
        {lengthChoices(pact).map((n) => {
          const picked = n === days;
          return (
            <button
              key={n}
              role="radio"
              aria-checked={picked}
              onClick={() => setDays(n)}
              className={`flex min-h-13 w-full items-center justify-between gap-3 rounded-2xl px-4 text-left text-[17px] font-extrabold ${picked ? "bg-ink text-white" : dark ? "bg-white/20" : "bg-mist"}`}
            >
              <span>{moreText({ cadence: pact.cadence, duration_days: n })}</span>
              {picked && <span className="tnum text-[15px] font-bold opacity-85">up to {total + room(carriedRules(pact, n, start))}</span>}
            </button>
          );
        })}
      </div>
      <button
        onClick={() => go({ days })}
        disabled={busy}
        className={`mt-4 flex h-14 w-full items-center justify-center rounded-2xl text-[17px] font-extrabold transition-transform active:scale-[0.98] disabled:opacity-70 ${dark ? "bg-white text-ink" : "bg-[var(--pact)] text-[var(--pact-ink)]"}`}
      >
        {busy ? "Adding…" : cta}
      </button>
      {up && (
        <button
          onClick={() => go({ levelUp: true })}
          disabled={busy}
          className={`mt-2 w-full rounded-2xl px-4 py-3 text-center transition-transform active:scale-[0.98] disabled:opacity-70 ${dark ? "bg-white/20" : "bg-mist"}`}
        >
          <span className="block text-[17px] font-extrabold">One level up: {up.name.toLowerCase()}</span>
          <span className="mt-0.5 block text-[14px] font-medium opacity-85">
            {up.text}.{up.weekly && (pact.cadence !== "weekly" || weeks !== weeksRun(pact.start_date)) ? ` Weeks will run ${weeks}.` : ""}
          </span>
        </button>
      )}
      <button onClick={() => setChanging(true)} disabled={busy} className={`mt-2 h-12 w-full rounded-2xl text-[16px] font-bold ${dark ? "" : "text-ink-2"}`}>
        Change the rules first
      </button>
      <NextRules b={b} me={me} open={changing} start={start} days={days} busy={busy} onClose={() => setChanging(false)} onSave={(rules) => go({ rules })} />
    </div>
  );
}

// ───────────────────────── the days before ─────────────────────────

/** "24 before, 9 now", under the big number */
export function SplitBar({ before, now }: { before: number; now: number }) {
  return (
    <div className="mt-4 flex gap-1 text-[14px] leading-none font-extrabold">
      <span className="flex h-9 min-w-fit items-center justify-center rounded-[10px] bg-current/20 px-3" style={{ flexGrow: before, flexBasis: 0 }}>
        <span className="text-[var(--pact-ink)]">{before} before</span>
      </span>
      <span className="flex h-9 min-w-fit items-center justify-center rounded-[10px] bg-white px-3 text-ink" style={{ flexGrow: Math.max(now, 1), flexBasis: 0 }}>
        {now} now
      </span>
    </div>
  );
}

/** "Since 31 December", or "19 days off, back since 19 January" */
export function sinceText(b: Pick<PactBundle, "before" | "pact">) {
  const { gap } = b.before;
  return gap ? `${gap} ${gap === 1 ? "day" : "days"} off, back since ${date(b.pact.start_date)}` : `Since ${date(b.pact.start_date)}`;
}

/** The day after one stretch ends, in the next: its last day can still be logged, where it belongs. */
export function LastDayCard({ b }: { b: PactBundle }) {
  const open = b.before.yesterday;
  if (!open) return null;
  const day = formatDay(open.day, { weekday: "long" });
  const isBreak = b.pact.kind === "break";
  return (
    <section className="rounded-[24px] bg-[var(--pact-soft)] p-5 text-ink">
      <p className="text-[20px] leading-tight font-extrabold">{isBreak ? `How did ${day} go?` : `Did you do it on ${day}?`}</p>
      <p className="mt-1.5 text-[15px] leading-snug text-ink-2">It was the last of the days before these. You can still {isBreak ? "answer" : "log it"} today.</p>
      <Link href={`/p/${open.id}`} className="mt-4 inline-flex h-12 items-center rounded-full bg-ink px-5 text-[16px] font-extrabold text-white">
        {isBreak ? `Answer for ${day}` : `Go to ${day}`}
      </Link>
    </section>
  );
}

/** Every stretch so far, once there's more than one: when it was, and your good days in it. */
export function AllDays({ b, me }: { b: PactBundle; me: string }) {
  const { pact, before, goodDays: g } = b;
  const mine = g.people[me];
  if (!before.stretches.length || !mine) return null;
  const first = before.stretches[0];
  const values = [...before.values, ...b.checkins.filter((c) => c.user_id === me && c.value !== null).map((c) => ({ day: c.day, value: c.value as number }))];
  const stats = before.values.length ? progressStats(values, pact.direction, first.start) : null;
  const rows = [...before.stretches, { id: pact.id, start: g.startDate, end: g.endDate, good: mine.good, possible: g.possible.total, open: false }];
  const short = (d: Day) => formatDay(d, { day: "numeric", month: "short" });
  return (
    <section className="rounded-[24px] bg-paper p-5">
      <h2 className="text-[17px] font-extrabold">All your days</h2>
      <p className="display tnum mt-3 text-[44px] font-extrabold">{mine.total}</p>
      <p className="text-[16px] font-semibold text-ink-2">
        good {mine.total === 1 ? "day" : "days"} since {date(first.start)}.{g.group && g.between > mine.total && ` ${g.between} between you.`}
      </p>
      {stats && stats.change !== null && (
        <p className="mt-3 text-[15px] text-ink-2">
          You went from {formatAvg(pact, stats.firstWeekAvg!)} in your first week to {formatAvg(pact, stats.lastWeekAvg!)} in your last, on average.
        </p>
      )}
      <ul className="mt-4 divide-y divide-line">
        {rows.map((r, i) => {
          const off = i ? diffDays(rows[i - 1].end, r.start) - 1 : 0;
          const row = (
            <>
              <span className="min-w-0 flex-1 text-[15px] font-bold">
                {short(r.start)} to {short(r.end)}
                {off > 0 && <span className="block text-[13px] font-semibold text-ink-3">After {off} {off === 1 ? "day" : "days"} off</span>}
              </span>
              <span className="tnum text-[15px] font-semibold text-ink-2">
                {r.good} in {r.possible}
              </span>
              <svg viewBox="0 0 12 12" width="12" height="12" className={`shrink-0 text-ink-3 ${r.open ? "" : "invisible"}`} aria-hidden>
                <path d="M4 2l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </>
          );
          const cls = "flex min-h-12 items-center gap-3 py-2.5";
          return (
            <li key={r.id}>
              {r.open ? (
                <Link href={`/p/${r.id}`} className={cls}>
                  {row}
                </Link>
              ) : (
                <div className={cls}>{row}</div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
