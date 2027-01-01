"use client";

import { AnimatePresence, motion, MotionConfig, useReducedMotion } from "motion/react";
import { useEffect, useRef } from "react";
import { Medal } from "./badges";

/**
 * A one-shot celebration: links fly out from the center, then a big message lands. A new `id` plays the next one.
 * With a `badge` it stays until it's closed.
 */
export function Burst({ id, show, title, subtitle, badge, onDone }: { id: number; show: boolean; title: string; subtitle?: string; badge?: number; onDone: () => void }) {
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  useEffect(() => {
    if (!show || badge) return;
    const t = setTimeout(() => done.current(), 1900);
    return () => clearTimeout(t);
  }, [show, id, badge]);
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!show || !badge) return;
    const before = document.activeElement;
    close.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") done.current();
      // the button is the only thing to land on until it's closed
      if (e.key === "Tab") e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      if (before instanceof HTMLElement) before.focus({ preventScroll: true });
    };
  }, [show, id, badge]);
  const still = useReducedMotion();
  const bits = Array.from({ length: 18 }, (_, i) => {
    const angle = (i / 18) * Math.PI * 2 + (i % 2) * 0.17;
    const dist = 120 + (i % 3) * 46;
    return { x: Math.cos(angle) * dist, y: Math.sin(angle) * dist, r: (i * 47) % 180, color: ["#ffc23d", "#ffffff", "#8fd3ff", "#ff5b3a"][i % 4] };
  });
  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence>
        {show && (
          <motion.div
            key={id}
            // solid pact color first; the translucent mix overrides it where supported (iOS 16.2+)
            className={`fixed inset-0 z-[90] mx-auto flex max-w-[440px] items-center justify-center ${badge ? "bg-ink text-white" : "bg-[var(--pact)] text-[var(--pact-ink)]"}`}
            style={badge ? undefined : { background: "color-mix(in srgb, var(--pact) 94%, transparent)" }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.25 } }}
            onClick={onDone}
            {...(badge ? { role: "dialog", "aria-modal": true, "aria-label": `${title}. ${subtitle ?? ""}` } : { role: "status" })}
          >
            {!still &&
              bits.map((b, i) => (
                <motion.svg
                  key={i}
                  viewBox="0 0 40 26"
                  width="30"
                  height="20"
                  className="absolute"
                  initial={{ x: 0, y: 0, scale: 0.2, rotate: 0, opacity: 1 }}
                  animate={{ x: b.x, y: b.y, scale: 1, rotate: b.r, opacity: 0 }}
                  transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1] }}
                >
                  <ellipse cx="20" cy="13" rx="17" ry="10" fill="none" stroke={b.color} strokeWidth="5" />
                </motion.svg>
              ))}
            <motion.div
              className="relative px-8 text-center"
              initial={{ scale: 0.6, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: "spring", stiffness: 380, damping: 18, delay: 0.08 }}
            >
              {badge && (
                <div className="mb-6 flex justify-center">
                  <Medal m={badge} earned size={148} />
                </div>
              )}
              <p className={`display font-extrabold ${badge ? "text-[52px]" : "text-[64px]"}`}>{title}</p>
              {subtitle && <p className="mt-3 text-[18px] font-semibold opacity-85">{subtitle}</p>}
              {badge && (
                <button ref={close} type="button" className="mt-8 h-14 min-w-[180px] rounded-2xl bg-white px-8 text-[17px] font-extrabold text-ink focus-visible:outline-sun!">
                  Nice
                </button>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
}
