"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ANNOUNCE_LIMITS } from "@/lib/announce";
import { sendAnnouncement, sendAnnouncementTest, type AnnounceInput, type AnnounceResult } from "../actions";
import { Card } from "../ui";

type Audience = { people: number; devices: number; apple: number; other: number };

const EMPTY: AnnounceInput = { title: "", body: "", url: "/explore", image: "" };
const field = "w-full rounded-[14px] border border-line bg-paper px-3.5 py-3 text-[16px] font-medium text-ink outline-none focus:border-blue";
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function said(r: AnnounceResult, toMe: boolean) {
  if (!r.ok) return r.error;
  if (!r.sent) return r.failed ? "Every device failed. Check the server logs." : "No device took it. Turn alerts off and on again.";
  const where = toMe ? plural(r.sent, "device") + " of yours" : `${plural(r.sent, "device")} (${plural(r.people, "person", "people")})`;
  return `Sent to ${where}${r.failed ? `, ${r.failed} failed` : ""}.`;
}

export function AnnounceForm({ audience, myDevices }: { audience: Audience; myDevices: number }) {
  const router = useRouter();
  const [a, setA] = useState<AnnounceInput>(EMPTY);
  const [tested, setTested] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [status, setStatus] = useState<{ text: string; good: boolean } | null>(null);
  const [badImage, setBadImage] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const key = JSON.stringify([a.title.trim(), a.body.trim(), a.url.trim(), a.image.trim()]);
  const ready = tested === key;
  const filled = a.title.trim() && a.body.trim() && a.url.trim();
  const image = a.image.trim();
  const showImage = image.startsWith("/") && badImage !== image;
  const set = (k: keyof AnnounceInput) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setA((p) => ({ ...p, [k]: e.target.value }));
    setConfirming(false);
    setStatus(null);
  };

  const test = () =>
    start(async () => {
      setStatus(null);
      const r = await sendAnnouncementTest(a).catch((): AnnounceResult => ({ ok: false, error: "Couldn't reach the server" }));
      if (r.ok && r.sent) setTested(key);
      setStatus({ text: r.ok && r.sent ? `${said(r, true)} Check it looks right, then send it to everyone.` : said(r, true), good: r.ok && r.sent > 0 });
    });

  const send = () =>
    start(async () => {
      setStatus(null);
      const r = await sendAnnouncement(a).catch((): AnnounceResult => ({ ok: false, error: "Couldn't reach the server" }));
      setConfirming(false);
      setStatus({ text: said(r, false), good: r.ok && r.sent > 0 });
      if (r.ok) {
        setA(EMPTY);
        setTested(null);
        router.refresh();
      }
    });

  return (
    <div className="grid items-start gap-4 [grid-template-columns:repeat(auto-fit,minmax(340px,1fr))]">
      <Card className="flex flex-col gap-4">
        <h2 className="text-[18px] font-bold">Write it</h2>
        <Field label="Title" count={a.title.length} max={ANNOUNCE_LIMITS.title}>
          <input className={field} value={a.title} onChange={set("title")} maxLength={ANNOUNCE_LIMITS.title} placeholder="Something new in Do it." />
        </Field>
        <Field label="Text" count={a.body.length} max={ANNOUNCE_LIMITS.body}>
          <textarea className={`${field} min-h-[104px] resize-y`} value={a.body} onChange={set("body")} maxLength={ANNOUNCE_LIMITS.body} />
        </Field>
        <Field label="Opens" hint="A page in the app. Tapping the notification goes straight there.">
          <input className={field} value={a.url} onChange={set("url")} placeholder="/explore" spellCheck={false} />
        </Field>
        <Field label="Picture" hint="Optional. A wide image (2:1) from the app's public/announce folder.">
          <input className={field} value={a.image} onChange={set("image")} placeholder="/announce/picture.jpg" spellCheck={false} />
          {image && badImage === image && <p className="mt-1.5 text-[14px] font-semibold text-ember">Can&rsquo;t find that picture.</p>}
        </Field>
      </Card>

      <Card className="flex flex-col gap-4">
        <h2 className="text-[18px] font-bold">How it looks</h2>
        <Preview label="iPhone and Mac" note="Apple doesn't show pictures, so the words do all the work.">
          <div className="flex gap-3 rounded-[22px] bg-[#e9e9ee]/90 p-3.5 shadow-sm">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icons/192" alt="" className="size-[38px] shrink-0 rounded-[9px]" />
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-2">
                <p className="truncate text-[15px] font-semibold text-black">{a.title || "Title"}</p>
                <span className="shrink-0 text-[13px] text-black/45">now</span>
              </div>
              <p className="line-clamp-4 text-[15px] leading-snug text-black/85">{a.body || "Text"}</p>
            </div>
          </div>
        </Preview>
        <Preview
          label="Android (Chrome)"
          note={showImage ? "With a picture, Android keeps the text to one line, so the picture should say it too." : "Add a picture and it shows here, under the text."}
        >
          <div className="overflow-hidden rounded-[22px] bg-white p-3.5 shadow-sm">
            <p className="flex items-center gap-1.5 text-[12px] text-black/55">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/icons/192" alt="" className="size-4 rounded-full" />
              Chrome · doit.launchit.ae · now
            </p>
            <p className="mt-1.5 truncate text-[15px] font-semibold text-black">{a.title || "Title"}</p>
            <p className={`text-[14px] leading-snug text-black/70 ${showImage ? "truncate" : "line-clamp-3"}`}>{a.body || "Text"}</p>
            {showImage && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={image} alt="" onError={() => setBadImage(image)} className="mt-2.5 aspect-[2/1] w-full rounded-[12px] object-cover" />
            )}
          </div>
        </Preview>
        <p className="text-[14px] text-ink-2">
          Goes to {plural(audience.people, "person", "people")} on {plural(audience.devices, "device")}: {audience.apple} Apple, {audience.other} other.
        </p>

        <div className="flex flex-wrap items-center gap-2.5 border-t border-mist pt-4">
          {myDevices === 0 ? (
            <p className="text-[14px] text-ink-2">Turn on alerts in the app (You, then Alerts) so you can test it on your phone first.</p>
          ) : (
            <button
              type="button"
              disabled={pending || !filled}
              onClick={test}
              className={`min-h-11 rounded-[14px] px-[18px] text-[15px] font-bold disabled:opacity-50 ${
                ready ? "border border-line bg-paper text-ink hover:border-blue" : "bg-blue text-white hover:bg-blue-deep"
              }`}
            >
              {pending && !confirming ? "Sending…" : ready ? "Send me another test" : "Send it to me first"}
            </button>
          )}
          {!confirming ? (
            <button
              type="button"
              disabled={pending || !ready}
              onClick={() => setConfirming(true)}
              className="min-h-11 rounded-[14px] bg-ink px-[18px] text-[15px] font-bold text-white hover:bg-black disabled:opacity-40"
            >
              Send to everyone
            </button>
          ) : (
            <>
              <button type="button" disabled={pending} onClick={send} className="min-h-11 rounded-[14px] bg-ember px-[18px] text-[15px] font-bold text-white disabled:opacity-60">
                {pending ? "Sending…" : `Yes, send to ${plural(audience.people, "person", "people")}`}
              </button>
              <button type="button" disabled={pending} onClick={() => setConfirming(false)} className="min-h-11 px-3 text-[15px] font-semibold text-ink-2 hover:text-ink">
                Cancel
              </button>
            </>
          )}
        </div>
        <p role="status" className={`-mt-1 text-[14px] font-medium ${status ? (status.good ? "text-ink" : "text-ember") : "text-ink-3"}`}>
          {status?.text ?? (filled && !ready ? "Send it to yourself first. Changing anything means testing again." : "")}
        </p>
      </Card>
    </div>
  );
}

function Field({ label, hint, count, max, children }: { label: string; hint?: string; count?: number; max?: number; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 flex items-baseline justify-between text-[14px] font-semibold text-ink-2">
        {label}
        {max !== undefined && <span className={`tnum text-[13px] ${count! > max * 0.9 ? "text-ember" : "text-ink-3"}`}>{`${count}/${max}`}</span>}
      </span>
      {children}
      {hint && <span className="mt-1.5 block text-[13px] text-ink-3">{hint}</span>}
    </label>
  );
}

function Preview({ label, note, children }: { label: string; note: string; children: React.ReactNode }) {
  return (
    <div className="rounded-[20px] bg-gradient-to-b from-[#c9cfe6] to-[#e4e7f3] p-3">
      <p className="mb-2 px-1 text-[13px] font-bold text-ink-2">{label}</p>
      {children}
      <p className="mt-2 px-1 text-[12px] text-ink-2">{note}</p>
    </div>
  );
}
