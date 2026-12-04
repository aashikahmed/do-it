"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { cancelAnnouncement } from "../actions";

/** Takes back a scheduled announcement: tap, then tap again to confirm. */
export function CancelScheduled({ id }: { id: number }) {
  const router = useRouter();
  const [sure, setSure] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          if (!sure) return setSure(true);
          start(async () => {
            const r = await cancelAnnouncement(id).catch(() => ({ ok: false, error: "Couldn't reach the server" }));
            if (r.ok) router.refresh();
            else {
              setError(r.error ?? "Couldn't cancel it");
              setSure(false);
            }
          });
        }}
        className={`min-h-11 rounded-[14px] px-4 text-[15px] font-bold disabled:opacity-60 ${sure ? "bg-ember text-white" : "border border-line bg-paper text-ink hover:border-ember"}`}
      >
        {pending ? "Cancelling…" : sure ? "Yes, don't send it" : "Cancel"}
      </button>
      {sure && !pending && (
        <button type="button" onClick={() => setSure(false)} className="min-h-11 px-2 text-[15px] font-semibold text-ink-2 hover:text-ink">
          Keep it
        </button>
      )}
      {error && <span role="status" className="text-[14px] font-medium text-ember">{error}</span>}
    </div>
  );
}
