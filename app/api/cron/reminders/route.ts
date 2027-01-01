import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { addDays, diffDays, todayIn } from "@/lib/dates";
import { dayKind, goodDaysState } from "@/lib/good-days";
import { sendPush } from "@/lib/push";
import { askText, breakNews, eveningText, finishedText, grouped, headsUpText, remindersFor, yesterdayText, type Message } from "@/lib/push-rules";
import { sendDueAnnouncements } from "@/lib/announce-send";
import { fetchAll, loadEarlier, type Pact } from "@/lib/data";
import { buildBefore } from "@/lib/rounds";
import { firstName } from "@/lib/view";
import { byDeadline, eveningDue, morningDue, pactDeadline, tzFor, zonedTime } from "@/lib/reminders";

/**
 * Called hourly (see README). The pact's timezone sets the calendar (days, deadlines, who owes what), but each
 * person is reminded on their own clock (`profiles.timezone`, or the pact's when unknown). So every run looks at
 * every pact in its window and decides per member. The timing rules live in lib/reminders.ts.
 * Who hears about what, and the words, live in lib/push-rules.ts.
 * - Evening: today isn't logged yet, and yesterday if that's still open too. One push, at 8pm their time, or earlier
 *   when the pact's midnight comes before their evening, and never in their quiet hours (10pm to 8am).
 * - Morning: "Tuesday is still open" to anyone who can still log yesterday, once yesterday has closed, between
 *   9am and 9pm their time.
 * - Weekly build pacts, morning: a heads-up once a week, the first day every day left is needed ("2 to go, 2 days
 *   left"), and on the week's last day to anyone who's logged nothing all week. The evening push goes out on those
 *   days too, and on no others: not for a week that's already met, or one that can't be met anymore.
 * Each member gets at most one of each per pact per pact day. Deadlines are worded on their clock ("before 4pm your time").
 * Someone who has gone quiet while someone else carries on gets none of these.
 *
 * Break pacts are different: evenings are when a habit is hardest to resist, so they never get an evening push,
 * and no push ever names the habit. One morning push per person: "How did yesterday go?" if you haven't answered,
 * otherwise the news about yesterday (everyone made it, or someone had a tough day).
 *
 * "You finished" goes out the morning after the last day, their time (a second day of slack covers missed runs). Not when
 * someone added more days: then it isn't over. On the first of those days, the last day before them can still be logged,
 * and the pushes about the two stay what they'd be inside one pact (see `lastDay`).
 *
 * Scheduled announcements (/admin/announce) whose time has come go out first, to everyone with alerts on.
 */
type M = { pact_id: string; user_id: string; joined_on: string; left_on: string | null; profile: unknown };
type C = { pact_id: string; user_id: string; day: string; value?: number | null };
type Profile = { display_name?: string; timezone?: string | null } | null;

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const admin = createAdminClient();
  const now = new Date();
  // every push this run, by kind, for the admin Health page (cron_runs)
  const tally: Record<PushKind, number> = { evening: 0, makeup: 0, week: 0, finished: 0, break_morning: 0, announce: 0 };
  let failed = 0;
  const pushAs =
    (kind: PushKind): typeof sendPush =>
    async (ids, payload) => {
      const res = await sendPush(ids, payload);
      tally[kind] += res.sent;
      failed += res.failed;
      return res;
    };

  let checked = 0;
  let error: string | null = null;
  // a broken announcement never stops the reminders, and the other way round
  try {
    const a = await sendDueAnnouncements(admin, now);
    tally.announce += a.sent;
    failed += a.failed;
  } catch (err) {
    error = `announcements: ${(err as Error).message || "unknown error"}`;
    console.error("announcements failed", error);
  }
  try {
    checked = await remind(admin, now, pushAs);
  } catch (err) {
    const msg = (err as Error).message || "unknown error";
    error = error ? `${error}; ${msg}` : msg;
    console.error("reminders failed", msg);
  }
  const sent = Object.values(tally).reduce((a, b) => a + b, 0);
  const { error: logError } = await admin.from("cron_runs").insert({
    job: "reminders",
    started_at: now.toISOString(),
    checked,
    sent: tally,
    failed,
    error: error?.slice(0, 1000) ?? null,
  });
  if (logError) console.error("cron_runs insert failed", logError.message);
  // housekeeping: keep 90 days of runs
  await admin.from("cron_runs").delete().lt("started_at", new Date(now.getTime() - 90 * 86_400_000).toISOString());

  if (error) return NextResponse.json({ error }, { status: 500 });
  return NextResponse.json({ checked, sent });
}

