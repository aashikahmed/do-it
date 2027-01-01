import { useEffect } from "react";

/**
 * Keeps the page behind a sheet or overlay from scrolling. Sheets open on top of each other and don't always close in
 * the reverse order, so they share one count: the first one locks, the last one to go puts back what was there.
 * Anything that covers the page uses this, and nothing else sets the body's overflow.
 */
let open = 0;
let was = "";

/** returns the way to let go; calling that again does nothing */
export function lockPage() {
  const { style } = document.body;
  if (open++ === 0) {
    was = style.overflow;
    style.overflow = "hidden";
  }
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    if (--open === 0) style.overflow = was;
  };
}

export function usePageLock(on = true) {
  useEffect(() => (on ? lockPage() : undefined), [on]);
}
