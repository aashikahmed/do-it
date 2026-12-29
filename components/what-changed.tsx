"use client";

import { useSyncExternalStore } from "react";

const KEY = "doit.gooddays.seen";
const listeners = new Set<() => void>();
/** for browsers that keep no storage: closed at least until the app is reopened */
let closed = false;

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

function seen() {
  try {
    return closed || localStorage.getItem(KEY) !== null;
  } catch {
    return closed;
  }
}

/**
 * Streaks and freezes became good days: said once per device, to people who knew the old number (lib/what-changed.ts).
 * Counts as seen until the browser has looked, so it never shows up for a moment for someone who closed it.
 */
export function WhatChanged() {
  const hidden = useSyncExternalStore(subscribe, seen, () => true);
  if (hidden) return null;
  const close = () => {
    closed = true;
    try {
      localStorage.setItem(KEY, "1");
    } catch {}
    listeners.forEach((l) => l());
  };
  return (
    <section className="rounded-[24px] bg-paper p-5">
      <h2 className="text-[19px] leading-tight font-extrabold">Now every good day counts</h2>
      <p className="mt-1.5 text-[15px] leading-snug text-ink-2">
        Streaks and freezes are gone. Your number now counts your own good days, and a day you miss never takes one away. It may look different today, because the old number was a streak you all shared.
      </p>
      <button onClick={close} className="mt-4 h-12 rounded-full bg-ink px-5 text-[16px] font-extrabold text-white">
        Got it
      </button>
    </section>
  );
}
