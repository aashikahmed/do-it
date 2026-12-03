"use server";

import { z } from "zod";
import { getAdmin } from "@/lib/admin";
import { ANNOUNCE_LIMITS } from "@/lib/announce";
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
export type AnnounceResult = { ok: true; sent: number; failed: number; people: number } | { ok: false; error: string };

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

/** The announcement, to everyone with alerts on. Stored first, so its id rides along and taps can be counted. */
export async function sendAnnouncement(input: AnnounceInput): Promise<AnnounceResult> {
  const admin = await getAdmin();
  if (!admin) return { ok: false, error: "Not found" };
  const p = parseAnnounce(input);
  if (!p.ok) return p;
  const db = createAdminClient();

  // a second tap, or a second tab: the same words within the hour don't go out twice
  const hourAgo = new Date(Date.now() - 3_600_000).toISOString();
  const { data: dup } = await db.from("announcements").select("id").eq("title", p.data.title).eq("body", p.data.body).gte("created_at", hourAgo).limit(1);
  if (dup?.length) return { ok: false, error: "This one already went out in the last hour" };

  const { data: subs, error: subsErr } = await db.from("push_subscriptions").select("user_id");
  if (subsErr) return { ok: false, error: subsErr.message };
  const people = [...new Set((subs ?? []).map((s) => s.user_id as string))];
  if (!people.length) return { ok: false, error: "Nobody has alerts on" };

  const { data: row, error } = await db
    .from("announcements")
    .insert({ title: p.data.title, body: p.data.body, url: p.data.url, image: p.data.image || null, sent_by: admin.userId, people: people.length })
    .select("id")
    .single();
  if (error || !row) return { ok: false, error: error?.message ?? "Couldn't save it" };

  const res = await sendPush(people, payload(p.data, { tag: `announce-${row.id}`, announce: row.id as number }));
  await db.from("announcements").update({ sent: res.sent, failed: res.failed }).eq("id", row.id);
  return { ok: true, people: people.length, ...res };
}
