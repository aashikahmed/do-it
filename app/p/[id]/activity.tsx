"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { setDay, takeBackMiss } from "@/lib/client-actions";
import { Avatar } from "@/components/avatar";
import { HeartRow } from "@/components/hearts";
import { HoldFill, LiftMenu, MenuItem, useHold } from "@/components/hold-menu";
import { ValueInput } from "@/components/measure-input";
import { Sheet } from "@/components/sheet";
import { toast } from "@/components/toast";
import { activityDays, canChangeDay, previewText, showsAsChanged, type ActivityRow, type DayChange } from "@/lib/activity";
import type { Checkin, Me, PactBundle } from "@/lib/data";
import { addDays, diffDays, formatDay, todayIn, type Day } from "@/lib/dates";
import { FEELS, formatValue, type Feel } from "@/lib/measure";
import { limitOn } from "@/lib/streak";
import { logAvatarTap } from "@/lib/track";
import { firstName } from "@/lib/view";
import { EditSheet, EntryFields } from "./entry";

/** day groups shown at first, and how many more "Show earlier days" adds */
const FIRST_DAYS = 7;
const MORE_DAYS = 14;
const HINT_KEY = "doit:hold-hint";

type Open = { row: ActivityRow; rect: DOMRect };
type SheetFor = { kind: "today"; c: Checkin } | { kind: "day"; day: Day };

/**
 * Everything that happened, day by day: check-ins, and "I gave in" on break pacts. A day with nothing logged has no row.
 * Hold one of your own rows to change it (a menu first, so a stray hold never lands in a form).
 */
export function Activity({ b, me }: { b: PactBundle; me: Me }) {
  const days = useMemo(
    () => activityDays({ kind: b.pact.kind, checkins: b.checkins, misses: b.misses, changes: b.changes, today: b.today }),
    [b.pact.kind, b.checkins, b.misses, b.changes, b.today],
  );
  const [count, setCount] = useState(FIRST_DAYS);
  const [open, setOpen] = useState<Open | null>(null);
  const [showBefore, setShowBefore] = useState(false);
  const [sheet, setSheet] = useState<SheetFor | null>(null);
  const router = useRouter();
  const hintSeen = useSyncExternalStore(
    subscribeHint,
    () => readHint(),
    () => true,
  );

  const canHold = (row: ActivityRow) => holdable(b, me.id, row);
  const shown = days.slice(0, count);
  const anyMine = shown.some((d) => d.rows.some(canHold));
  if (!days.length) return null;

  function hold(row: ActivityRow, el: HTMLElement) {
    setShowBefore(false);
    setOpen({ row, rect: el.getBoundingClientRect() });
    if (!hintSeen) writeHint();
  }
  const close = () => setOpen(null);

  function change() {
    if (!open) return;
    const { row } = open;
    setOpen(null);
    if (row.type === "checkin" && row.day === b.today) setSheet({ kind: "today", c: row.checkin as Checkin });
    else setSheet({ kind: "day", day: row.day });
  }

  // today's "I gave in" isn't over yet: it can only be taken back, like Undo on a yes
  async function takeBack() {
    setOpen(null);
    const res = await takeBackMiss(b.pact.id);
    if (!res.ok) return toast(res.error, "error");
    toast("Taken back");
    router.refresh();
  }

  return (
    <section className="rounded-[24px] bg-paper p-2">
      <h2 className="px-3 pt-3 pb-1 text-[17px] font-extrabold">Activity</h2>
      {anyMine && !hintSeen && <p className="px-3 text-[13px] text-ink-3">Hold any of your days to change it.</p>}
      {shown.map((d) => (
        <div key={d.day}>
          <h3 className="px-3 pt-3 pb-0.5 text-[13px] font-semibold text-ink-3">{dayHeading(d.day, b)}</h3>
          <ul>
            {d.rows.map((row) => (
              <Row key={row.key} b={b} me={me} row={row} holdable={canHold(row)} onHold={(el) => hold(row, el)} />
            ))}
          </ul>
        </div>
      ))}
      {days.length > count && (
        <button onClick={() => setCount((n) => n + MORE_DAYS)} className="mt-1 h-12 w-full rounded-2xl text-[15px] font-extrabold text-[var(--pact-deep)]">
          Show earlier days
        </button>
      )}

      <LiftMenu anchor={open?.rect ?? null} onClose={close} preview={open && <RowBody b={b} me={me} row={open.row} />}>
        {open && (
          <>
            {isTodaysMiss(b, open.row) ? (
              <MenuItem title="Take it back" sub="Today goes back to unanswered." onClick={takeBack} />
            ) : (
              <MenuItem title={`Change ${dayWord(open.row.day, b)}`} sub={`Now: ${rowText(b, open.row)}`} onClick={change} />
            )}
            {open.row.change &&
              (showBefore ? (
                <p className="border-t border-line px-3 py-2.5 text-[14px] leading-snug text-ink-2">
                  Before: <b className="text-ink">{beforeText(b, open.row.change)}</b>. You changed it {changedOn(b, open.row.change)}.
                </p>
              ) : (
                <div className="border-t border-line pt-1">
                  <MenuItem title="What it said before" onClick={() => setShowBefore(true)} />
                </div>
              ))}
          </>
        )}
      </LiftMenu>

      {sheet?.kind === "today" && <EditSheet b={b} c={sheet.c} open onClose={() => setSheet(null)} />}
      {sheet?.kind === "day" && <DaySheet b={b} me={me.id} day={sheet.day} onClose={() => setSheet(null)} />}
    </section>
  );
}

