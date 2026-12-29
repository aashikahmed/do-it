"use client";

import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { useState } from "react";
import { badgeLine, hasShelf, type BadgesModel } from "@/lib/badges";
import { formatDay, type Day } from "@/lib/dates";
import { Sheet } from "./sheet";

/** Badges: one for each milestone in good days, on a shelf of their own under the days (never on a day). */

const INK = "#10143A";
const SUN = "#FFC23D";
/** bronze, silver, gold, jade, ruby, sapphire */
const metal = (m: number) => (m <= 3 ? "#E59A66" : m <= 14 ? "#DDE0EE" : m <= 30 ? SUN : m <= 50 ? "#7CF0C5" : m <= 75 ? "#FF8FB1" : "#B9C4FF");

/**
 * One badge, drawn for an ink panel or (`light`) a white one. `progress` puts a ring round one that isn't earned yet.
 * Always decoration: whoever draws it says in words what it is.
 */
export function Medal({ m, earned, progress, light = false, size = 38 }: { m: number | "finish"; earned: boolean; progress?: number; light?: boolean; size?: number }) {
  const line = light ? INK : "#fff";
  const ringed = !earned && progress !== undefined;
  const R = 18.2;
  const around = 2 * Math.PI * R;
  const px = String(m).length > 2 ? 11.5 : 15;
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} className="block shrink-0" aria-hidden>
      {earned ? (
        <>
          <circle cx={20} cy={21.5} r={17} fill="#000" fillOpacity={0.25} />
          <circle cx={20} cy={20} r={17} fill={m === "finish" ? SUN : metal(m)} stroke={light ? INK : undefined} strokeWidth={light ? 1.2 : undefined} />
          <circle cx={20} cy={20} r={14} fill="none" stroke={INK} strokeOpacity={0.24} strokeWidth={2} strokeDasharray="1 2" />
        </>
      ) : (
        <circle cx={20} cy={20} r={ringed ? 14 : 17} fill="none" stroke={line} strokeOpacity={0.45} strokeDasharray="3 3" />
      )}
      {ringed && (
        <>
          <circle cx={20} cy={20} r={R} fill="none" stroke={line} strokeOpacity={0.15} strokeWidth={3} />
          {progress > 0 && (
            <circle cx={20} cy={20} r={R} fill="none" stroke={light ? "#e09a00" : SUN} strokeWidth={3} strokeLinecap="round" strokeDasharray={`${(progress * around).toFixed(1)} ${around.toFixed(1)}`} transform="rotate(-90 20 20)" />
          )}
        </>
      )}
      {m === "finish" ? (
        <path d="M20 11Q20 20 29 20Q20 20 20 29Q20 20 11 20Q20 20 20 11Z" fill={earned ? INK : line} fillOpacity={earned ? 1 : 0.5} />
      ) : (
        <text x={20} y={20 + px * 0.36} textAnchor="middle" fill={earned ? INK : line} fillOpacity={earned ? 1 : 0.75} style={{ fontWeight: 800, fontSize: `${px}px`, fontFamily: "var(--font-sans)", fontVariantNumeric: "tabular-nums" }}>
          {m}
        </text>
      )}
    </svg>
  );
}

/**
 * The shelf, on an ink panel: the last four badges earned and the next one filling up. Tapping it opens them all.
 * `arriving` is a badge still having its full-screen moment: it drops onto the shelf once that's over.
 */
export function BadgeShelf({ model, arriving, className = "" }: { model: BadgesModel; arriving: number | null; className?: string }) {
  const [open, setOpen] = useState(false);
  if (!hasShelf(model)) return null;
  const landed = arriving === null ? model.earned : model.earned.filter((b) => b.m < arriving);
  const next = arriving === null ? model.next : { m: arriving, progress: 1 };
  const line = badgeLine(model);
  // once it's over, the finish has its own place at the end of the shelf
  const finish = !next && model.finish;
  return (
    <div className={className}>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={`${line}. See all your badges.`}
        onClick={() => setOpen(true)}
        className="block min-h-11 w-full rounded-[14px] text-left focus-visible:outline-sun!"
      >
        <span className="flex items-center gap-2">
          <MotionConfig reducedMotion="user">
            <AnimatePresence initial={false} mode="popLayout">
              {landed.slice(-4).map((b) => (
                <motion.span key={b.m} initial={{ scale: 0.2, y: -26, opacity: 0 }} animate={{ scale: 1, y: 0, opacity: 1 }} transition={{ type: "spring", stiffness: 380, damping: 18 }}>
                  <Medal m={b.m} earned />
                </motion.span>
              ))}
            </AnimatePresence>
          </MotionConfig>
          {next && <Medal m={next.m} earned={false} progress={next.progress} />}
          {finish && <Medal m="finish" earned={!!finish.on} />}
          <svg viewBox="0 0 24 24" width="20" height="20" className="ml-auto shrink-0 opacity-60" aria-hidden>
            <path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        <span className="mt-2 block text-[15px] leading-snug font-extrabold">{line}</span>
      </button>
      <BadgesSheet model={model} open={open} onClose={() => setOpen(false)} />
    </div>
  );
}

const short = (d: Day) => formatDay(d, { day: "numeric", month: "short" });

/** Every badge, with the day each was earned. */
function BadgesSheet({ model, open, onClose }: { model: BadgesModel; open: boolean; onClose: () => void }) {
  const { all, next, finish } = model;
  const bonus = all.some((b) => b.bonus);
  return (
    <Sheet open={open} onClose={onClose} title="Your badges">
      <p className="-mt-2 text-[15px] leading-snug text-ink-2">
        You get one each time your good days reach a new number, and it&apos;s yours to keep.
        {bonus && " Bonus ones are past what the pact asks for."}
      </p>
      <ul className="mt-5 grid grid-cols-4 gap-x-1.5 gap-y-4 pb-4 text-center text-[13px] leading-tight font-bold">
        {all.map((b) => {
          const isNext = next?.m === b.m;
          return (
            <li key={b.m} className="flex flex-col items-center gap-1.5">
              <Medal m={b.m} earned={b.on !== null} progress={isNext ? next.progress : undefined} light size={54} />
              <span className="sr-only">
                {b.m}-day badge{b.on ? ", earned" : isNext ? "" : ", not earned yet"}
              </span>
              {b.on ? <span>{short(b.on)}</span> : isNext ? <span>{next.need} to go</span> : null}
              {b.bonus && <span className="text-ink-2">Bonus</span>}
            </li>
          );
        })}
        {finish && (
          <li className="flex flex-col items-center gap-1.5">
            <Medal m="finish" earned={!!finish.on} light size={54} />
            <span className="sr-only">Finish badge{finish.on ? ", earned" : ", not earned yet"}</span>
            {finish.on && <span>{short(finish.on)}</span>}
            <span className="text-ink-2">Finish</span>
          </li>
        )}
      </ul>
    </Sheet>
  );
}

/** The home card's version: only the next badge, or what they ended up with. */
export function BadgeLine({ model }: { model: BadgesModel }) {
  if (!hasShelf(model)) return null;
  const { next, finish, earned } = model;
  return (
    <p className="mt-2.5 flex items-center gap-2.5 text-[14px] leading-snug font-bold">
      {next ? <Medal m={next.m} earned={false} progress={next.progress} light size={34} /> : finish ? <Medal m="finish" earned={!!finish.on} light size={34} /> : <Medal m={earned[earned.length - 1].m} earned light size={34} />}
      {badgeLine(model)}
    </p>
  );
}
