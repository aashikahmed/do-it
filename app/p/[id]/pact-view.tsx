"use client";

import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { askForHelp, callMiss, checkIn, leavePact, nudge, saveCravingPlan, setDay, startNextRound, undoCheckIn } from "@/lib/client-actions";
import { Avatar } from "@/components/avatar";
import { HeartRow } from "@/components/hearts";
import { Burst } from "@/components/burst";
import { BottomDock } from "@/components/bottom-dock";
import { TrackLanes } from "@/components/lanes";
import { BadgeShelf } from "@/components/badges";
import { TileCalendar } from "@/components/tiles";
import { HoldButton } from "@/components/hold-button";
import { Live } from "@/components/live";
import { PushCard } from "@/components/push";
import { Sheet } from "@/components/sheet";
import { ShareInvite } from "@/components/share-invite";
import { toast } from "@/components/toast";
import { canChangeDay } from "@/lib/activity";
import type { Checkin, Me, Member, PactBundle } from "@/lib/data";
import { diffDays, formatDay, type Day } from "@/lib/dates";
import { backOnIt, dayKind, goodDaysText, yesterdayOpen, type PersonWeek } from "@/lib/good-days";
import { betweenText, cadenceText, cameAlong, firstName, listNames, notStartedText, progressText, sinceDay, startsText, subjectOf, weekCount } from "@/lib/view";
import { limitOn } from "@/lib/streak";
import { dayName, daysNeeded, weekDays, weekNote, weekRange, weeksRun } from "@/lib/week";
import { WeekDots, WeekLetters } from "@/components/week-strip";
import { deadlineText, pactDeadline, tzFor } from "@/lib/reminders";
import { useViewerTimeZone } from "@/components/time-zone";
import { FEELS, formatAvg, formatValue, isBetter, progressStats, targetText, type Feel, type Tracking } from "@/lib/measure";
import type { Series } from "@/lib/rounds";
import { buildLanes } from "@/lib/lanes";
import { badgeMoment, badgeNews, buildBadges, hasShelf, topBadge, type BadgesModel } from "@/lib/badges";
import { buildTiles } from "@/lib/tiles";
import { logAvatarTap } from "@/lib/track";
import { ValueInput } from "@/components/measure-input";
import { Activity } from "./activity";
import { CatchUpCard, EarlierPanel, EarlierSheet, hasEarlierDays } from "./earlier";
import { ChangedCard, EditPact } from "./edit-pact";
import { NumberSheet } from "./number-sheet";
import type { NumberLevel } from "@/lib/explore/levels";
import { canSetNumber, hasNumber, numberOf, numbersDiffer, numberText, withOwnNumber } from "@/lib/own-number";
import { EditSheet, EntryFields } from "./entry";
import { ProgressView } from "@/components/progress-view";

/** The next level of the idea a finished pact came from. */
type LevelUp = { name: string; text: string; weekly: boolean };

