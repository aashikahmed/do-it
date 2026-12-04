"use server";

import { z } from "zod";
import { getAdmin } from "@/lib/admin";
import { ANNOUNCE_LIMITS } from "@/lib/announce";
import { deliverAnnouncement, type AnnouncementToSend } from "@/lib/announce-send";
import { sendPush, type PushPayload } from "@/lib/push";
import { createAdminClient } from "@/lib/supabase/admin";

export type TestPushResult = { ok: true; sent: number; failed: number } | { ok: false; error: string };

/** Sends a push to the admin's own devices. Checks the caller itself: a server action is a public endpoint. */
export async function sendAdminTestPush(): Promise<TestPushResult> {
  const admin = await getAdmin();
  if (!admin) return { ok: false, error: "Not found" };
  const res = await sendPush([admin.userId], {
    title: "Test from admin",
    body: "Push works on this device.",
    url: "/admin/health",
    tag: "admin-test",
  });
  return { ok: true, ...res };
}

export type AnnounceInput = { title: string; body: string; url: string; image: string };
export type AnnounceResult = { ok: true; sent: number; failed: number; people: number; scheduledFor?: string } | { ok: false; error: string };

/** a path on this site: "/explore", never "//elsewhere" */
const sitePath = z.string().trim().regex(/^\/(?![/\\])[^\s]*$/, "Links go to a page in the app, like /explore");
const announceInput = z.object({
  title: z.string().trim().min(1, "Give it a title").max(ANNOUNCE_LIMITS.title, "The title is too long"),
  body: z.string().trim().min(1, "Write the text").max(ANNOUNCE_LIMITS.body, "The text is too long"),
  url: sitePath,
  image: z.union([z.literal(""), sitePath.regex(/\.(png|jpe?g|webp)$/i, "The picture is a .png, .jpg or .webp in the app, like /announce/2027.jpg")]),
});

function parseAnnounce(input: AnnounceInput) {
  const r = announceInput.safeParse(input);
  return r.success ? { ok: true as const, data: r.data } : { ok: false as const, error: r.error.issues[0]?.message ?? "Check the fields" };
}

const payload = (a: z.infer<typeof announceInput>, extra: Pick<PushPayload, "tag" | "announce">): PushPayload => ({
  title: a.title,
  body: a.body,
  url: a.url,
  image: a.image || undefined,
  ...extra,
});

/** The announcement, to the admin's own devices only. Not stored, and taps aren't counted. */
export async function sendAnnouncementTest(input: AnnounceInput): Promise<AnnounceResult> {
  const admin = await getAdmin();
  if (!admin) return { ok: false, error: "Not found" };
  const p = parseAnnounce(input);
  if (!p.ok) return p;
  const res = await sendPush([admin.userId], payload(p.data, { tag: "announce-test" }));
  return { ok: true, people: 1, ...res };
}

/**
 * The announcement, to everyone with alerts on: now, or at `sendAt` (ISO), when the hourly cron sends it. Stored
 * first either way, so its id rides along and taps can be counted.
 */
export async function sendAnnouncement(input: AnnounceInput, sendAt?: string): Promise<AnnounceResult> {
  const admin = await getAdmin();
  if (!admin) return { ok: false, error: "Not found" };
  const p = parseAnnounce(input);
  if (!p.ok) return p;
  let later: Date | null = null;
  if (sendAt !== undefined) {
    later = new Date(sendAt);
    const ms = later.getTime() - Date.now();
    if (Number.isNaN(ms) || ms < 60_000) return { ok: false, error: "Pick a time that's still ahead" };
    if (ms > 30 * 86_400_000) return { ok: false, error: "Schedule it within the next 30 days" };
  }
  const db = createAdminClient();

  // a second tap, or a second tab: the same words don't go out twice within the hour, or while one is waiting
  const hourAgo = new Date(Date.now() - 3_600_000).toISOString();
  const { data: dup } = await db
    .from("announcements")
    .select("id,sent_at")
    .eq("title", p.data.title)
    .eq("body", p.data.body)
    .or(`created_at.gte.${hourAgo},sent_at.is.null`)
    .limit(1);
  if (dup?.length) return { ok: false, error: dup[0].sent_at ? "This one already went out in the last hour" : "This one is already scheduled" };

  const { count } = await db.from("push_subscriptions").select("user_id", { count: "exact", head: true });
  if (!later && !count) return { ok: false, error: "Nobody has alerts on" };

  const { data: row, error } = await db
    .from("announcements")
    .insert({
      title: p.data.title,
      body: p.data.body,
      url: p.data.url,
      image: p.data.image || null,
      sent_by: admin.userId,
      send_at: later?.toISOString() ?? null,
      sent_at: later ? null : new Date().toISOString(),
    })
    .select("id,title,body,url,image")
    .single();
  if (error || !row) return { ok: false, error: error?.message ?? "Couldn't save it" };
  if (later) return { ok: true, people: 0, sent: 0, failed: 0, scheduledFor: later.toISOString() };

  const res = await deliverAnnouncement(db, row as AnnouncementToSend);
  return { ok: true, ...res };
}

/** Takes back a scheduled announcement that hasn't gone out yet. */
export async function cancelAnnouncement(id: number): Promise<{ ok: boolean; error?: string }> {
  const admin = await getAdmin();
  if (!admin) return { ok: false, error: "Not found" };
  if (!Number.isSafeInteger(id) || id < 1) return { ok: false, error: "Not found" };
  const db = createAdminClient();
  const { data } = await db.from("announcements").delete().eq("id", id).is("sent_at", null).select("id");
  return data?.length ? { ok: true } : { ok: false, error: "It has already gone out" };
}
