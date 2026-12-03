"use client";

import { useEffect } from "react";
import { logView, type ViewEvent } from "@/lib/track";

/** Drop into a page to count a visit (see logView). Renders nothing, so static pages stay static. */
export function TrackView({ name, idea }: { name: ViewEvent; idea?: string }) {
  useEffect(() => {
    void logView(name, idea).catch(() => {});
  }, [name, idea]);
  return null;
}
