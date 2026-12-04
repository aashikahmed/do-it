import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sendPush } from "./push";

export interface AnnouncementToSend {
  id: number;
  title: string;
  body: string;
  url: string;
  image: string | null;
}

/**
 * Sends an announcement that is already claimed (its sent_at is set) to everyone with alerts on at this moment,
 * and records who it reached. Used by "Send to everyone" and by the hourly cron for scheduled ones.
 */
export async function deliverAnnouncement(db: SupabaseClient, a: AnnouncementToSend) {
  const { data: subs, error } = await db.from("push_subscriptions").select("user_id");
  if (error) throw new Error(error.message);
  const people = [...new Set((subs ?? []).map((s) => s.user_id as string))];
  const res = people.length
    ? await sendPush(people, { title: a.title, body: a.body, url: a.url, image: a.image || undefined, tag: `announce-${a.id}`, announce: a.id })
    : { sent: 0, failed: 0 };
  await db.from("announcements").update({ people: people.length, sent: res.sent, failed: res.failed }).eq("id", a.id);
  return { people: people.length, ...res };
}

/**
 * For the cron: sends every scheduled announcement whose time has come. Each row is claimed first (sent_at set
 * only where it's still null), so overlapping runs never send one twice.
 */
export async function sendDueAnnouncements(db: SupabaseClient, now: Date) {
  const { data: due, error } = await db.from("announcements").select("id").is("sent_at", null).lte("send_at", now.toISOString()).order("send_at");
  if (error) throw new Error(error.message);
  let sent = 0;
  let failed = 0;
  for (const { id } of due ?? []) {
    const { data: claimed } = await db
      .from("announcements")
      .update({ sent_at: now.toISOString() })
      .eq("id", id)
      .is("sent_at", null)
      .select("id,title,body,url,image")
      .maybeSingle();
    if (!claimed) continue;
    const res = await deliverAnnouncement(db, claimed as AnnouncementToSend);
    sent += res.sent;
    failed += res.failed;
  }
  return { sent, failed };
}