export function PactView({ b: shared, me, series, levels, up }: { b: PactBundle; me: Me; series: Series | null; levels: NumberLevel[]; up: LevelUp | null }) {
  // everything below words, charts and prefills the viewer's own number; editing the pact works on the shared one
  const b = useMemo(() => withOwnNumber(shared, me.id), [shared, me.id]);
  const { pact, members } = b;
  const { phase } = b.goodDays;
  const [menuOpen, setMenuOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [numberOpen, setNumberOpen] = useState(false);
  // one at a time: a check-in that also earns a badge gets both, the badge after the good day
  const [moments, setMoments] = useState<{ shown: number; waiting: Moment[] }>({ shown: 0, waiting: [] });
  const setBurst = useCallback((x: Moment) => setMoments((q) => ({ ...q, waiting: [...q.waiting, x] })), []);
  const burst = moments.waiting[0];
  useFinishMoment(b, me.id, setBurst);
  const badges = useMemo(() => buildBadges(pact, b.goodDays, me.id), [pact, b.goodDays, me.id]);
  useBadgeMoment(b, me.id, badges, setBurst);
  const arriving = moments.waiting.find((x) => x.badge)?.badge ?? null;
  const momentDone = useCallback(() => setMoments((q) => ({ shown: q.shown + 1, waiting: q.waiting.slice(1) })), []);
  const [tab, setTab] = useState<"today" | "progress">("today");
  const isSolo = members.length === 1;

  return (
    <main data-color={pact.color} className="min-h-dvh pb-6">
      <Live pactIds={[pact.id]} days={[{ tz: pact.timezone, today: b.today }]} />
      <Hero b={b} me={me} badges={badges} arriving={arriving} onMenu={() => setMenuOpen(true)} />

      {phase !== "upcoming" && (
        <div className="sticky top-0 z-20 bg-mist/90 px-4 pt-safe pb-1 backdrop-blur-md [padding-top:max(env(safe-area-inset-top),8px)]">
          <div className="grid grid-cols-2 gap-1 rounded-full bg-paper p-1" role="tablist" aria-label="Pact view">
            {(["today", "progress"] as const).map((k) => (
              <button
                key={k}
                role="tab"
                aria-selected={tab === k}
                onClick={() => setTab(k)}
                className={`h-10 rounded-full text-[15px] font-extrabold transition-colors ${tab === k ? "bg-ink text-white" : "text-ink-2"}`}
              >
                {k === "today" ? (phase === "ended" ? "Summary" : pact.cadence === "daily" ? "Today" : "This week") : "Progress"}
              </button>
            ))}
          </div>
        </div>
      )}

      {tab === "progress" ? (
        <div className="px-4 pt-3">
          <ProgressView b={b} me={me} />
        </div>
      ) : (
      <div className="space-y-3 px-4 pt-3">
        {yesterdayOpen(b.goodDays, me.id) && (pact.kind === "break" ? <AnswerCard b={b} me={me.id} onCelebrate={setBurst} /> : <ForgotCard b={b} me={me.id} onCelebrate={setBurst} />)}
        <CatchUpCard b={b} me={me.id} />
        <ChangedCard b={shared} me={me.id} />
        {phase === "ended" ? (
          <>
            <Recap b={b} me={me} />
            <GoAgain b={b} me={me} series={series} up={up} />
            {series && series.rounds.length > 1 && <AllRounds b={b} series={series} />}
          </>
        ) : (
          <>
            {isSolo && <SoloInvite b={b} />}
            {!isSolo && <PushCard partner={firstName(members.find((m) => m.user_id !== me.id)?.name ?? "")} />}
            <Roster b={shared} me={me} />
          </>
        )}
        <Activity b={b} me={me} />
      </div>
      )}

      {phase === "active" && (pact.kind === "break" ? <BreakBar b={b} me={me} onCelebrate={setBurst} /> : <ActionBar b={b} me={me} onCelebrate={setBurst} />)}
      {phase === "upcoming" && (
        <BottomDock className="bg-gradient-to-t from-mist via-mist to-transparent px-4 pt-10 pb-safe" estimate={110}>
          <div className="rounded-[22px] bg-paper p-4 text-center text-[17px] font-bold">{startsText(pact.start_date, b.today)}. Check-ins open then.</div>
        </BottomDock>
      )}

      <MenuSheet
        b={b}
        me={me}
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        onEdit={() => {
          setMenuOpen(false);
          setEditing(true);
        }}
        onNumber={
          canSetNumber(b, me.id)
            ? () => {
                setMenuOpen(false);
                setNumberOpen(true);
              }
            : undefined
        }
      />
      <NumberSheet b={b} levels={levels} open={numberOpen} onClose={() => setNumberOpen(false)} />
      <EditPact b={shared} me={me.id} open={editing && phase !== "ended"} onClose={() => setEditing(false)} />
      <Burst id={moments.shown} show={!!burst} title={burst?.title ?? ""} subtitle={burst?.subtitle} badge={burst?.badge} onDone={momentDone} />
    </main>
  );
}

// ───────────────────────── hero ─────────────────────────

function Hero({ b, me, badges, arriving, onMenu }: { b: PactBundle; me: Me; badges: BadgesModel; arriving: number | null; onMenu: () => void }) {
  const { pact, goodDays } = b;
  const mine = goodDays.people[me.id];
  const big = mine?.good ?? 0;
  const between = betweenText(goodDays);
  const isBreak = pact.kind === "break";
  const lanes = useMemo(
    () => (isBreak ? null : buildLanes({ pact, goodDays, members: b.members, me: me.id, today: b.today })),
    [isBreak, pact, goodDays, b.members, me.id, b.today],
  );
  const tiles = useMemo(() => (isBreak ? buildTiles(goodDays, me.id) : null), [isBreak, goodDays, me.id]);
  return (
    <section className="bg-[var(--pact)] px-5 pt-safe pb-7 text-[var(--pact-ink)]">
      <div className="flex items-center justify-between pt-1">
        <Link href="/" className="-ml-2 flex h-11 w-11 items-center justify-center rounded-full" aria-label="Back to today">
          <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden>
            <path d="M15 5 8 12l7 7" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </Link>
        <button onClick={onMenu} className="-mr-2 flex h-11 w-11 items-center justify-center rounded-full" aria-label="Pact options">
          <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden>
            <circle cx="5" cy="12" r="2.2" fill="currentColor" />
            <circle cx="12" cy="12" r="2.2" fill="currentColor" />
            <circle cx="19" cy="12" r="2.2" fill="currentColor" />
          </svg>
        </button>
      </div>

      <div className="mt-3 flex items-center gap-3">
        <span className="text-[34px]" aria-hidden>
          {pact.emoji}
        </span>
        <div className="min-w-0">
          <h1 className="text-[24px] leading-tight font-extrabold tracking-tight">{pact.title}</h1>
          <p className="text-[15px] font-medium opacity-80">
            {cadenceText(pact)}
            {!isBreak && targetText(pact) ? `. ${targetText(pact)}` : ""}
          </p>
        </div>
      </div>

      {goodDays.phase === "upcoming" ? (
        <p className="mt-6 text-[28px] leading-tight font-extrabold">{progressText(b)}</p>
      ) : (
      <div className="mt-6 flex items-end justify-between gap-4">
        <div>
          <motion.p
            key={big}
            initial={{ y: 12, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ type: "spring", stiffness: 400, damping: 22 }}
            className="display tnum text-[112px] font-extrabold"
          >
            {big}
          </motion.p>
          <p className="mt-1 text-[17px] font-bold">good {big === 1 ? "day" : "days"}</p>
        </div>
        <dl className="space-y-1 pb-1 text-right text-[14px] font-semibold opacity-90">
          <div>
            <dt className="sr-only">Progress</dt>
            <dd>{progressText(b)}</dd>
          </div>
          {mine?.week && (
            <div>
              <dt className="sr-only">Pace</dt>
              <dd>{weekCount(mine.week)}</dd>
            </div>
          )}
          {between && (
            <div>
              <dt className="sr-only">Everyone together</dt>
              <dd>{between}</dd>
            </div>
          )}
        </dl>
      </div>
      )}

      {goodDays.phase !== "upcoming" && (
        <div className="mt-6">
          {tiles && <TileCalendar model={tiles} badges={badges} arriving={arriving} />}
          {lanes && <TrackLanes model={lanes} />}
          {lanes && hasShelf(badges) && <BadgeShelf model={badges} arriving={arriving} className="mt-4 rounded-[24px] bg-ink p-3.5 text-white" />}
        </div>
      )}
    </section>
  );
}

// ───────────────────────── roster ─────────────────────────

function Roster({ b, me }: { b: PactBundle; me: Me }) {
  const { pact, goodDays: g, members } = b;
  const isBreak = pact.kind === "break";
  const title = g.phase === "upcoming" ? "Who's in" : pact.cadence === "daily" ? "Today" : "This week";
  const letters = weekDays(g, me.id);
  // `b` is the shared pact here, so anyone without a number of their own gets the pact's, not the viewer's
  const numbers = numbersDiffer({ pact, members });

  function row(m: Member) {
    const isMe = m.user_id === me.id;
    const first = firstName(m.name);
    const p = g.people[m.user_id];
    const todays = b.checkins.find((c) => c.user_id === m.user_id && c.day === b.today);
    const today = dayKind(g, m.user_id, b.today);
    const done = !isBreak && p.week ? p.week.pace === "met" : today === "good";
    // on a break pact nobody is nudged about their first days, before they count: only their own screen asks
    const askYesterday = yesterdayOpen(b.goodDays, m.user_id) && !(isBreak && m.joined_on > b.yesterday);
    // break pacts only nudge about yesterday; build pacts nudge anyone who hasn't done their part, new joiners too
    const canNudge = !isMe && g.phase === "active" && (askYesterday || (!isBreak && !done));
    const nudged = b.nudges.some((n) => n.from_user === me.id && n.to_user === m.user_id);
    const about = isBreak ? "yesterday" : p.quietSince ? "back" : !p.started && !cameAlong(pact, m) ? "start" : done ? "yesterday" : "today";

    let status: string;
    let sub: string | null = null;
    if (g.phase === "upcoming") status = isMe ? "Ready" : `Joined ${formatDay(m.joined_at.slice(0, 10), { day: "numeric", month: "short" })}`;
    else if (!p.started) {
      status = notStartedText(b, m);
      sub = canNudge ? "Get them going." : null;
    } else if (p.quietSince) status = `Quiet since ${sinceDay(p.quietSince, b.today)}`;
    else {
      status = isBreak ? breakStatus(b, m.user_id, todays) : p.week ? `${weekCount(p.week)}${todays ? ", done today" : ""}` : todays ? describe(todays, pact) : "Not yet";
      // out of reach, the note is only the count, which the status already says
      const note = p.week?.pace === "out" ? null : weekNote(g, m.user_id, isMe ? undefined : first);
      sub = note ?? (askYesterday ? (isBreak ? "Hasn't answered for yesterday" : "Yesterday can still be logged") : null);
    }
    // their days this week as dots, under the letters at the top of the list
    const days = weekDays(g, m.user_id);
    // beside the text the nudge buttons cut it off, so they go under it, and long names and statuses wrap
    const fit = canNudge ? "break-words" : "truncate";

    return (
      <HeartRow key={m.user_id} b={b} me={me} c={todays} className={`flex gap-3 rounded-[18px] px-3 py-3 ${canNudge ? "items-start" : "items-center"}`}>
        {(hearts) => (
          <>
            <Avatar
              id={m.user_id}
              name={m.name}
              src={m.avatar_url}
              size={44}
              done={g.phase === "active" && done}
              onTap={isMe ? undefined : () => logAvatarTap(pact.id, m.user_id)}
            />
            <div className="min-w-0 flex-1">
              <p className={`${fit} text-[17px] font-bold`}>
                {m.name}
                {isMe && <span className="font-medium text-ink-3"> (you)</span>}
              </p>
              <p className={`${fit} text-[15px] ${done ? "font-semibold text-ink" : "text-ink-2"}`}>{status}</p>
              {numbers && <p className="text-[14px] leading-snug text-ink-2">Aims for {numberText(pact, numberOf(pact, m))}</p>}
              {days && <WeekDots week={days} />}
              {sub && <p className="text-[14px] leading-snug font-semibold text-ink-2">{sub}</p>}
              {todays?.note && <p className="mt-0.5 line-clamp-2 text-[15px] text-ink-2">“{todays.note}”</p>}
              {hearts}
              {canNudge && (
                <div className="mt-2 flex items-center gap-1.5">
                  <WhatsAppNudge b={b} me={me} toUser={m.user_id} name={first} about={about} />
                  <NudgeButton pactId={pact.id} toUser={m.user_id} name={first} nudged={nudged} about={about} />
                </div>
              )}
            </div>
          </>
        )}
      </HeartRow>
    );
  }

  return (
    <section className="rounded-[24px] bg-paper p-2">
      <h2 className="flex items-baseline justify-between gap-2 px-3 pt-3 pb-1 text-[17px] font-extrabold">
        {title}
        {/* weeks start on the pact's own start day, so show which days this one covers */}
        {g.week && <span className="text-[14px] font-semibold text-ink-2">{weekRange(g.week.start, g.week.end)}</span>}
      </h2>
      {/* the weekday letters, lined up over everyone's dots (avatar + gap + row padding) */}
      {letters && (
        <div className="mt-1 -mb-1 pl-[68px]">
          <WeekLetters week={letters} />
        </div>
      )}
      <ul>{members.map(row)}</ul>
    </section>
  );
}

/** "Stayed off it today", "1 cup today", "4 of 5 this week, had some today" */
function breakStatus(b: PactBundle, userId: string, todays: Checkin | undefined) {
  const { pact, goodDays: g } = b;
  const kind = dayKind(g, userId, b.today);
  const week = g.people[userId]?.week;
  if (kind === "off") return "Day off";
  if (week) return `${weekCount(week)}${kind === "good" ? ", off it today" : kind === "bad" ? ", had some today" : ""}`;
  if (kind === "bad") return "Gave in today";
  if (kind !== "good") return "Not yet";
  return pact.measure === "count" && todays && todays.value !== null ? `${formatValue(pact, todays.value)} today` : "Stayed off it today";
}

function describe(c: Checkin, t: Tracking) {
  const bits = ["Done"];
  if (c.value !== null && t.measure !== "none") bits.push(formatValue(t, c.value));
  if (c.feel) bits.push(FEELS[c.feel - 1].label.toLowerCase());
  return bits.join(", ");
}

/** Where a new check-in's number starts: your last logged value, else the minimum. */
function startValue(b: PactBundle, me: string) {
  const last = b.checkins.find((c) => c.user_id === me && c.value !== null);
  return last?.value ?? b.pact.target ?? null;
}

/** what a nudge is about: today, logging (or answering for) yesterday, someone who just joined, or someone who has gone quiet */
type NudgeAbout = "today" | "yesterday" | "start" | "back";

/** a weekly build pact's nudge: when the week ends and what they still need, or null to use the daily wording */
function weekLine({ goodDays: g, today }: PactBundle, toUser: string, name: string) {
  const mine = g.people[toUser]?.week;
  if (!g.week || !mine) return null;
  const ends = dayName(g.week.end, today);
  if (mine.pace === "ok") return `Our week ends ${ends}, ${name}, and you've got ${mine.togo} more to go.`;
  if (mine.pace !== "tight") return null;
  if (g.week.daysLeft === 1) return `Last day of our week, ${name}. One more today makes ${mine.target}.`;
  return `Our week ends ${ends}, ${name}. You need ${daysNeeded({ room: mine.room, doneToday: dayKind(g, toUser, today) === "good", end: g.week.end }, today)}.`;
}

/**
 * Opens WhatsApp with a ready-made nudge; the sender picks the contact there.
 * Works for partners who haven't turned on alerts, and needs no WhatsApp integration.
 */
function WhatsAppNudge({ b, me, toUser, name, about }: { b: PactBundle; me: Me; toUser: string; name: string; about: NudgeAbout }) {
  const iDidIt = b.checkins.some((c) => c.user_id === me.id && c.day === b.today);
  function open() {
    const url = `${window.location.origin}/p/${b.pact.id}`;
    // they read it, so the deadline goes on their clock
    const them = b.allMembers.find((m) => m.user_id === toUser)?.timezone;
    const until = deadlineText(pactDeadline(b.pact.timezone, b.today), tzFor(them, b.pact.timezone));
    const line = b.pact.kind === "break"
      ? `How did yesterday go, ${name}? You can answer until ${until}.`
      : about === "yesterday"
      ? `There's still time to log yesterday, ${name}. You have until ${until}.`
      : about === "back"
      ? `We miss you, ${name}. Your good days are all still there. Check in today and add one.`
      : about === "start"
      ? `Glad you're in, ${name}. Check in today for your first good day.`
      : weekLine(b, toUser, name) ??
        (iDidIt ? `I've done mine today. Your turn, ${name} 👀` : `Still on for today, ${name}?`);
    // break pacts never name the habit, here either
    const text = b.pact.kind === "break" ? `${b.pact.emoji} ${line}\n${url}` : `${b.pact.emoji} ${b.pact.title}: ${line}\n${url}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
  }
  return (
    <motion.button
      whileTap={{ scale: 0.92 }}
      onClick={open}
      aria-label={`Nudge ${name} on WhatsApp`}
      className="flex h-11 w-11 items-center justify-center rounded-full bg-[#25d366] text-white"
    >
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden fill="currentColor">
        <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38a9.87 9.87 0 0 0 4.74 1.21c5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2Zm5.8 14.02c-.24.68-1.41 1.3-1.95 1.35-.5.05-1.13.07-1.82-.11-.42-.13-.96-.31-1.65-.61-2.9-1.25-4.79-4.17-4.94-4.36-.14-.2-1.18-1.57-1.18-3 0-1.42.75-2.12 1.01-2.41.27-.29.58-.36.78-.36h.56c.18 0 .42-.07.66.5.24.58.82 2 .89 2.15.07.14.12.31.02.5-.1.2-.14.31-.29.48-.14.17-.3.38-.43.51-.14.14-.29.3-.13.59.17.29.74 1.22 1.59 1.98 1.09.97 2.01 1.27 2.3 1.42.29.14.46.12.63-.07.17-.2.72-.84.92-1.13.19-.29.38-.24.65-.14.26.1 1.68.79 1.97.94.29.14.48.21.55.33.07.12.07.7-.17 1.38Z" />
      </svg>
    </motion.button>
  );
}

function NudgeButton({ pactId, toUser, name, nudged, about }: { pactId: string; toUser: string; name: string; nudged: boolean; about: NudgeAbout }) {
  const [sent, setSent] = useState(nudged);
  const [pending, start] = useTransition();
  return (
    <motion.button
      whileTap={{ scale: 0.92 }}
      disabled={sent || pending}
      onClick={() =>
        start(async () => {
          const res = await nudge({ pactId, toUser, about });
          if (res.ok) {
            setSent(true);
            navigator.vibrate?.(10);
            toast(`Nudged ${name}`);
          } else {
            if (res.error === "Already nudged today") setSent(true);
            toast(res.error, "error");
          }
        })
      }
      className={`h-11 shrink-0 rounded-full px-4 text-[15px] font-extrabold ${sent ? "bg-mist text-ink-3" : "bg-ember text-white"}`}
    >
      {sent ? "Nudged" : pending ? "…" : "👋 Nudge"}
    </motion.button>
  );
}

// ───────────────────────── check-in ─────────────────────────

function ActionBar({ b, me, onCelebrate }: { b: PactBundle; me: Me; onCelebrate: Celebrate }) {
  const { pact } = b;
  const mineToday = b.checkins.find((c) => c.user_id === me.id && c.day === b.today);
  const canYesterday = canLogYesterday(b, me.id);
  const tracked = pact.measure !== "none";
  const week = b.goodDays.people[me.id]?.week;
  const [busy, setBusy] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const log = useLogSheet();
  const until = useUntil(b, me.id);
  const router = useRouter();
  const last = b.checkins.find((c) => c.user_id === me.id && c.value !== null)?.value ?? null;
  const hint = week ? weekCount(week) : tracked ? (last !== null ? `Last: ${formatValue(pact, last)}` : targetText(pact)) : null;

  // nothing to measure: the hold button stays in the bar, so checking in is still one gesture
  async function quick() {
    if (busy) return;
    setBusy(true);
    const moment = await saveToday(b, me.id, { value: null, note: null, feel: null });
    setBusy(false);
    if (!moment) return;
    onCelebrate(moment);
    router.refresh();
  }

  const yesterdayLink = (text: string) =>
    canYesterday && (
      <button onClick={() => log.show("yesterday")} className="h-9 text-[15px] font-bold text-ink-2">
        {text}
      </button>
    );

  return (
    <BottomDock className="bg-gradient-to-t from-mist via-mist/95 to-transparent px-4 pt-10 pb-safe" estimate={tracked || mineToday ? 100 : 130}>
      <AnimatePresence mode="wait" initial={false}>
        {mineToday ? (
          <motion.div key="done" initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 20, opacity: 0 }} className="space-y-1">
            <div className="flex items-center gap-3 rounded-[22px] bg-paper p-3 pl-4 shadow-[0_10px_30px_-16px_rgba(16,20,58,0.35)]">
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--pact)] text-[var(--pact-ink)]" aria-hidden>
                <svg viewBox="0 0 24 24" width="22" height="22">
                  <path d="M5 12.5 10 17.5 19.5 7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[17px] font-extrabold">You did it today</p>
                <p className="truncate text-[14px] text-ink-2">
                  {describe(mineToday, pact).replace(/^Done, ?/, "") || "Checked in"}
                  {mineToday.note ? `, “${mineToday.note}”` : ""}
                </p>
              </div>
              <button onClick={() => setEditOpen(true)} className="h-11 rounded-full bg-mist px-4 text-[15px] font-bold">
                Edit
              </button>
            </div>
            {canYesterday && <div className="flex justify-center">{yesterdayLink("Log yesterday too")}</div>}
          </motion.div>
        ) : tracked ? (
          <motion.div key="log" initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 20, opacity: 0 }} className="flex gap-2">
            <button
              onClick={() => log.show("today")}
              className="flex h-[68px] min-w-0 flex-1 items-center justify-center gap-2.5 rounded-[22px] bg-[var(--pact)] px-4 text-[var(--pact-ink)] shadow-[0_14px_30px_-12px_var(--pact)]"
            >
              <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden className="shrink-0">
                <path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
              </svg>
              <span className="min-w-0 text-left leading-tight">
                <span className="block text-[19px] font-extrabold">Log today</span>
                {hint && <span className="block truncate text-[13px] font-semibold opacity-85">{hint}</span>}
              </span>
            </button>
            {canYesterday && (
              <button
                onClick={() => log.show("yesterday")}
                className="h-[68px] max-w-[42%] shrink-0 rounded-[22px] bg-paper px-4 text-left leading-tight shadow-[0_10px_30px_-16px_rgba(16,20,58,0.35)]"
              >
                <span className="block text-[16px] font-extrabold">Yesterday</span>
                <span className="block truncate text-[13px] font-semibold text-ink-2">Until {until}</span>
              </button>
            )}
          </motion.div>
        ) : (
          <motion.div key="hold" initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 20, opacity: 0 }} className="space-y-1">
            <HoldButton label={holdLabel(week)} busy={busy} onComplete={quick} />
            <div className="flex justify-center gap-5">
              <button onClick={() => log.show("today")} className="h-9 text-[15px] font-bold text-ink-2">
                Add details
              </button>
              {yesterdayLink("Log yesterday")}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {mineToday && <EditSheet b={b} c={mineToday} open={editOpen} onClose={() => setEditOpen(false)} />}
      <LogSheet b={b} me={me.id} ctl={log} onCelebrate={onCelebrate} />
    </BottomDock>
  );
}

/** "Hold to log today (3/5)" on weekly pacts, without the count once the target is met */
const holdLabel = (w: PersonWeek | null | undefined) => (!w ? "Hold to check in" : w.togo ? `Hold to log today (${w.count}/${w.target})` : "Hold to log today");

/** Yesterday can still be logged: it's inside the pact, and I haven't logged it. The server has the final say. */
function canLogYesterday(b: PactBundle, me: string) {
  const { pact } = b;
  return (
    !b.checkins.some((c) => c.user_id === me && c.day === b.yesterday) &&
    b.yesterday >= pact.start_date &&
    diffDays(pact.start_date, b.yesterday) < pact.duration_days
  );
}

type LogDay = "today" | "yesterday" | "earlier";
type Moment = { title: string; subtitle?: string; badge?: number };
type Entry = { value: number | null; note: string | null; feel: Feel | null };

/** What a good day is met with: your new number, and "Back on it" when it follows a gap or a slip. `b` is from before it's saved. */
function goodDayMoment(b: PactBundle, me: string, day: Day, subtitle?: string): Moment {
  const total = goodDaysText(goodAfter(b, me, day));
  return backOnIt(b.goodDays, me, day) ? { title: "Back on it.", subtitle: `That's ${total}.` } : { title: total, subtitle };
}

/** your number once `day` is a good one */
function goodAfter({ goodDays: g }: PactBundle, me: string, day: Day) {
  return (g.people[me]?.good ?? 0) + (dayKind(g, me, day) === "good" ? 0 : 1);
}

/** The line under a good day logged today: your week's pace, or how today stands with the others. */
function todayLine(b: PactBundle, me: string, words: { all: string; waiting: (names: string) => string }) {
  const g = b.goodDays;
  const week = g.people[me]?.week;
  if (week) return weekCount({ ...week, count: week.count + 1 });
  const others = b.members.filter((m) => m.user_id !== me);
  if (!others.length) return undefined;
  if (others.every((m) => dayKind(g, m.user_id, b.today) === "good")) return words.all;
  // people who haven't started or have gone quiet aren't who today is waiting on
  const waiting = others.filter((m) => dayKind(g, m.user_id, b.today) === "today" && g.people[m.user_id].started && !g.people[m.user_id].quietSince);
  return waiting.length ? words.waiting(listNames(waiting.map((m) => firstName(m.name)))) : undefined;
}

/** Log today. Returns the moment to celebrate, or false if it failed (already toasted). */
async function saveToday(b: PactBundle, me: string, e: Entry): Promise<Moment | false> {
  const { pact } = b;
  const tracked = pact.measure !== "none";
  const prevBest = b.checkins.filter((c) => c.user_id === me && c.value !== null).reduce<number | null>((best, c) => (best === null || isBetter(pact.direction, c.value!, best) ? c.value! : best), null);
  const res = await checkIn({ pactId: pact.id, when: "today", value: tracked ? e.value : null, note: e.note, feel: e.feel });
  if (!res.ok) {
    toast(res.error, "error");
    return false;
  }
  if (tracked && e.value !== null && prevBest !== null && isBetter(pact.direction, e.value, prevBest) && !backOnIt(b.goodDays, me)) {
    return { title: "New best.", subtitle: `${formatValue(pact, e.value)}. That's ${goodDaysText(goodAfter(b, me, b.today))}.` };
  }
  return goodDayMoment(b, me, b.today, todayLine(b, me, { all: "Everyone's in today.", waiting: (names) => `${names}'s turn now.` }));
}

/** Log yesterday: did it and forgot to log. Returns a moment, or false if it failed (already toasted). */
async function saveYesterday(b: PactBundle, me: string, e: Entry): Promise<Moment | false> {
  const { pact } = b;
  const res = await checkIn({ pactId: pact.id, when: "yesterday", value: pact.measure !== "none" ? e.value : null, note: e.note, feel: e.feel });
  if (!res.ok) {
    toast(res.error, "error");
    return false;
  }
  return { title: goodDaysText(goodAfter(b, me, b.yesterday)), subtitle: `Logged for ${formatDay(b.yesterday, { weekday: "long" })}.` };
}

/** Open state for the log sheet. Each opening starts a fresh form (new key), on the day it was opened for. */
function useLogSheet() {
  const [open, setOpen] = useState(false);
  const [day, setDay] = useState<LogDay>("today");
  const [session, setSession] = useState(0);
  return {
    open,
    day,
    session,
    setDay,
    show(d: LogDay) {
      setDay(d);
      setSession((n) => n + 1);
      setOpen(true);
    },
    close: () => setOpen(false),
  };
}

/** The check-in sheet for build pacts: today or yesterday, with the input for the pact's measure. */
function LogSheet({ b, me, ctl, onCelebrate }: { b: PactBundle; me: string; ctl: ReturnType<typeof useLogSheet>; onCelebrate: Celebrate }) {
  const title = ctl.day === "today" ? "Log today" : ctl.day === "earlier" ? "Your days" : `Log ${formatDay(b.yesterday, { weekday: "long" })}`;
  return (
    <Sheet open={ctl.open} onClose={ctl.close} title={title}>
      <LogForm key={ctl.session} b={b} me={me} day={ctl.day} setDay={ctl.setDay} onDone={ctl.close} onCelebrate={onCelebrate} />
    </Sheet>
  );
}

function LogForm({
  b,
  me,
  day,
  setDay,
  onDone,
  onCelebrate,
}: {
  b: PactBundle;
  me: string;
  day: LogDay;
  setDay: (d: LogDay) => void;
  onDone: () => void;
  onCelebrate: Celebrate;
}) {
  const { pact } = b;
  const canToday = dayKind(b.goodDays, me, b.today) === "today";
  const canYesterday = canLogYesterday(b, me);
  const tabs = ([canToday && "today", canYesterday && "yesterday", hasEarlierDays(b, me) && "earlier"] as const).filter((x): x is LogDay => !!x);
  const [value, setValue] = useState<number | null>(() => startValue(b, me));
  const [feel, setFeel] = useState<Feel | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const until = useUntil(b, me);
  const dayName = formatDay(b.yesterday, { weekday: "long" });
  const week = b.goodDays.people[me]?.week;

  async function save() {
    if (busy) return;
    setBusy(true);
    const entry = { value: pact.measure !== "none" ? value : null, note: note.trim() || null, feel };
    const moment = day === "today" ? await saveToday(b, me, entry) : await saveYesterday(b, me, entry);
    setBusy(false);
    if (!moment) return;
    onDone();
    onCelebrate(moment);
    router.refresh();
  }

  const lead =
    day === "yesterday"
      ? `Did it and forgot to log? It counts for ${dayName} and shows as logged late. You have until ${until}`
      : [targetText(pact), week ? weekCount(week) : null].filter(Boolean).join(". ");

  return (
    <>
      {tabs.length > 1 && (
        <div role="radiogroup" aria-label="Which day" className={`mb-4 grid gap-1 rounded-full bg-mist p-1 ${tabs.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
          {tabs.map((d) => (
            <button
              key={d}
              role="radio"
              aria-checked={day === d}
              onClick={() => setDay(d)}
              className={`h-10 rounded-full text-[15px] font-extrabold transition-colors ${day === d ? "bg-ink text-white" : "text-ink-2"}`}
            >
              {d === "today" ? "Today" : d === "yesterday" ? "Yesterday" : "Earlier"}
            </button>
          ))}
        </div>
      )}
      {day === "earlier" ? (
        <EarlierPanel b={b} me={me} onYesterday={canYesterday ? () => setDay("yesterday") : undefined} onDone={onDone} />
      ) : (
        <>
      {lead && <p className="mb-4 text-[16px] text-ink-2">{lead}.</p>}
      <EntryFields t={pact} value={value} setValue={setValue} feel={feel} setFeel={setFeel} note={note} setNote={setNote} />
      <div className="mt-4 pb-1">
        <HoldButton label={day === "yesterday" ? `Hold to log ${dayName}` : holdLabel(week)} busy={busy} onComplete={save} />
      </div>
        </>
      )}
    </>
  );
}

type Celebrate = (x: Moment) => void;

/**
 * When today's pact day ends, and the time to log yesterday with it, on the viewer's clock: "midnight", or "4pm your time"
 * when they're somewhere else. Goes after "until".
 */
function useUntil(b: PactBundle, me: string) {
  const saved = b.allMembers.find((m) => m.user_id === me)?.timezone;
  const tz = useViewerTimeZone(tzFor(saved, b.pact.timezone));
  return deadlineText(pactDeadline(b.pact.timezone, b.today), tzFor(tz, b.pact.timezone));
}

// ───────────────────────── yesterday ─────────────────────────

/** Build pacts: yesterday is empty and can still be logged, for anyone who did it and forgot. */
function ForgotCard({ b, me, onCelebrate }: { b: PactBundle; me: string; onCelebrate: Celebrate }) {
  const log = useLogSheet();
  const until = useUntil(b, me);
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  // on a weekly pact yesterday can be before `joined_on`: it can still be logged, but set_day() won't take a "no"
  const canSayNo = canChangeDay(b.pact, b.members.find((m) => m.user_id === me), b.yesterday, b.today);

  // the day stays empty and costs nothing: this only stops the question
  async function no() {
    setBusy(true);
    const res = await setDay({ pactId: b.pact.id, day: b.yesterday, did: false });
    setBusy(false);
    if (!res.ok) return toast(res.error, "error");
    router.refresh();
  }

  return (
    <motion.section initial={{ scale: 0.97, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="rounded-[24px] bg-[var(--pact-soft)] p-5 text-ink">
      <p className="text-[20px] leading-tight font-extrabold">Did you do it on {formatDay(b.yesterday, { weekday: "long" })}?</p>
      <p className="mt-1.5 text-[15px] leading-snug text-ink-2">
        You can still log it until {until}. That makes {goodDaysText(goodAfter(b, me, b.yesterday))}.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button disabled={busy} onClick={() => log.show("yesterday")} className="h-12 rounded-full bg-ink px-5 text-[16px] font-extrabold text-white disabled:opacity-50">
          I forgot to log it
        </button>
        {canSayNo && (
          <button disabled={busy} onClick={no} className="h-12 rounded-full bg-ink/[0.07] px-5 text-[16px] font-bold text-ink disabled:opacity-50">
            I didn&apos;t do it
          </button>
        )}
      </div>
      <LogSheet b={b} me={me} ctl={log} onCelebrate={onCelebrate} />
    </motion.section>
  );
}

// ───────────────────────── break a habit ─────────────────────────
// Break pacts ask one question a day: did you stay off it? Today's opens at 6pm (it isn't over before then), and
// yesterday's stays open until midnight. Nothing here pushes: notifications only go out in the morning.

const panel = "rounded-[22px] bg-paper p-4 shadow-[0_10px_30px_-16px_rgba(16,20,58,0.35)]";

function BreakBar({ b, me, onCelebrate }: { b: PactBundle; me: Me; onCelebrate: Celebrate }) {
  const { pact, goodDays: g } = b;
  const what = subjectOf(pact);
  const kind = dayKind(g, me.id, b.today);
  const mine = b.checkins.find((c) => c.user_id === me.id && c.day === b.today);
  const amount = pact.measure === "count";
  const limit = limitOn(pact, b.today);
  const weekly = pact.cadence === "weekly";
  const week = g.people[me.id]?.week;
  const [value, setValue] = useState<number | null>(0);
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState<"ask" | "gave-in" | "over" | "craving" | "earlier" | null>(null);
  const router = useRouter();

  async function yes() {
    if (busy) return;
    if (amount && limit !== null && (value ?? 0) > limit) return setSheet("over");
    setBusy(true);
    const res = await checkIn({ pactId: pact.id, when: "today", value: amount ? (value ?? 0) : null });
    setBusy(false);
    if (!res.ok) return toast(res.error, "error");
    setSheet(null);
    const all = amount ? "Everyone kept to the limit today." : "Everyone stayed off it today.";
    onCelebrate(goodDayMoment(b, me.id, b.today, todayLine(b, me.id, { all, waiting: (names) => `${names} can answer later.` })));
    router.refresh();
  }

  async function undo() {
    setBusy(true);
    const res = await undoCheckIn({ pactId: pact.id, day: b.today });
    setBusy(false);
    if (!res.ok) return toast(res.error, "error");
    router.refresh();
  }

  // one question at a time: yesterday's card comes first
  const yesterdayFirst = yesterdayOpen(b.goodDays, me.id);
  const asking = kind === "today" && b.canAnswerToday && !yesterdayFirst;
  const weekLine = week ? `${weekCount(week)}.` : null;
  const links = (
    <div className="flex justify-center gap-5 pt-0.5">
      {kind === "today" && !asking && (
        <button onClick={() => setSheet("gave-in")} className="h-9 text-[15px] font-bold text-ink-2">
          {weekly ? "I had some today" : "I gave in"}
        </button>
      )}
      <button onClick={() => setSheet("craving")} className="h-9 text-[15px] font-bold text-ink-2">
        Having a craving?
      </button>
    </div>
  );

  const askHint = amount && limit !== null ? `Your limit today is ${formatValue(pact, limit)}` : weekLine ?? "Answer now or tomorrow morning";

  let content: React.ReactNode;
  if (yesterdayFirst && (kind === "today" || kind === "off")) {
    content = null;
  } else if (kind === "off") {
    content = (
      <div className={panel}>
        <p className="text-[17px] font-extrabold">Day off today</p>
        <p className="mt-0.5 text-[15px] text-ink-2">No need to answer. Back to it tomorrow.</p>
      </div>
    );
  } else if (kind === "bad") {
    content = (
      <div className={panel}>
        <p className="text-[17px] font-extrabold">Thanks for being honest</p>
        <p className="mt-0.5 text-[15px] text-ink-2">{stillYours(b, me.id, b.today)}</p>
      </div>
    );
  } else if (kind === "good") {
    content = (
      <div className={`${panel} flex items-center gap-3`}>
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--pact)] text-[var(--pact-ink)]" aria-hidden>
          <svg viewBox="0 0 24 24" width="22" height="22">
            <path d="M5 12.5 10 17.5 19.5 7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[17px] font-extrabold">{amount && mine && mine.value !== null ? `${formatValue(pact, mine.value)} today` : `You stayed off ${what} today`}</p>
          <button onClick={() => setSheet("gave-in")} className="text-[14px] font-semibold text-ink-2 underline-offset-2 hover:underline">
            I gave in after all
          </button>
        </div>
        <button disabled={busy} onClick={undo} className="h-11 rounded-full bg-mist px-4 text-[15px] font-bold disabled:opacity-50">
          Undo
        </button>
      </div>
    );
  } else if (asking) {
    content = (
      <button
        onClick={() => {
          setValue(0); // each opening starts fresh, so Reset goes back to 0
          setSheet("ask");
        }}
        className="flex h-[68px] w-full items-center justify-center rounded-[22px] bg-[var(--pact)] px-4 text-[var(--pact-ink)] shadow-[0_14px_30px_-12px_var(--pact)]"
      >
        <span className="min-w-0 text-center leading-tight">
          <span className="block text-[19px] font-extrabold">How did today go?</span>
          <span className="block truncate text-[13px] font-semibold opacity-85">{askHint}</span>
        </span>
      </button>
    );
  } else {
    content = (
      <div className={panel}>
        <p className="text-[17px] font-extrabold">{pact.ask_next_morning ? "We'll ask you tomorrow morning" : "Nothing to do until 6pm"}</p>
        <p className="mt-0.5 text-[15px] text-ink-2">
          {pact.ask_next_morning ? "Once today is over, you say how it went." : "Then you can say how today went, or leave it until tomorrow morning."}
          {weekLine ? ` ${weekLine}` : ""}
        </p>
      </div>
    );
  }

  return (
    <BottomDock className="bg-gradient-to-t from-mist via-mist/95 to-transparent px-4 pt-10 pb-safe" estimate={!content ? 60 : asking ? 120 : 170}>
      <div className="space-y-2">
        {content}
        {links}
      </div>
      <Sheet open={sheet === "ask"} onClose={() => setSheet(null)} title={amount ? `How many ${pact.unit} today?` : `Did you stay off ${what} today?`}>
        <p className="mb-4 text-[16px] text-ink-2">{amount && limit !== null ? `Your limit today is ${formatValue(pact, limit)}.` : weekLine ?? "You can also answer tomorrow morning."}</p>
        {amount && (
          <div className="mb-4 rounded-2xl bg-mist/60 p-2">
            <ValueInput t={pact} value={value} onChange={setValue} size="md" />
          </div>
        )}
        <div className="grid gap-2 pb-1">
          <button disabled={busy} onClick={yes} className="h-14 rounded-2xl bg-ink text-[17px] font-extrabold text-white disabled:opacity-50">
            {busy ? "Saving…" : amount ? "Save" : "Yes, I did"}
          </button>
          {!amount && (
            <button onClick={() => setSheet("gave-in")} className="h-14 rounded-2xl bg-mist text-[17px] font-bold">
              {weekly ? "No, I had some" : "No, I gave in"}
            </button>
          )}
          {hasEarlierDays(b, me.id) && (
            <button onClick={() => setSheet("earlier")} className="h-11 text-[15px] font-bold text-ink-2">
              Answer for an earlier day
            </button>
          )}
        </div>
      </Sheet>
      <EarlierSheet b={b} me={me.id} open={sheet === "earlier"} onClose={() => setSheet(null)} />
      <GiveInSheet b={b} me={me.id} when="today" over={sheet === "over" ? value : null} open={sheet === "gave-in" || sheet === "over"} onClose={() => setSheet(null)} />
      <CravingSheet b={b} me={me} open={sheet === "craving"} onClose={() => setSheet(null)} />
    </BottomDock>
  );
}

/** After a day that wasn't good: the days they have stay theirs, and what the next good one makes. */
function stillYours(b: PactBundle, me: string, day: Day) {
  const g = b.goodDays;
  // "I gave in after all" takes back that day's own yes, and nothing else
  const n = (g.people[me]?.good ?? 0) - (dayKind(g, me, day) === "good" ? 1 : 0);
  // is there still a day to come, or today itself after answering for yesterday?
  const more = b.today < g.endDate || (day < b.today && dayKind(g, me, b.today) === "today");
  const kept = n ? `Your ${goodDaysText(n)} ${n === 1 ? "is" : "are"} still yours.` : "";
  const next = more ? (n ? `The next good day makes ${n + 1}.` : "Your first good day is still ahead.") : "";
  return `${kept} ${next}`.trim() || "That's all we need to know.";
}

/** Break pacts: yesterday's question. Calm, not an alarm: answering the next morning is the normal way. */
function AnswerCard({ b, me, onCelebrate }: { b: PactBundle; me: string; onCelebrate: Celebrate }) {
  const { pact } = b;
  const what = subjectOf(pact);
  const amount = pact.measure === "count";
  const limit = limitOn(pact, b.yesterday);
  const day = formatDay(b.yesterday, { weekday: "long" });
  const [value, setValue] = useState<number | null>(0);
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState<"gave-in" | "over" | null>(null);
  const router = useRouter();
  const until = useUntil(b, me);

  async function yes() {
    if (busy) return;
    if (amount && limit !== null && (value ?? 0) > limit) return setSheet("over");
    setBusy(true);
    const res = await checkIn({ pactId: pact.id, when: "yesterday", value: amount ? (value ?? 0) : null });
    setBusy(false);
    if (!res.ok) return toast(res.error, "error");
    onCelebrate(goodDayMoment(b, me, b.yesterday, `Saved for ${day}.`));
    router.refresh();
  }

  return (
    <motion.section initial={{ scale: 0.97, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="rounded-[24px] bg-[var(--pact-soft)] p-5 text-ink">
      <p className="text-[20px] leading-tight font-extrabold">How did {day} go?</p>
      <p className="mt-1.5 text-[15px] leading-snug text-ink-2">
        {amount ? `How many ${pact.unit} did you have? Your limit was ${formatValue(pact, limit ?? 0)}.` : `Did you stay off ${what}?`} You can answer until {until}.
      </p>
      {amount && (
        <div className="mt-4 rounded-2xl bg-white/70 p-2">
          <ValueInput t={pact} value={value} onChange={setValue} size="md" />
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <button disabled={busy} onClick={yes} className="h-12 rounded-full bg-ink px-5 text-[16px] font-extrabold text-white disabled:opacity-50">
          {busy ? "Saving…" : amount ? "Save" : "Yes, I did"}
        </button>
        {!amount && (
          <button onClick={() => setSheet("gave-in")} className="h-12 rounded-full bg-ink/[0.07] px-5 text-[16px] font-bold text-ink">
            {pact.cadence === "weekly" ? "No, I had some" : "No, I gave in"}
          </button>
        )}
      </div>
      <GiveInSheet b={b} me={me} when="yesterday" over={sheet === "over" ? value : null} open={sheet !== null} onClose={() => setSheet(null)} />
    </motion.section>
  );
}

/** "I gave in": thanks for saying so, their days are still theirs, and what the next good one makes. */
function GiveInSheet({ b, me, when, over, open, onClose }: { b: PactBundle; me: string; when: "today" | "yesterday"; over: number | null; open: boolean; onClose: () => void }) {
  const { pact } = b;
  const day = when === "today" ? b.today : b.yesterday;
  const others = b.members.filter((m) => m.user_id !== me).map((m) => firstName(m.name));
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  async function go() {
    setBusy(true);
    const res = await callMiss(pact.id, { when });
    setBusy(false);
    if (!res.ok) return toast(res.error, "error");
    onClose();
    toast("Noted");
    router.refresh();
  }

  return (
    <Sheet open={open} onClose={onClose} title={over !== null ? "That's over your limit" : "Thanks for being honest"}>
      <p className="text-[16px] leading-snug text-ink-2">
        {over !== null && `${formatValue(pact, over)} is more than ${formatValue(pact, limitOn(pact, day) ?? 0)}. Thanks for being honest. `}
        {stillYours(b, me, day)}
      </p>
      {others.length > 0 && (
        <p className="mt-3 rounded-2xl bg-mist p-3 text-[14px] text-ink-2">
          {when === "today" ? `${listNames(others)} won't get a notification tonight. They'll hear tomorrow morning.` : `${listNames(others)} will see it next time they open the app.`}
        </p>
      )}
      <div className="mt-4 grid gap-2">
        <button disabled={busy} onClick={go} className="h-14 rounded-2xl bg-ink text-[17px] font-extrabold text-white disabled:opacity-50">
          {busy ? "Saving…" : "OK"}
        </button>
      </div>
    </Sheet>
  );
}

/** "Having a craving?": your plan, and one tap to ask your partners for help. */
function CravingSheet({ b, me, open, onClose }: { b: PactBundle; me: Me; open: boolean; onClose: () => void }) {
  const others = b.members.filter((m) => m.user_id !== me.id).map((m) => firstName(m.name));
  const [busy, setBusy] = useState(false);
  const [asked, setAsked] = useState(false);

  async function ask() {
    setBusy(true);
    const res = await askForHelp(b.pact.id);
    setBusy(false);
    if (!res.ok) return toast(res.error, "error");
    setAsked(true);
    toast(res.data?.sent ? `Sent to ${listNames(others)}` : `Asked. ${listNames(others)} hasn't turned on notifications yet.`);
  }

  return (
    <Sheet open={open} onClose={onClose} title="Having a craving?">
      {b.pact.craving_plan ? (
        <div className="rounded-2xl bg-[var(--pact-soft)] p-4">
          <p className="text-[13px] font-bold text-ink-2">Your plan</p>
          <p className="mt-1 text-[19px] leading-snug font-extrabold">{b.pact.craving_plan}</p>
        </div>
      ) : (
        <CravingPlanEditor b={b} me={me} compact />
      )}
      <p className="mt-4 text-[16px] leading-snug text-ink-2">Cravings come and go. Give it ten minutes before you decide anything.</p>
      {others.length > 0 && (
        <>
          <button
            disabled={busy || asked}
            onClick={ask}
            className="mt-4 h-14 w-full rounded-2xl bg-ink text-[17px] font-extrabold text-white disabled:opacity-50"
          >
            {asked ? "Asked" : busy ? "Sending…" : `Ask ${listNames(others)} for help`}
          </button>
          <p className="mt-2 text-center text-[13px] text-ink-3">One notification. It won&apos;t say what it&apos;s about.</p>
        </>
      )}
      <button onClick={onClose} className="mt-2 mb-2 h-12 w-full text-[16px] font-bold text-ink-2">
        I&apos;m OK
      </button>
    </Sheet>
  );
}

/** The creator can write or change the plan for cravings; everyone else sees it. */
function CravingPlanEditor({ b, me, compact }: { b: PactBundle; me: Me; compact?: boolean }) {
  const owner = b.pact.created_by === me.id;
  const [plan, setPlan] = useState(b.pact.craving_plan ?? "");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const what = subjectOf(b.pact);

  if (!owner) {
    if (compact || !b.pact.craving_plan) return null;
    return <p className="mt-4 text-[15px] text-ink-2">Plan for cravings: {b.pact.craving_plan}</p>;
  }

  async function save() {
    setBusy(true);
    const res = await saveCravingPlan(b.pact.id, plan);
    setBusy(false);
    if (!res.ok) return toast(res.error, "error");
    toast("Plan saved");
    router.refresh();
  }

  return (
    <div className={compact ? "" : "mt-4"}>
      <p className="mb-2 text-[15px] font-bold text-ink-2">{compact ? "Make a plan for next time" : "Plan for cravings"}</p>
      <div className="flex gap-2">
        <input
          maxLength={140}
          value={plan}
          onChange={(e) => setPlan(e.target.value)}
          placeholder={`When I want ${what}, I'll…`}
          aria-label="Plan for cravings"
          className="h-12 min-w-0 flex-1 rounded-2xl bg-mist px-4 text-[16px] font-semibold outline-none focus:ring-2 focus:ring-[var(--pact)]"
        />
        <button disabled={busy || plan.trim() === (b.pact.craving_plan ?? "")} onClick={save} className="h-12 shrink-0 rounded-2xl bg-ink px-4 text-[15px] font-extrabold text-white disabled:opacity-40">
          Save
        </button>
      </div>
    </div>
  );
}

// ───────────────────────── solo invite ─────────────────────────

function SoloInvite({ b }: { b: PactBundle }) {
  const someoneLeft = b.allMembers.length > 1;
  return (
    <section className="rounded-[24px] bg-ink p-5 text-white">
      <p className="text-[20px] leading-tight font-extrabold">{someoneLeft ? "It's just you now." : "It's just you so far."}</p>
      <p className="mt-1.5 text-[15px] leading-snug text-white/70">
        {someoneLeft
          ? "The good days of anyone who left stay in the total. Send the link if you want someone to join you."
          : "Send the link to a partner or your group. Everyone has their own good days, and you see the total between you."}
      </p>
      <ShareInvite
        code={b.pact.invite_code}
        pact={b.pact}
        label="Send invite link"
        className="mt-4 h-12 rounded-full bg-sun px-5 text-[16px] font-extrabold text-ink"
      />
    </section>
  );
}

// ───────────────────────── recap ─────────────────────────

/**
 * A badge earned since this device last looked gets a full-screen moment, once. The first look on a device only takes
 * note of what's already there. The storage key is from when badges were called tokens: what people have seen stays seen.
 */
function useBadgeMoment(b: PactBundle, me: string, badges: BadgesModel, show: (x: Moment) => void) {
  const top = topBadge(badges);
  const ended = b.goodDays.phase === "ended";
  const key = `doit-token-${b.pact.id}-${me}`;
  // also kept here, for browsers that store nothing
  const known = useRef<number | null>(null);
  useEffect(() => {
    const opening = known.current === null;
    let seen = known.current;
    try {
      const saved = localStorage.getItem(key);
      if (saved !== null) seen = Math.max(seen ?? 0, Number(saved) || 0);
    } catch {}
    const news = badgeNews({ top, seen, ended, opening });
    const note = () => {
      known.current = news.seen;
      try {
        localStorage.setItem(key, String(news.seen));
      } catch {}
    };
    if (news.celebrate === null) return note();
    const m = news.celebrate;
    // after the calendar has filled in, or after the check-in's own moment has had time to come first.
    // Noted only once it plays (effects can be set up and torn down before that).
    const t = setTimeout(
      () => {
        note();
        show(badgeMoment(m));
      },
      opening ? 2400 : 900,
    );
    return () => clearTimeout(t);
  }, [top, ended, key, show]);
}

/** The first time you open a pact after it ends (within a week), it lands with a moment. */
function useFinishMoment(b: PactBundle, me: string, show: (x: Moment) => void) {
  const { pact, goodDays: g } = b;
  const recent = g.phase === "ended" && diffDays(g.endDate, b.today) <= 7;
  const good = g.people[me]?.good ?? 0;
  const { total } = g.possible;
  useEffect(() => {
    if (!recent) return;
    const key = `doit:finished:${pact.id}`;
    try {
      if (localStorage.getItem(key)) return;
    } catch {
      return;
    }
    // mark it seen only once it actually plays (effects can be set up and torn down before that)
    const t = setTimeout(() => {
      try {
        localStorage.setItem(key, "1");
      } catch {}
      show({ title: good >= total ? "Every one." : "Finished.", subtitle: `${pact.title}: ${goodDaysText(good)} in ${total}` });
    }, 350);
    return () => clearTimeout(t);
  }, [recent, pact.id, pact.title, good, total, show]);
}

function Recap({ b, me }: { b: PactBundle; me: Me }) {
  const { pact, goodDays: g } = b;
  const good = g.people[me.id]?.good ?? 0;
  const { total } = g.possible;
  const between = betweenText(g);
  const mine = b.checkins.filter((c) => c.user_id === me.id && c.value !== null).map((c) => ({ day: c.day, value: c.value as number }));
  const stats = pact.measure !== "none" && mine.length ? progressStats(mine, pact.direction, pact.start_date) : null;
  const per = b.allMembers
    .filter((m) => g.people[m.user_id].here || g.people[m.user_id].good > 0)
    .map((m) => {
      const vals = b.checkins.filter((c) => c.user_id === m.user_id && c.value !== null).map((c) => c.value as number);
      const best = vals.length ? vals.reduce((x, v) => (isBetter(pact.direction, v, x) ? v : x), vals[0]) : null;
      const sums = pact.measure === "count" || pact.measure === "distance" || (pact.measure === "time" && pact.direction === "up");
      const extra = !vals.length || pact.measure === "none" || pact.kind === "break" ? "" : sums ? `, ${formatValue(pact, vals.reduce((x, v) => x + v, 0))} total` : `, best ${formatValue(pact, best!)}`;
      return { m, good: g.people[m.user_id].good, extra };
    })
    .sort((a, z) => z.good - a.good);

  return (
    <section className="rounded-[24px] bg-paper p-5">
      <p className="display text-[48px] font-extrabold">{good >= total ? "Every single one." : "That's a wrap."}</p>
      <p className="mt-3 text-[16px] text-ink-2">
        {goodDaysText(good)} in {total}.{between && ` ${between}.`}
      </p>

      {stats && stats.change !== null && (
        <div className="mt-5 grid grid-cols-2 gap-2">
          <div className="rounded-2xl bg-mist p-4">
            <p className="text-[13px] font-semibold text-ink-2">Your first week</p>
            <p className="display tnum mt-1 text-[26px] font-extrabold">{formatAvg(pact, stats.firstWeekAvg!)}</p>
          </div>
          <div className="rounded-2xl bg-[var(--pact-soft)] p-4">
            <p className="text-[13px] font-semibold text-ink-2">Your last week</p>
            <p className="display tnum mt-1 text-[26px] font-extrabold">{formatAvg(pact, stats.lastWeekAvg!)}</p>
          </div>
          <p className="col-span-2 px-1 text-[14px] font-medium text-ink-2">
            {stats.change > 0
              ? `${pact.direction === "down" ? "Down" : "Up"} ${formatAvg(pact, Math.abs(stats.lastWeekAvg! - stats.firstWeekAvg!))} on average, per check-in.`
              : "Averages per check-in."}
            {stats.best !== null ? ` Best ${formatValue(pact, stats.best)}.` : ""}
          </p>
        </div>
      )}
      {stats && stats.change === null && stats.best !== null && (
        <p className="mt-3 text-[16px] text-ink-2">Your best: {formatValue(pact, stats.best)}.</p>
      )}

      <ul className="mt-5 space-y-3">
        {per.map(({ m, good, extra }) => (
          <li key={m.user_id} className="flex items-center gap-3">
            <Avatar id={m.user_id} name={m.name} src={m.avatar_url} size={36} onTap={m.user_id === me.id ? undefined : () => logAvatarTap(pact.id, m.user_id)} />
            <span className="flex-1 text-[16px] font-bold">{m.name}</span>
            <span className="tnum text-right text-[15px] text-ink-2">
              {goodDaysText(good)}
              {extra}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Go again: the next round with the same settings and the same people, or a way into it if it's already on. */
function GoAgain({ b, me, series, up }: { b: PactBundle; me: Me; series: Series | null; up: LevelUp | null }) {
  const { pact, members } = b;
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const inIt = members.some((m) => m.user_id === me.id);
  const next = series?.next;

  if (next) {
    return (
      <section className="rounded-[24px] bg-[var(--pact)] p-5 text-[var(--pact-ink)]">
        <p className="display text-[32px] font-extrabold">Round {next.round} is on.</p>
        <Link href={`/p/${next.id}`} className="mt-4 flex h-14 items-center justify-center rounded-2xl bg-white text-[17px] font-extrabold text-ink active:scale-[0.98]">
          Open round {next.round}
        </Link>
      </section>
    );
  }
  if (!inIt) return null;

  const group = members.length > 1;
  async function go(levelUp = false) {
    setBusy(true);
    const res = await startNextRound(pact.id, levelUp);
    if (!res.ok) {
      setBusy(false);
      return toast(res.error, "error");
    }
    router.push(`/p/${res.data!.id}`);
  }

  return (
    <section className="rounded-[24px] bg-[var(--pact)] p-5 text-[var(--pact-ink)]">
      <p className="display text-[32px] font-extrabold">Go again?</p>
      <p className="mt-2 text-[16px] font-medium opacity-85">
        Round {pact.round + 1}: same pact{group ? ", same people" : ""}, starting today. {cadenceText(pact)}.
        {/* a new round's weeks start on the day it starts, which may not be this round's weekday */}
        {pact.cadence === "weekly" && ` Weeks will run ${weeksRun(b.today)}.`}
      </p>
      <button
        onClick={() => go()}
        disabled={busy}
        className="mt-5 flex h-14 w-full items-center justify-center rounded-2xl bg-white text-[17px] font-extrabold text-ink transition-transform active:scale-[0.98] disabled:opacity-70"
      >
        {busy ? "Starting…" : "Go again"}
      </button>
      {up && (
        <button
          onClick={() => go(true)}
          disabled={busy}
          className="mt-2 w-full rounded-2xl bg-white/20 px-4 py-3 text-center transition-transform active:scale-[0.98] disabled:opacity-70"
        >
          <span className="block text-[17px] font-extrabold">One level up: {up.name.toLowerCase()}</span>
          <span className="mt-0.5 block text-[14px] font-medium opacity-85">
            {up.text}.{up.weekly ? ` Weeks will run ${weeksRun(b.today)}.` : ""}
          </span>
        </button>
      )}
      {group && <p className="mt-3 text-center text-[13px] font-medium opacity-75">Everyone still in it comes along and gets a heads-up.</p>}
      <Link href="/new" className="mt-2 flex h-11 items-center justify-center text-[15px] font-bold underline-offset-4 opacity-90 hover:underline">
        Start something new
      </Link>
    </section>
  );
}

/** Lifetime totals once a pact has more than one round. */
function AllRounds({ b, series }: { b: PactBundle; series: Series }) {
  const { pact } = b;
  const n = series.rounds.length;
  return (
    <section className="rounded-[24px] bg-paper p-5">
      <h2 className="text-[17px] font-extrabold">All rounds</h2>
      <p className="display tnum mt-3 text-[44px] font-extrabold">{series.good}</p>
      <p className="text-[16px] font-semibold text-ink-2">
        good {series.good === 1 ? "day" : "days"} across {n} rounds.{series.between > series.good && ` ${series.between} between you.`}
      </p>
      {series.mine && (
        <p className="mt-3 text-[15px] text-ink-2">
          You went from {formatAvg(pact, series.mine.from)} to {formatAvg(pact, series.mine.to)} on average since round {series.rounds[0].round}.
        </p>
      )}
      <ul className="mt-4 divide-y divide-line">
        {series.rounds.map((r) => {
          const here = r.id === pact.id;
          const row = (
            <>
              <span className={`text-[15px] font-bold ${here ? "" : "text-ink-2"}`}>Round {r.round}</span>
              <span className="flex-1 text-[14px] text-ink-3">{formatDay(r.start, { day: "numeric", month: "short" })}</span>
              <span className="tnum text-[15px] font-semibold">
                {r.good} in {r.possible}
              </span>
            </>
          );
          return (
            <li key={r.id}>
              {here ? (
                <div className="flex items-center gap-3 py-3">{row}</div>
              ) : (
                <Link href={`/p/${r.id}`} className="flex items-center gap-3 py-3">
                  {row}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}


// ───────────────────────── menu ─────────────────────────

function MenuSheet({ b, me, open, onClose, onEdit, onNumber }: { b: PactBundle; me: Me; open: boolean; onClose: () => void; onEdit: () => void; onNumber?: () => void }) {
  const owner = b.pact.created_by === me.id;
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  async function leave() {
    setBusy(true);
    const res = await leavePact(b.pact.id);
    setBusy(false);
    if (!res.ok) return toast(res.error, "error");
    toast(owner ? "Pact deleted" : "You left the pact");
    router.replace("/");
    router.refresh();
  }

  return (
    <Sheet
      open={open}
      onClose={() => {
        setConfirm(false);
        onClose();
      }}
      title={b.pact.title}
    >
      <dl className="space-y-3 rounded-2xl bg-mist p-4 text-[15px]">
        <Row k="Schedule" v={cadenceText(b.pact)} />
        {b.pact.kind === "break" ? (
          <Row k="Asks" v={b.pact.ask_next_morning ? "Each morning, about yesterday" : "From 6pm, or the next morning"} />
        ) : (
          <Row k={hasNumber(b.pact) && b.members.length > 1 ? "Your number" : "Tracking"} v={b.pact.measure === "none" ? "Just check-ins" : targetText(b.pact) ?? (b.pact.measure === "time" ? "Time" : b.pact.unit ?? "")} />
        )}
        <Row k="Dates" v={`${formatDay(b.pact.start_date, { day: "numeric", month: "short" })} to ${formatDay(b.goodDays.endDate, { day: "numeric", month: "short" })}`} />
        {b.pact.cadence === "weekly" && <Row k="Weeks run" v={weeksRun(b.pact.start_date)} />}
        <Row k="Day ends" v={`Midnight, ${b.pact.timezone.replace(/_/g, " ")}`} />
        <Row k="People" v={`${b.members.length} of 10`} />
      </dl>
      {b.goodDays.phase !== "ended" && (
        <ShareInvite
          code={b.pact.invite_code}
          pact={b.pact}
          label="Invite someone"
          className="mt-4 h-14 w-full rounded-2xl bg-ink text-[17px] font-extrabold text-white"
        />
      )}
      {b.pact.kind === "break" && <CravingPlanEditor b={b} me={me} />}
      <p className="mt-5 text-[14px] leading-snug text-ink-2">{howItWorks(b)}</p>
      {onNumber && (
        <button onClick={onNumber} className="mt-5 h-14 w-full rounded-2xl bg-mist text-[16px] font-bold">
          Change your number
        </button>
      )}
      {owner && b.goodDays.phase !== "ended" && (
        <button onClick={onEdit} className="mt-5 h-14 w-full rounded-2xl bg-mist text-[16px] font-bold">
          Edit pact
        </button>
      )}
      <button
        disabled={busy}
        onClick={() => (confirm ? leave() : setConfirm(true))}
        className={`${owner && b.goodDays.phase !== "ended" ? "mt-2" : "mt-5"} h-14 w-full rounded-2xl text-[16px] font-bold ${confirm ? "bg-ember text-white" : "text-ember"}`}
      >
        {confirm ? (owner ? "Tap again to delete it for everyone" : "Tap again to leave") : owner ? "Delete pact" : "Leave pact"}
      </button>
    </Sheet>
  );
}

function howItWorks(b: PactBundle) {
  const { pact } = b;
  const isBreak = pact.kind === "break";
  return [
    !isBreak ? "Every day you check in is a good day." : pact.measure === "count" ? "Every day within your limit is a good day." : "Every day you stay off it is a good day.",
    isBreak ? "A day you gave in takes nothing away: the good days you have stay yours." : "A day without one takes nothing away: the good days you have stay yours.",
    pact.cadence === "weekly" && `The ${pact.times_per_week} a week is a pace. Days past it still count, and a slower week costs nothing.`,
    b.members.length > 1 && "Everyone has their own number, and you see the total between you.",
    isBreak ? "You can answer until midnight the next day, and change earlier days in Progress." : "Forgot to log? You can still log yesterday until midnight, and change earlier days in Progress.",
    isBreak && "Notifications only come in the morning, and never say what the pact is about.",
  ]
    .filter(Boolean)
    .join(" ");
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-ink-2">{k}</dt>
      <dd className="text-right font-semibold">{v}</dd>
    </div>
  );
}