// ───────────────────────── rows ─────────────────────────

function Row({ b, me, row, holdable, onHold }: { b: PactBundle; me: Me; row: ActivityRow; holdable: boolean; onHold: (el: HTMLElement) => void }) {
  const { holding, props } = useHold(onHold, holdable);
  const body = (extra?: ReactNode) => (
    <div
      {...props}
      aria-label={holdable ? `${rowLabel(b, me.id, row)}. Hold to change.` : undefined}
      className={`relative rounded-2xl ${holdable ? "cursor-pointer select-none outline-none [-webkit-touch-callout:none] focus-visible:ring-2 focus-visible:ring-[var(--pact)]" : ""}`}
    >
      {holdable && <HoldFill holding={holding} />}
      <RowBody b={b} me={me} row={row} extra={extra} />
    </div>
  );
  if (row.type === "checkin") {
    return (
      <HeartRow b={b} me={me} c={row.checkin as Checkin} className="">
        {(hearts) => body(hearts)}
      </HeartRow>
    );
  }
  return <li>{body()}</li>;
}

/** avatar, what happened, and that it was changed */
function RowBody({ b, me, row, extra }: { b: PactBundle; me: Me; row: ActivityRow; extra?: ReactNode }) {
  const member = b.allMembers.find((m) => m.user_id === row.user);
  const name = member?.name ?? "Former member";
  const c = row.type === "checkin" ? (row.checkin as Checkin) : null;
  const [before, setBefore] = useState(false);
  const { change } = row;

  return (
    <div className="relative flex gap-3 px-3 py-3">
      <Avatar id={row.user} name={name} src={member?.avatar_url} size={34} onTap={row.user === me.id ? undefined : () => logAvatarTap(b.pact.id, row.user)} />
      <div className="min-w-0 flex-1">
        <p className="text-[15px]">
          <b>{row.user === me.id ? "You" : firstName(name)}</b> <span className={row.type === "miss" && b.pact.kind === "break" ? "font-semibold text-ember" : "text-ink-2"}>{rowText(b, row)}</span>
        </p>
        {c?.note && <p className="mt-0.5 text-[15px] leading-snug break-words">{c.note}</p>}
        {change && (
          <button
            type="button"
            onClick={() => setBefore((x) => !x)}
            className="mt-1 block rounded-full bg-mist px-2 py-0.5 text-[12px] font-semibold text-ink-2"
            aria-expanded={before}
          >
            changed {changedOn(b, change)}
          </button>
        )}
        {change && before && <p className="mt-1 text-[13px] text-ink-2">Before: {beforeText(b, change)}</p>}
        {extra}
      </div>
    </div>
  );
}

/** what a row says after the name, for the row, its menu and screen readers */
function rowText(b: PactBundle, row: ActivityRow) {
  if (row.type === "miss") return missText(b);
  const { feel } = row.checkin as Checkin;
  return `${activityLine(row.checkin as Checkin, b)}${feel ? `, felt ${FEELS[feel - 1].label.toLowerCase()}` : ""}`;
}

const missText = (b: PactBundle) => (b.pact.kind === "break" ? "gave in" : "didn't do it");

