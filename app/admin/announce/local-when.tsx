"use client";

import { useSyncExternalStore } from "react";

const never = () => () => {};

/** A time on this device's clock, the one "Send later" was picked in. Rendered in the browser only. */
export function LocalWhen({ iso }: { iso: string }) {
  const text = useSyncExternalStore(
    never,
    () =>
      `${new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso))} (${
        Intl.DateTimeFormat().resolvedOptions().timeZone
      })`,
    () => "",
  );
  return <>{text}</>;
}