type PushKind = "evening" | "makeup" | "week" | "finished" | "break_morning" | "announce";

/** One reminder pass. Returns how many pacts it looked at; pushes are counted through `pushAs`. */
async function remind(admin: ReturnType<typeof createAdminClient>, now: Date, pushAs: (kind: PushKind) => typeof sendPush): Promise<number> {
  const utcToday = todayIn("UTC", now);
  const { data: pacts, error } = await fetchAll<Pact>(() =>
    admin
      .from("pacts")
      .select("*")
      .lte("start_date", addDays(utcToday, 1))
      .gte("created_at", new Date(now.getTime() - 400 * 86_400_000).toISOString())
      .order("id"),
  );
  if (error) throw new Error(error.message);

  const all = (pacts ?? []) as Pact[];
  // day one through the day after the last (the last day can still be logged). Who's due is decided per person below.
  const due = all.filter((p) => {
    const today = todayIn(p.timezone, now);
    const end = addDays(p.start_date, p.duration_days - 1);
    return today >= p.start_date && today <= addDays(end, 1);
  });
  const finished = all.filter((p) => {
    const since = diffDays(addDays(p.start_date, p.duration_days - 1), todayIn(p.timezone, now));
    // skip if someone already kept it going: they heard about that instead
    return since >= 1 && since <= 2 && !all.some((x) => x.previous_id === p.id);
  });
  if (!due.length && !finished.length) return 0;

  const ids = [...new Set([...due, ...finished].map((p) => p.id))];
  const [members, checkins, misses, earlier] = await Promise.all([
    // people who left too: their good days stay in the total
    fetchAll<M>(() =>
      admin.from("pact_members").select("pact_id,user_id,joined_on,left_on,profile:profiles(display_name,timezone)").in("pact_id", ids).order("pact_id").order("user_id"),
    ),
    fetchAll<C>(() => admin.from("checkins").select("pact_id,user_id,day,value").in("pact_id", ids).order("id")),
    // all of them: they decide everyone's total on break pacts, and who's done with yesterday on build ones
    fetchAll<C>(() => admin.from("misses").select("pact_id,user_id,day").in("pact_id", ids).order("pact_id").order("user_id").order("day")),
    // what came before each of them, for everyone's number
    loadEarlier({ pacts: ids }),
  ]);
  // half the check-ins would read as people who haven't logged: send nothing, the next run catches up
  for (const res of [members, checkins, misses]) if (res.error) throw new Error(res.error.message);

  const load = (pact: Pact) => {
    const today = todayIn(pact.timezone, now);
    const mine = <T extends { pact_id: string }>(rows: T[]) => rows.filter((x) => x.pact_id === pact.id);
    const ms = mine(members.data);
    const x = { pact, members: ms, checkins: mine(checkins.data), misses: mine(misses.data), today, before: buildBefore(pact, earlier.before, null, today) };
    const g = goodDaysState(x);
    const profile = (u: string) => ms.find((m) => m.user_id === u)?.profile as Profile;
    return {
      ms,
      x,
      g,
      r: remindersFor(x, g),
      // each person's own clock, or the pact's when we don't know it
      tzOf: (u: string) => tzFor(profile(u)?.timezone, pact.timezone),
      nameOf: (u: string) => firstName((profile(u)?.display_name ?? "").trim() || "Your partner"),
    };
  };
  /** Claim a push before sending it, so overlapping runs never double-send. Returns who hasn't had it yet. */
  const claim = async (pact: Pact, kind: string, rows: { user_id: string; day: string }[]) => {
    if (!rows.length) return [];
    const { data } = await admin
      .from("checkin_notify_log")
      .upsert(rows.map((x) => ({ pact_id: pact.id, kind, ...x })), { onConflict: "pact_id,user_id,day,kind", ignoreDuplicates: true })
      .select("user_id");
    return (data ?? []).map((x) => x.user_id as string);
  };

  /** on the first day of a stretch: the one before it, and who could still log its last day */
  const lastDay = (pact: Pact) => {
    const prev = pact.previous_id ? due.find((p) => p.id === pact.previous_id) : undefined;
    return prev && pact.start_date === todayIn(pact.timezone, now) ? { prev, open: load(prev).r.yesterday } : null;
  };
  /** who gets the evening push about this pact on this run */
  const eveningFor = (pact: Pact, { r, g, tzOf }: ReturnType<typeof load>) => [...r.today.keys()].filter((u) => eveningDue(now, pact.timezone, g.today, tzOf(u)));

  for (const pact of due) {
    const loaded = load(pact);
    const { ms, x, g, r, tzOf, nameOf } = loaded;
    const { today } = g;
    const yesterday = addDays(today, -1);
    // yesterday closed at the start of today; today, and logging yesterday late, close at the next pact midnight
    const closedAt = zonedTime(today, 0, pact.timezone);
    const deadline = pactDeadline(pact.timezone, today);
    const isMorning = (u: string) => morningDue(now, closedAt, tzOf(u), deadline);
    const send = (kind: PushKind, messages: Message[]) =>
      Promise.all(messages.map(({ to, title, body }) => pushAs(kind)(to, { title, body, url: `/p/${pact.id}`, tag: `remind-${pact.id}` })));

    if (pact.kind === "break") {
      // one push of the day: the question, or how yesterday went. Only to the people whose morning it is; the rest
      // get theirs on a later run.
      const news = breakNews(pact, x, g, r, nameOf);
      const targets = await claim(pact, "morning", [...new Set([...r.yesterday, ...(news?.to ?? [])])].filter(isMorning).map((u) => ({ user_id: u, day: today })));
      const ask = targets.filter((u) => r.yesterday.has(u));
      await send("break_morning", byDeadline(ask, tzOf, deadline, now).flatMap(([until, group]) => grouped(group, (u) => askText(pact, g, u, until))));
      if (news) await send("break_morning", [{ ...news, to: targets.filter((u) => news.to.includes(u)) }]);
      continue;
    }

    // evening: today and yesterday, in one push, at each person's own evening time
    const evening = eveningFor(pact, loaded);
    const before = lastDay(pact);
    // the stretch after this one starts today: its evening push covers yesterday just the same
    const next = due.find((p) => p.previous_id === pact.id && p.start_date === today);
    const covered = [...evening, ...(next ? eveningFor(next, load(next)) : [])];
    // morning: only about yesterday. When the evening push is due on the same run, it covers yesterday instead.
    const morning = [...r.yesterday].filter((u) => !covered.includes(u) && isMorning(u));
    const open = await claim(pact, "makeup", morning.map((u) => ({ user_id: u, day: yesterday })));
    await send("makeup", byDeadline(open, tzOf, deadline, now).map(([until, to]) => ({ to, ...yesterdayText(pact, g, until) })));

    // weekly heads-up, in the morning: once a week when it turns tight, and on the last day for a silent week
    if (g.week) {
      for (const why of ["tight", "silent"] as const) {
        const heads = [...r.today].filter(([u, w]) => w === why && !r.yesterday.has(u) && !evening.includes(u) && isMorning(u)).map(([u]) => u);
        const targets = await claim(pact, why === "tight" ? "week_tight" : "week_quiet", heads.map((u) => ({ user_id: u, day: g.week!.end })));
        await send("week", grouped(targets, (u) => headsUpText(pact, g, u, why)));
      }
    }

    if (!evening.length) continue;
    const { data: claimed } = await admin
      .from("reminder_log")
      .upsert(evening.map((u) => ({ pact_id: pact.id, user_id: u, day: today })), { onConflict: "pact_id,user_id,day", ignoreDuplicates: true })
      .select("user_id");
    const targets = (claimed ?? []).map((c) => c.user_id as string);
    // this push covers yesterday, so no "still open" push after it
    await claim(pact, "makeup", targets.filter((u) => r.yesterday.has(u)).map((u) => ({ user_id: u, day: yesterday })));
    if (before) await claim(before.prev, "makeup", targets.filter((u) => before.open.has(u)).map((u) => ({ user_id: u, day: yesterday })));
    const done = ms.filter((m) => g.people[m.user_id].here && dayKind(g, m.user_id, today) === "good").map((m) => nameOf(m.user_id));
    await send("evening", byDeadline(targets, tzOf, deadline, now).flatMap(([until, group]) => grouped(group, (u) => eveningText(pact, g, u, r, until, done, before?.open.has(u)))));
  }

  for (const pact of finished) {
    const { ms, g, r, tzOf } = load(pact);
    // the last day can still be logged today: wait, so the recap counts it
    if (r.yesterday.size) continue;
    // the morning after the last day, their time
    const ready = ms.filter((m) => g.people[m.user_id].here && morningDue(now, pactDeadline(pact.timezone, g.endDate), tzOf(m.user_id)));
    const targets = await claim(pact, "finished", ready.map((m) => ({ user_id: m.user_id, day: g.endDate })));
    await Promise.all(
      grouped(targets, (u) => finishedText(pact, g, u)).map(({ to, title, body }) => pushAs("finished")(to, { title, body, url: `/p/${pact.id}`, tag: `pact-${pact.id}` })),
    );
  }

  return due.length + finished.length;
}