/** "checked in", "did 5 km", plus how a check-in for an earlier day was logged */
function activityLine(c: Pick<Checkin, "value" | "created_at" | "day">, b: PactBundle) {
  const did = c.value !== null && b.pact.measure !== "none" ? formatValue(b.pact, c.value) : null;
  const late = todayIn(b.pact.timezone, new Date(c.created_at)) > c.day;
  if (b.pact.kind === "break") {
    const limit = limitOn(b.pact, c.day);
    const over = limit !== null && c.value !== null && c.value > limit ? ", over the limit" : "";
    const answered = todayIn(b.pact.timezone, new Date(c.created_at));
    const when = answered === addDays(c.day, 1) ? ", answered the next day" : late ? ", answered later" : "";
    return `${did ? `had ${did}` : "stayed off it"}${over}${when}`;
  }
  if (late) return did ? `did ${did}, logged late` : "checked in late";
  return did ? `did ${did}` : "checked in";
}

function beforeText(b: PactBundle, ch: DayChange) {
  const isBreak = b.pact.kind === "break";
  if (ch.before === "did") {
    const v = ch.before_value !== null && b.pact.measure !== "none" ? formatValue(b.pact, ch.before_value) : null;
    return isBreak ? (v ? `had ${v}` : "stayed off it") : v ? `did ${v}` : "checked in";
  }
  if (ch.before === "missed") return missText(b);
  return isBreak ? "no answer" : "not logged";
}

/** when a change was made, on the pact's calendar: "today", "yesterday", "on Tue", or "on 3 Nov" further back */
function changedOn(b: PactBundle, ch: DayChange) {
  const d = todayIn(b.pact.timezone, new Date(ch.created_at));
  if (d === b.today) return "today";
  if (d === b.yesterday) return "yesterday";
  return `on ${diffDays(d, b.today) < 7 ? formatDay(d, { weekday: "short" }) : formatDay(d, { day: "numeric", month: "short" })}`;
}

function dayHeading(d: Day, b: PactBundle) {
  return d === b.today ? "Today" : d === b.yesterday ? "Yesterday" : formatDay(d);
}

/** "yesterday", "Monday" this past week, "Mon 3 Nov" before that */
function dayWord(d: Day, b: PactBundle) {
  if (d === b.today) return "today";
  if (d === b.yesterday) return "yesterday";
  return diffDays(d, b.today) < 7 ? formatDay(d, { weekday: "long" }) : formatDay(d);
}

/** the row as plain words, for screen readers */
function rowLabel(b: PactBundle, me: string, row: ActivityRow) {
  return `${row.user === me ? "You" : firstName(b.allMembers.find((m) => m.user_id === row.user)?.name ?? "Someone")} ${rowText(b, row)}`;
}

/** your own rows you can change: today's answer, and any day of the round that's over */
function holdable(b: PactBundle, me: string, row: ActivityRow) {
  if (row.user !== me) return false;
  if (row.type === "checkin" && row.day === b.today) return true;
  if (isTodaysMiss(b, row)) return true;
  const member = b.members.find((m) => m.user_id === me);
  return canChangeDay(b.pact, member, row.day, b.today);
}

/** break pacts: "I gave in" about today */
function isTodaysMiss(b: PactBundle, row: ActivityRow) {
  return b.pact.kind === "break" && row.type === "miss" && row.day === b.today;
}

// ───────────────────────── change a day ─────────────────────────

/**
 * Change (or fill in) one of your days. In its own sheet, or inside another one (the log sheet's Earlier tab), where
 * `onBack` returns to the calendar.
 */
