import "server-only";
import { createAdminClient } from "./supabase/admin";
import { addDays, todayIn } from "./dates";
import { goodDaysState } from "./good-days";
import { sendPush } from "./push";
import { checkinMessages } from "./push-rules";
import { fetchAll, loadEarlier, type Pact } from "./data";
import { buildBefore } from "./rounds";
import { formatValue } from "./measure";
import { deadlineText, pactDeadline, tzFor } from "./reminders";

type MemberRow = { user_id: string; joined_on: string; left_on: string | null; profile?: unknown };

/** Fan-out after a check-in on a build pact: tell partners it's their turn, or that everyone is in. */
export async function notifyCheckin(pactId: string, actorId: string, day: string) {
  const admin = createAdminClient();

  // one notification per person per day, even if they undo and check in again
  const { data: claimed } = await admin
    .from("checkin_notify_log")
    .upsert({ pact_id: pactId, user_id: actorId, day, kind: "checkin" }, { onConflict: "pact_id,user_id,day,kind", ignoreDuplicates: true })
    .select("user_id");
  if (!claimed?.length) return;

  const [{ data: pact }, { data: members }, checkins, { data: misses }, earlier] = await Promise.all([
    admin.from("pacts").select("*").eq("id", pactId).single<Pact>(),
    admin.from("pact_members").select("user_id,joined_on,left_on,profile:profiles(display_name,timezone)").eq("pact_id", pactId),
    fetchAll<{ user_id: string; day: string; value: number | null }>(() =>
      admin.from("checkins").select("user_id,day,value").eq("pact_id", pactId).order("day").order("user_id"),
    ),
    // who already said they didn't do it yesterday
    admin.from("misses").select("user_id,day").eq("pact_id", pactId).gte("day", addDays(day, -1)),
    loadEarlier({ pacts: [pactId] }),
  ]);
  // break pacts: partners hear how yesterday went in the morning, never in real time
  if (!pact || !members || checkins.error || pact.kind === "break") return;
  const all = members as MemberRow[];
  const mine = checkins.data.find((c) => c.user_id === actorId && c.day === day);
  // undone before this ran
  if (!mine) return;
  const today = todayIn(pact.timezone);
  const x = { pact, members: all, checkins: checkins.data, misses: misses ?? [], today, before: buildBefore(pact, earlier.before, null, today) };
  const messages = checkinMessages(pact, x, goodDaysState(x), {
    actor: actorId,
    name: (profileOf(all, actorId)?.display_name || "Your partner").trim(),
    day,
    did: mine.value != null && pact.measure !== "none" ? ` (${formatValue(pact, Number(mine.value))})` : "",
    // yesterday closes at the pact's midnight, worded on each person's clock
    until: (u) => deadlineText(pactDeadline(pact.timezone, today), tzFor(profileOf(all, u)?.timezone, pact.timezone)),
  });
  await Promise.all(messages.map(({ to, title, body }) => sendPush(to, { title, body, url: `/p/${pactId}`, tag: `pact-${pactId}` })));
}

type Profile = { display_name?: string; timezone?: string | null };

function profileOf(members: MemberRow[], id: string) {
  const p = members.find((x) => x.user_id === id)?.profile as Profile | Profile[] | null | undefined;
  return Array.isArray(p) ? p[0] : p;
}