export function DaySheet({ b, me, day, onClose, onBack }: { b: PactBundle; me: string; day: Day; onClose: () => void; onBack?: () => void }) {
  const { pact } = b;
  const isBreak = pact.kind === "break";
  const amount = isBreak && pact.measure === "count";
  const existing = b.checkins.find((c) => c.user_id === me && c.day === day) ?? null;
  // what the day says now: did it, "I gave in" (or "I didn't do it"), or null with nothing logged
  const was = existing ? true : b.misses.some((m) => m.user_id === me && m.day === day) ? false : null;
  // with an amount to say, the number is the answer
  const [did, setDid] = useState<boolean | null>(amount ? true : was);
  // a new "I did it" starts from your last number, like checking in does
  const lastValue = b.checkins.find((c) => c.user_id === me && c.value !== null)?.value ?? pact.target ?? null;
  const startValue = existing ? existing.value : amount ? 0 : pact.measure !== "none" ? lastValue : null;
  const [value, setValue] = useState<number | null>(startValue);
  const [feel, setFeel] = useState<Feel | null>(existing?.feel ?? null);
  const [note, setNote] = useState(existing?.note ?? "");
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  const preview = did !== null ? previewText(b, me, [{ day, did, value: did ? value : null }]) : null;
  const reactions = existing && did === false ? b.hearts.filter((h) => h.checkin_id === existing.id).length : 0;
  const limit = limitOn(pact, day);

  const changed = did !== null && (did !== was || (did && (value !== startValue || feel !== (existing?.feel ?? null) || note.trim() !== (existing?.note ?? ""))));

  async function save() {
    if (did === null || busy) return;
    setBusy(true);
    const res = await setDay({
      pactId: pact.id,
      day,
      did,
      value: did ? value : null,
      note: did ? note.trim() || null : null,
      feel: did ? feel : null,
    });
    setBusy(false);
    if (!res.ok) return toast(res.error, "error");
    toast("Saved");
    onClose();
    router.refresh();
  }

  const title = day === b.yesterday ? `Yesterday, ${formatDay(day)}` : formatDay(day, { weekday: "long", day: "numeric", month: "short" });
  const yes = isBreak ? "I stayed off it" : "I did it";
  const no = isBreak ? "I gave in" : "I didn't do it";

  const body = (
    <>
      <p className={`${onBack ? "" : "-mt-3 "}mb-4 text-[15px] text-ink-3`}>
        {amount ? `How many ${pact.unit ?? ""} did you have?${limit !== null ? ` Your limit was ${formatValue(pact, limit)}.` : ""}` : isBreak ? "Did you stay off it?" : pact.title}
      </p>

      {amount ? (
        <div className="rounded-2xl bg-mist/60 p-2">
          <ValueInput t={pact} value={value} onChange={setValue} size="md" />
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-1 rounded-full bg-mist p-1" role="group" aria-label="Your answer">
          {[true, false].map((v) => (
            <button
              key={String(v)}
              type="button"
              aria-pressed={did === v}
              onClick={() => setDid(v)}
              className={`h-11 rounded-full text-[15px] font-extrabold transition-colors ${
                did === v ? (v || !isBreak ? "bg-ink text-white" : "bg-ember text-white") : "text-ink-2"
              }`}
            >
              {v ? yes : no}
            </button>
          ))}
        </div>
      )}

      {did && !isBreak && (
        <div className="mt-4">
          <EntryFields t={pact} value={value} setValue={setValue} feel={feel} setFeel={setFeel} note={note} setNote={setNote} />
        </div>
      )}

      {preview && <p className={`mt-4 rounded-2xl px-4 py-3 text-[15px] leading-snug ${preview.up ? "bg-mint/15" : "bg-mist"}`}>{preview.text}</p>}
      {reactions > 0 && <p className="mt-2 text-[14px] text-ink-3">The reactions on this check-in go with it.</p>}

      <button
        disabled={!changed || busy}
        onClick={save}
        className="mt-5 h-14 w-full rounded-2xl bg-ink text-[17px] font-extrabold text-white disabled:opacity-40"
      >
        {busy ? "Saving…" : "Save"}
      </button>
      {!(was === null && day === b.yesterday) && showsAsChanged(pact.kind, was === true, did) && <p className="mt-2 mb-2 text-center text-[13px] text-ink-3">Your partners see it as changed.</p>}
    </>
  );
  if (onBack) {
    return (
      <div>
        <div className="mb-2 flex items-center gap-1">
          <button type="button" onClick={onBack} aria-label="Back to your days" className="-ml-2 flex h-10 w-10 items-center justify-center rounded-full text-ink-2">
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden>
              <path d="M15 5 8 12l7 7" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <h3 className="text-[20px] font-extrabold">{title}</h3>
        </div>
        {body}
      </div>
    );
  }
  return (
    <Sheet open onClose={onClose} title={title}>
      {body}
    </Sheet>
  );
}

/** "Fri 13" (Intl puts the day number first) */
export function shortDay(d: Day) {
  return `${formatDay(d, { weekday: "short" })} ${formatDay(d, { day: "numeric" })}`;
}

// the hold hint shows until you've opened a row's menu once
const hintListeners = new Set<() => void>();
function subscribeHint(fn: () => void) {
  hintListeners.add(fn);
  return () => hintListeners.delete(fn);
}
function readHint() {
  try {
    return localStorage.getItem(HINT_KEY) === "1";
  } catch {
    return true;
  }
}
function writeHint() {
  try {
    localStorage.setItem(HINT_KEY, "1");
  } catch {}
  hintListeners.forEach((fn) => fn());
}
