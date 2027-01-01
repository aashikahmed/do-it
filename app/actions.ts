"use server";

import { after } from "next/server";
import { refresh } from "next/cache";
import { z } from "zod";
import { requireUser, type Pact } from "@/lib/data";
import { notifyCheckin } from "@/lib/notify";
import { sendPush } from "@/lib/push";
import { createAdminClient } from "@/lib/supabase/admin";
import { addDays, isValidTimeZone, todayIn } from "@/lib/dates";
import { breakModeOf, changesBody, draftRules, newRules, type PactRules } from "@/lib/edit";
import { ideaById } from "@/lib/explore/catalog";
import { nextLevel } from "@/lib/explore/levels";
import { carriedRules, nextStart } from "@/lib/keep-going";
import { createSchema, type CreateInput } from "@/lib/pact-input";
import { keptGoingText } from "@/lib/push-rules";
import { breakTitle, firstName, inSentence, subjectOf } from "@/lib/view";
import { deadlineText, pactDeadline, tzFor } from "@/lib/reminders";
import { dayName, weekEndOn, weeksRun } from "@/lib/week";

export type ActionResult<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };

const uuid = z.string().uuid();
/** null is any amount */
const numberSchema = z.number().positive().max(999999).nullable();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

function fail(message: string): ActionResult<never> {
  return { ok: false, error: message };
}

/** Turn database errors into something a person can act on. */
function friendly(msg: string | undefined) {
  if (!msg) return "Something went wrong. Try again.";
  const known = [
    "You can only check in for today or yesterday",
    "That day is outside this pact",
    "This invite link is not valid",
    "This pact has already finished",
    "This pact is full (10 people max)",
    "Start date must be within the next two weeks",
    "Unknown timezone",
    "You left this pact, so you can't rejoin it",
    "Pact not found",
    "This pact is still going",
    "You can add more days from three days before the end",
    "The days before this aren't over by then",
    "More days were already added after this one",
    "This pact has no number to set",
    "This pact has no next level",
    "Pick two to four ideas",
    "That's plenty of links for today",
    "That's plenty for today. Thank you",
    "You can answer for today from 6pm",
    "This pact asks about each day the next morning",
    "You said you gave in that day",
    "You can only say so about today or yesterday",
    "Nothing to take back",
    "Say what you're giving up",
    "Set a daily limit",
    "You can change a day once it's over",
    "Check the number and try again",
    "There's nothing to save",
    "That's too many days at once",
    "Check the details and try again",
    "That would already be over",
    "Leave at least one day without a day off",
  ];
  // the database still says "round", which nothing on screen does
  if (msg.includes("your number stays for this round")) return "You've checked in, so your number stays until these days are over";
  if (msg.includes("This round can't be changed")) return "These days can't be changed any more";
  const hit = known.find((k) => msg.includes(k));
  if (hit) return hit;
  // set_day() says "Days off always count", from when they did
  if (msg.includes("Days off always count")) return "That's a day off, so there's nothing to change";
  if (msg.includes("duplicate key")) return "Already done.";
  console.error(msg);
  return "Something went wrong. Try again.";
}

async function displayName(userId: string) {
  const admin = createAdminClient();
  const { data } = await admin.from("profiles").select("display_name").eq("id", userId).maybeSingle();
  return (data?.display_name || "Your partner").trim();
}

// ───────────────────────── profile ─────────────────────────

export async function saveProfile(input: { name: string; timezone: string }): Promise<ActionResult> {
  const parsed = z.object({ name: z.string().trim().min(1, "Add your name").max(40), timezone: z.string().max(64) }).safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check your name");
  const { supabase, userId } = await requireUser();
  const tz = isValidTimeZone(parsed.data.timezone) ? parsed.data.timezone : "UTC";
  const { error } = await supabase.from("profiles").update({ display_name: parsed.data.name, timezone: tz }).eq("id", userId);
  if (error) return fail(friendly(error.message));
  refresh();
  return { ok: true };
}

/**
 * Keeps reminders on the person's own clock: the app calls this when the device's timezone no longer matches the
 * profile (travel, a new phone). Only ever touches `timezone`, and only writes when it changed.
 */
export async function syncTimeZone(timezone: string): Promise<ActionResult> {
  const parsed = z.string().min(1).max(64).safeParse(timezone);
  if (!parsed.success || !isValidTimeZone(parsed.data)) return fail("Unknown timezone");
  const { supabase, userId } = await requireUser();
  const { data, error } = await supabase.from("profiles").update({ timezone: parsed.data }).eq("id", userId).neq("timezone", parsed.data).select("id");
  if (error) return fail(friendly(error.message));
  // the home screen's date follows it too
  if (data?.length) refresh();
  return { ok: true };
}

// ───────────────────────── pacts ─────────────────────────

/** `asked`: the first name of whoever asked for this (an "ask a friend" link), now in it too. */
export async function createPact(input: CreateInput): Promise<ActionResult<{ id: string; code: string; asked?: string }>> {
  const parsed = createSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the details");
  const v = parsed.data;
  const { supabase, userId } = await requireUser();
  const tz = isValidTimeZone(v.timezone) ? v.timezone : "UTC";
  const { data: id, error } = await supabase.rpc("create_pact", {
    p_title: v.title,
    p_emoji: v.emoji,
    p_color: v.color,
    p_cadence: v.cadence,
    p_times_per_week: v.cadence === "daily" ? 7 : v.timesPerWeek,
    p_duration_days: v.durationDays,
    p_start_date: v.startDate,
    p_timezone: tz,
    p_measure: v.measure,
    p_direction: v.direction,
    p_unit: v.unit || null,
    p_target: v.measure !== "none" && v.target ? v.target : null,
    p_kind: v.kind,
    p_subject: v.kind === "break" ? v.subject || null : null,
    p_rest_days: v.kind === "break" && v.cadence === "daily" ? v.restDays ?? 0 : 0,
    p_limit_step: v.kind === "break" && v.measure === "count" ? v.limitStep ?? null : null,
    p_ask_next_morning: v.kind === "break" && !!v.askNextMorning,
    p_craving_plan: v.kind === "break" ? v.cravingPlan || null : null,
    // only an idea that exists, of the same kind
    p_idea: v.ideaId && v.ideaLevel && ideaById(v.ideaId)?.kind === v.kind ? v.ideaId : null,
    p_level: v.ideaLevel ?? null,
  });
  if (error || !id) return fail(friendly(error?.message));
  const { data: pact } = await supabase.from("pacts").select("invite_code").eq("id", id).single();
  let asked: string | undefined;
  if (v.ask) {
    // null when someone had already answered: the pact stands on its own
    const { data: asker } = await supabase.rpc("answer_ask", { p_code: v.ask, p_pact: id });
    if (asker) {
      asked = firstName(await displayName(asker as string));
      after(async () => {
        const name = firstName(await displayName(userId));
        await sendPush([asker as string], {
          title: `${v.emoji} ${name} chose`,
          // break pacts never name the habit in a notification
          body: v.kind === "break" ? "You're both in." : `${v.title}. You're both in.`,
          url: `/p/${id}`,
          tag: `pact-${id}`,
        });
      });
    }
  }
  // drops the screens the router kept, so going back to home shows the new pact
  refresh();
  return { ok: true, data: { id: id as string, code: pact?.invite_code ?? "", asked } };
}

/** A link with two to four ideas for a friend to choose from. */
export async function createAsk(ids: string[]): Promise<ActionResult<{ code: string }>> {
  const parsed = z.array(z.string().max(60)).safeParse(ids);
  const known = parsed.success ? parsed.data.filter((id) => ideaById(id)) : [];
  if (known.length < 2 || known.length > 4) return fail("Pick two to four ideas");
  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc("create_ask", { p_ideas: known });
  return error || !data ? fail(friendly(error?.message)) : { ok: true, data: { code: data as string } };
}

/** `number`: your own (build pacts), picked while joining. Undefined keeps the pact's; null is any amount. */
export async function joinPact(code: string, number?: number | null): Promise<ActionResult<{ id: string }>> {
  const parsed = z.string().trim().min(4).max(32).safeParse(code);
  if (!parsed.success) return fail("This invite link is not valid");
  const { supabase, userId } = await requireUser();
  const { data: before } = await supabase.from("pacts").select("id").eq("invite_code", parsed.data.toLowerCase()).maybeSingle();
  const { data: id, error } = await supabase.rpc("join_pact", { p_code: parsed.data });
  if (error || !id) return fail(friendly(error?.message));
  if (!before && number !== undefined) {
    const n = numberSchema.safeParse(number);
    // they're in either way: a number that can't be saved can still be set from the pact's menu
    if (n.success) await supabase.rpc("set_my_number", { p_pact: id, p_target: n.data ?? 0 });
  }
  if (!before) {
    // first time joining — let the others know
    after(async () => {
      const admin = createAdminClient();
      const [{ data: pact }, { data: members }, name] = await Promise.all([
        admin.from("pacts").select("title,emoji,kind").eq("id", id).single(),
        admin.from("pact_members").select("user_id").eq("pact_id", id).is("left_on", null),
        displayName(userId),
      ]);
      if (!pact) return;
      await sendPush(
        (members ?? []).map((m) => m.user_id).filter((u) => u !== userId),
        {
          title: `${pact.emoji} ${name} is in`,
          // break pacts never name the habit in a notification
          body: pact.kind === "break" ? `${firstName(name)} joined. You're in this together now.` : `${name} joined ${pact.title}. You're in this together now.`,
          url: `/p/${id}`,
          tag: `pact-${id}`,
        },
      );
    });
  }
  return { ok: true, data: { id: id as string } };
}

export async function leavePact(pactId: string): Promise<ActionResult> {
  if (!uuid.safeParse(pactId).success) return fail("Pact not found");
  const { supabase, userId } = await requireUser();
  const { data: pact } = await supabase.from("pacts").select("created_by").eq("id", pactId).maybeSingle();
  if (!pact) return fail("Pact not found");
  if (pact.created_by === userId) {
    const { error } = await supabase.from("pacts").delete().eq("id", pactId);
    if (error) return fail(friendly(error.message));
  } else {
    // keeps their past check-ins so the group's history doesn't change
    const { error } = await supabase.rpc("leave_pact", { p_pact: pactId });
    if (error) return fail(friendly(error.message));
  }
  return { ok: true };
}

const rulesSchema = createSchema
  .pick({ cadence: true, timesPerWeek: true, durationDays: true, startDate: true, measure: true, direction: true, target: true, restDays: true, limitStep: true, askNextMorning: true })
  .extend({ unit: z.string().trim().max(24).nullable().optional() });

const editSchema = z.object({
  pactId: uuid,
  /** build pacts: the name. Break pacts are named after what's being given up. */
  title: z.string().trim().min(1, "Name your pact").max(60).optional(),
  subject: z.string().trim().min(1, "Say what you're giving up").max(40).optional(),
  emoji: createSchema.shape.emoji,
  color: createSchema.shape.color,
  /** only when they changed: they're refused once anyone has logged something */
  rules: rulesSchema.optional(),
});

/**
 * Edit pact: the name, icon and colour any time, the rules until anyone logs anything (update_pact() decides, so a
 * check-in that lands while the form is open wins). `locked`: the rules were refused, the rest was saved.
 */
export async function editPact(input: z.input<typeof editSchema>): Promise<ActionResult<{ locked: boolean }>> {
  const parsed = editSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the details and try again");
  const v = parsed.data;
  const { supabase, userId } = await requireUser();
  const { data: before } = await supabase.from("pacts").select("*").eq("id", v.pactId).maybeSingle<Pact>();
  if (!before) return fail("Pact not found");
  if (before.created_by !== userId) return fail("Only the person who started the pact can change this");
  if (todayIn(before.timezone) > addDays(before.start_date, before.duration_days - 1)) return fail("This pact has already finished");

  let outcome = "same" as "changed" | "same" | "locked";
  if (v.rules) {
    const r = v.rules;
    const { data, error } = await supabase.rpc("update_pact", {
      p_pact: v.pactId,
      p_cadence: r.cadence,
      p_times_per_week: r.cadence === "daily" ? 7 : r.timesPerWeek,
      p_duration_days: r.durationDays,
      p_start_date: r.startDate,
      p_measure: r.measure,
      p_direction: r.direction,
      p_unit: r.unit || null,
      p_target: r.measure !== "none" && r.target ? r.target : null,
      p_rest_days: r.restDays ?? 0,
      p_limit_step: r.limitStep ?? null,
      p_ask_next_morning: !!r.askNextMorning,
    });
    if (error) return fail(friendly(error.message));
    outcome = data as typeof outcome;
  }

  // what a break pact is called follows from what's given up and how much is OK ("No soda", "Less soda")
  const now = outcome === "changed" && v.rules ? v.rules : before;
  const look: Partial<Pick<Pact, "title" | "subject" | "emoji" | "color">> = { emoji: v.emoji, color: v.color };
  if (before.kind === "break") {
    const subject = inSentence(v.subject ?? subjectOf(before));
    const mode = breakModeOf(now);
    look.subject = subject;
    look.title = subject === before.subject && mode === breakModeOf(before) ? before.title : breakTitle(subject, mode);
  } else if (v.title) {
    look.title = v.title;
  }
  if (Object.entries(look).some(([k, x]) => before[k as keyof typeof look] !== x)) {
    const { error } = await supabase.from("pacts").update(look).eq("id", v.pactId);
    if (error) {
      // the rules may already be saved: show what's really there
      refresh();
      return fail(friendly(error.message));
    }
  }

  // Everyone else hears when the rules they joined under changed. A rename shows up on its own, and break pacts only
  // show the card: they get no push outside the morning one.
  if (outcome === "changed" && before.kind === "build") {
    after(async () => {
      const admin = createAdminClient();
      const [{ data: pact }, { data: members }, name] = await Promise.all([
        admin.from("pacts").select("*").eq("id", v.pactId).single<Pact>(),
        admin.from("pact_members").select("user_id").eq("pact_id", v.pactId).is("left_on", null),
        displayName(userId),
      ]);
      if (!pact) return;
      const body = changesBody(before, pact, todayIn(pact.timezone));
      if (!body) return;
      await sendPush(
        (members ?? []).map((m) => m.user_id).filter((u) => u !== userId),
        { title: `${pact.emoji} ${firstName(name)} changed ${pact.title}`, body, url: `/p/${pact.id}`, tag: `pact-${pact.id}` },
      );
    });
  }
  refresh();
  return { ok: true, data: { locked: outcome === "locked" } };
}

/** Your own number in a build pact, until your first check-in (set_my_number() decides). Null is any amount. */
export async function setMyNumber(input: { pactId: string; target: number | null }): Promise<ActionResult> {
  const parsed = z.object({ pactId: uuid, target: numberSchema }).safeParse(input);
  if (!parsed.success) return fail("Check the number");
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("set_my_number", { p_pact: parsed.data.pactId, p_target: parsed.data.target ?? 0 });
  if (error) return fail(friendly(error.message));
  refresh();
  return { ok: true };
}

/** Something people should be able to start. Read in admin. */
export async function suggestIdea(text: string): Promise<ActionResult> {
  const parsed = z.string().trim().min(3, "Say a little more").max(140, "Keep it under 140 characters").safeParse(text);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Say a little more");
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("suggest_idea", { p_text: parsed.data });
  return error ? fail(friendly(error.message)) : { ok: true };
}

const keepGoingSchema = z.object({
  pactId: uuid,
  /** how long for, with the rules as they are */
  days: z.number().int().min(7).max(365).optional(),
  /** or rules changed first (its length is in there) */
  rules: rulesSchema.omit({ startDate: true }).optional(),
  /** or the idea's next level, worked out here from the pact itself */
  levelUp: z.boolean().optional(),
});

/**
 * Keep going: add more days to a pact that's ending or has ended, for everyone still in it. They start the day after its
 * last one, or today if that's gone by. `created` is false when someone else got there first: then it's theirs, unchanged.
 */
export async function keepGoing(input: z.input<typeof keepGoingSchema>): Promise<ActionResult<{ id: string; created: boolean }>> {
  const parsed = keepGoingSchema.safeParse(input);
  if (!parsed.success) return fail("Check the details and try again");
  const v = parsed.data;
  const { supabase, userId } = await requireUser();
  const { data: row } = await supabase.from("pacts").select("*").eq("id", v.pactId).maybeSingle<Pact>();
  if (!row) return fail("Pact not found");
  const num = (x: number | null) => (x === null ? null : Number(x));
  const pact: Pact = { ...row, target: num(row.target), limit_step: num(row.limit_step) };
  const start = nextStart(pact, todayIn(pact.timezone));
  const same = carriedRules(pact, v.days ?? pact.duration_days, start);
  const up = v.levelUp ? nextLevel(pact) : null;
  if (v.levelUp && !up) return fail("There's no next level for this one");
  const w = v.rules;
  const r: PactRules = up
    ? draftRules(up.draft, up.idea.kind, start)
    : w
      ? {
          cadence: w.cadence,
          times_per_week: w.cadence === "daily" ? 7 : w.timesPerWeek,
          duration_days: w.durationDays,
          start_date: start,
          measure: w.measure,
          direction: w.direction,
          unit: w.unit || null,
          target: w.measure !== "none" && w.target ? w.target : null,
          rest_days: w.restDays ?? 0,
          limit_step: w.limitStep ?? null,
          ask_next_morning: !!w.askNextMorning,
        }
      : same;
  // what a break pact is called follows from how much is OK ("No soda", "Less soda")
  const title =
    up?.idea.kind === "break" ? breakTitle(up.idea.subject, up.draft.mode) : pact.kind === "break" && breakModeOf(r) !== breakModeOf(pact) ? breakTitle(subjectOf(pact), breakModeOf(r)) : null;
  const { data, error } = await supabase.rpc("keep_going", {
    p_prev: v.pactId,
    p_title: title,
    p_cadence: r.cadence,
    p_times_per_week: r.times_per_week,
    p_duration_days: r.duration_days,
    p_measure: r.measure,
    p_direction: r.direction,
    p_unit: r.unit,
    p_target: r.target,
    p_rest_days: r.rest_days,
    p_limit_step: r.limit_step,
    p_ask_next_morning: r.ask_next_morning,
    p_level: up?.level ?? null,
  });
  if (error || !data) return fail(friendly(error?.message));
  const { id, created } = data as { id: string; created: boolean };
  // a tap that came second finds the first one's days: whoever added them has told everyone
  if (created) {
    after(async () => {
      const admin = createAdminClient();
      const [{ data: next }, { data: members }, name] = await Promise.all([
        admin.from("pacts").select("*").eq("id", id).single<Pact>(),
        admin.from("pact_members").select("user_id").eq("pact_id", id).is("left_on", null),
        displayName(userId),
      ]);
      if (!next) return;
      const today = todayIn(next.timezone);
      const now = { ...next, target: num(next.target), limit_step: num(next.limit_step) };
      const moved = next.cadence === "weekly" && (pact.cadence !== "weekly" || weeksRun(pact.start_date) !== weeksRun(next.start_date));
      const { title: head, body } = keptGoingText(next, firstName(name), today, newRules(same, now, next.kind, today), moved);
      await sendPush(
        (members ?? []).map((m) => m.user_id).filter((u) => u !== userId),
        // until the new days start, the pact people know is the one that's still on
        { title: head, body, url: `/p/${next.start_date > today ? pact.id : id}`, tag: `pact-${id}` },
      );
    });
  }
  refresh();
  return { ok: true, data: { id, created } };
}

// ───────────────────────── check-ins ─────────────────────────

const checkinSchema = z.object({
  pactId: uuid,
  /** resolved on the server in the pact's timezone, so a page left open past midnight can't log the wrong day */
  when: z.enum(["today", "yesterday"]),
  value: z.number().min(0).max(999999).nullable().optional(),
  note: z.string().trim().max(280).nullable().optional(),
  feel: z.union([z.literal(1), z.literal(2), z.literal(3)]).nullable().optional(),
});

export async function checkIn(input: z.input<typeof checkinSchema>): Promise<ActionResult<{ created: boolean }>> {
  const parsed = checkinSchema.safeParse(input);
  if (!parsed.success) return fail("Check the details and try again");
  const { supabase, userId } = await requireUser();
  const { data: pact } = await supabase.from("pacts").select("timezone,kind").eq("id", parsed.data.pactId).maybeSingle();
  if (!pact) return fail("Pact not found");
  const today = todayIn(pact.timezone);
  const v = { ...parsed.data, day: parsed.data.when === "today" ? today : addDays(today, -1) };
  const row = { value: v.value ?? null, note: v.note || null, feel: v.feel ?? null };

  const { data: existing } = await supabase
    .from("checkins")
    .select("id")
    .eq("pact_id", v.pactId)
    .eq("user_id", userId)
    .eq("day", v.day)
    .maybeSingle();

  if (existing) {
    const { error } = await supabase.from("checkins").update(row).eq("id", existing.id);
    if (error) return fail(friendly(error.message));
    refresh();
    return { ok: true, data: { created: false } };
  }

  const { error } = await supabase.from("checkins").insert({ pact_id: v.pactId, user_id: userId, day: v.day, ...row });
  if (error) {
    if (error.message.includes("duplicate key")) return { ok: true, data: { created: false } };
    return fail(friendly(error.message));
  }
  // break pacts: partners hear how yesterday went in the morning, never in real time
  if (pact.kind !== "break") after(() => notifyCheckin(v.pactId, userId, v.day).catch((e) => console.error("notifyCheckin", e)));
  refresh();
  return { ok: true, data: { created: true } };
}

/** Edit the value/note of an existing check-in. */
export async function updateCheckIn(input: { pactId: string; day: string; value?: number | null; note?: string | null; feel?: 1 | 2 | 3 | null }): Promise<ActionResult> {
  const parsed = z
    .object({
      pactId: uuid,
      day,
      value: z.number().min(0).max(999999).nullable().optional(),
      note: z.string().trim().max(280).nullable().optional(),
      feel: z.union([z.literal(1), z.literal(2), z.literal(3)]).nullable().optional(),
    })
    .safeParse(input);
  if (!parsed.success) return fail("Check the details and try again");
  const { supabase, userId } = await requireUser();
  const { data, error } = await supabase
    .from("checkins")
    .update({ value: parsed.data.value ?? null, note: parsed.data.note || null, feel: parsed.data.feel ?? null })
    .eq("pact_id", parsed.data.pactId)
    .eq("user_id", userId)
    .eq("day", parsed.data.day)
    .select("id");
  if (error) return fail(friendly(error.message));
  if (!data?.length) return fail("That check-in is gone. Refresh and try again.");
  refresh();
  return { ok: true };
}

export async function undoCheckIn(input: { pactId: string; day: string }): Promise<ActionResult> {
  if (!uuid.safeParse(input.pactId).success || !day.safeParse(input.day).success) return fail("Nothing to undo");
  const { supabase, userId } = await requireUser();
  const { error } = await supabase.from("checkins").delete().eq("pact_id", input.pactId).eq("user_id", userId).eq("day", input.day);
  if (error) return fail(friendly(error.message));
  refresh();
  return { ok: true };
}

/**
 * Change one of your own days from Activity: any day of the pact that's over, until a week after it ends.
 * did = I did it (break pacts: I stayed off it), otherwise I didn't (I gave in). The database checks the rules and
 * keeps what the day said before. Quiet on purpose: no push.
 */
export async function setDay(input: {
  pactId: string;
  day: string;
  did: boolean;
  value?: number | null;
  note?: string | null;
  feel?: 1 | 2 | 3 | null;
}): Promise<ActionResult> {
  const parsed = z
    .object({
      pactId: uuid,
      day,
      did: z.boolean(),
      value: z.number().min(0).max(999999).nullable().optional(),
      note: z.string().trim().max(280).nullable().optional(),
      feel: z.union([z.literal(1), z.literal(2), z.literal(3)]).nullable().optional(),
    })
    .safeParse(input);
  if (!parsed.success) return fail("Check the details and try again");
  const v = parsed.data;
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("set_day", {
    p_pact: v.pactId,
    p_day: v.day,
    p_did: v.did,
    p_value: v.did ? (v.value ?? null) : null,
    p_note: v.did ? v.note || null : null,
    p_feel: v.did ? (v.feel ?? null) : null,
    p_freeze: false,
  });
  if (error) return fail(friendly(error.message));
  refresh();
  return { ok: true };
}

/**
 * Break pacts: take back today's "I gave in" (held from Activity). Today goes back to unanswered, like Undo on a
 * yes. Quiet: no push.
 */
export async function takeBackMiss(pactId: string): Promise<ActionResult> {
  if (!uuid.safeParse(pactId).success) return fail("Pact not found");
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("take_back_miss", { p_pact: pactId });
  if (error) return fail(friendly(error.message));
  refresh();
  return { ok: true };
}

/**
 * Catch up on several of your own days at once (the catch-up card): set_day() for each, in date order, in one
 * transaction. Quiet like setDay: no push.
 */
export async function setDays(input: { pactId: string; days: { day: string; did: boolean; value?: number | null }[] }): Promise<ActionResult<{ saved: number }>> {
  const parsed = z
    .object({
      pactId: uuid,
      days: z
        .array(z.object({ day, did: z.boolean(), value: z.number().min(0).max(999999).nullable().optional() }))
        .min(1)
        .max(31),
    })
    .safeParse(input);
  if (!parsed.success) return fail("Check the details and try again");
  const v = parsed.data;
  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc("set_days", {
    p_pact: v.pactId,
    p_days: v.days.map((d) => ({ day: d.day, did: d.did, value: d.did ? (d.value ?? null) : null })),
  });
  if (error) return fail(friendly(error.message));
  refresh();
  return { ok: true, data: { saved: Number(data ?? 0) } };
}

// ───────────────────────── nudges & reactions ─────────────────────────

/** about: "today" (still on for today?), "yesterday" (log it / answer for it), "start" (just joined, get going), "back" (gone quiet, come back) */
export async function nudge(input: { pactId: string; toUser: string; about?: "today" | "yesterday" | "start" | "back" }): Promise<ActionResult> {
  if (!uuid.safeParse(input.pactId).success || !uuid.safeParse(input.toUser).success) return fail("Can't nudge right now");
  const { supabase, userId } = await requireUser();
  if (input.toUser === userId) return fail("You can't nudge yourself");
  const { data: pact } = await supabase.from("pacts").select("id,title,emoji,timezone,kind,cadence,start_date,duration_days").eq("id", input.pactId).maybeSingle();
  if (!pact) return fail("Pact not found");
  const today = todayIn(pact.timezone);
  // break pacts: only ever about answering for yesterday, and never naming the habit
  if (pact.kind === "break" && input.about !== "yesterday") return fail("You can nudge about yesterday, once it's over");
  const { error } = await supabase.from("nudges").insert({ pact_id: pact.id, from_user: userId, to_user: input.toUser, day: today });
  if (error) {
    if (error.message.includes("duplicate key")) return fail("Already nudged today");
    return fail(friendly(error.message));
  }
  const body = (until: string) =>
    pact.kind === "break"
      ? `${pact.emoji} How did yesterday go? Answer before ${until}.`
      : input.about === "yesterday"
      ? `${pact.emoji} ${pact.title}. If you did it yesterday, you can still log it.`
      : input.about === "start"
      ? `${pact.emoji} ${pact.title}. You're in. Check in today to get going.`
      : input.about === "back"
      ? `${pact.emoji} ${pact.title}. Check in today to pick it back up.`
      : pact.cadence === "weekly"
      ? `${pact.emoji} ${pact.title}. Still on for this week? It ends ${dayName(weekEndOn(pact, today), today)}.`
      : `${pact.emoji} ${pact.title}. Still on for today?`;
  after(async () => {
    const [name, { data: them }] = await Promise.all([
      displayName(userId),
      createAdminClient().from("profiles").select("timezone").eq("id", input.toUser).maybeSingle(),
    ]);
    // the answer window closes at the pact's midnight, worded on their clock
    const until = deadlineText(pactDeadline(pact.timezone, today), tzFor(them?.timezone, pact.timezone));
    await sendPush([input.toUser], {
      title: `👋 ${name} nudged you`,
      body: body(until),
      url: `/p/${pact.id}`,
      tag: `nudge-${pact.id}`,
    });
  });
  refresh();
  return { ok: true };
}

/**
 * Send (or take back) a reaction on someone else's check-in. One per person per check-in:
 * fire replaces a heart, a heart never replaces a fire. RLS keeps it to current members and other people's check-ins.
 */
export async function setHeart(input: { pactId: string; checkinId: string; on: boolean; kind?: "heart" | "fire" }): Promise<ActionResult> {
  if (!uuid.safeParse(input.pactId).success || !uuid.safeParse(input.checkinId).success) return fail("Can't send that right now");
  const kind = input.kind === "fire" ? "fire" : "heart";
  const { supabase, userId } = await requireUser();
  const mine = () => supabase.from("hearts");
  let { error } = input.on
    ? await mine().insert({ pact_id: input.pactId, checkin_id: input.checkinId, from_user: userId, kind })
    : await mine().delete().eq("checkin_id", input.checkinId).eq("from_user", userId);
  // already reacted: upgrade to fire, otherwise leave it (a second double-tap racing the first is fine too)
  if (error?.message.includes("duplicate key")) {
    ({ error } = kind === "fire" ? await mine().update({ kind }).eq("checkin_id", input.checkinId).eq("from_user", userId) : { error: null });
  }
  if (error) return fail(friendly(error.message));
  refresh();
  return { ok: true };
}

/**
 * Break pacts: "I gave in", about today or yesterday. Replaces a yes for that day. Nobody is pushed: partners hear how
 * yesterday went in the morning, never in real time.
 */
export async function callMiss(pactId: string, opts: { when?: "today" | "yesterday" } = {}): Promise<ActionResult> {
  if (!uuid.safeParse(pactId).success) return fail("Pact not found");
  const { supabase, userId } = await requireUser();
  const { data: pact } = await supabase.from("pacts").select("timezone,kind").eq("id", pactId).maybeSingle();
  if (!pact || pact.kind !== "break") return fail("Pact not found");
  const today = todayIn(pact.timezone);
  const { error } = await supabase.from("misses").insert({ pact_id: pactId, user_id: userId, day: opts.when === "today" ? today : addDays(today, -1) });
  if (error && !error.message.includes("duplicate key")) return fail(friendly(error.message));
  refresh();
  return { ok: true };
}

/** "Having a craving?": one push to partners asking for backup, once a day. The habit isn't named. */
export async function askForHelp(pactId: string): Promise<ActionResult<{ sent: number }>> {
  if (!uuid.safeParse(pactId).success) return fail("Pact not found");
  const { supabase, userId } = await requireUser();
  const { data: pact } = await supabase.from("pacts").select("id,emoji,timezone,kind").eq("id", pactId).maybeSingle();
  if (!pact || pact.kind !== "break") return fail("Pact not found");
  const admin = createAdminClient();
  const { data: claimed } = await admin
    .from("checkin_notify_log")
    .upsert({ pact_id: pactId, user_id: userId, day: todayIn(pact.timezone), kind: "help" }, { onConflict: "pact_id,user_id,day,kind", ignoreDuplicates: true })
    .select("user_id");
  if (!claimed?.length) return fail("You already asked today. Try a message instead.");
  const [{ data: members }, name] = await Promise.all([
    admin.from("pact_members").select("user_id").eq("pact_id", pactId).is("left_on", null),
    displayName(userId),
  ]);
  const others = (members ?? []).map((m) => m.user_id).filter((u) => u !== userId);
  if (!others.length) return fail("Invite someone first");
  const res = await sendPush(others, {
    title: `${pact.emoji} ${firstName(name)} could use a hand`,
    body: "A quick message from you would help right now.",
    url: `/p/${pactId}`,
    tag: `help-${pactId}`,
  });
  return { ok: true, data: { sent: res.sent } };
}

/** The creator's plan for cravings ("When I want soda, I'll…"). */
export async function saveCravingPlan(pactId: string, plan: string): Promise<ActionResult> {
  const parsed = z.object({ pactId: uuid, plan: z.string().trim().max(140) }).safeParse({ pactId, plan });
  if (!parsed.success) return fail("Keep it under 140 characters");
  const { supabase } = await requireUser();
  const { data, error } = await supabase.from("pacts").update({ craving_plan: parsed.data.plan || null }).eq("id", pactId).select("id");
  if (error) return fail(friendly(error.message));
  if (!data?.length) return fail("Only the person who started the pact can change this");
  refresh();
  return { ok: true };
}

// ───────────────────────── push subscriptions ─────────────────────────

const subSchema = z.object({
  endpoint: z.string().url().max(1000),
  keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(200) }),
});

export async function savePushSubscription(sub: unknown): Promise<ActionResult> {
  const parsed = subSchema.safeParse(sub);
  if (!parsed.success) return fail("This browser returned an invalid subscription");
  const { userId } = await requireUser();
  // admin upsert: the same device may have belonged to a different account before
  const { error } = await createAdminClient()
    .from("push_subscriptions")
    .upsert({ endpoint: parsed.data.endpoint, user_id: userId, p256dh: parsed.data.keys.p256dh, auth: parsed.data.keys.auth }, { onConflict: "endpoint" });
  if (error) return fail(friendly(error.message));
  return { ok: true };
}

export async function removePushSubscription(endpoint: string): Promise<ActionResult> {
  const { supabase } = await requireUser();
  await supabase.from("push_subscriptions").delete().eq("endpoint", endpoint);
  return { ok: true };
}

export async function sendTestPush(): Promise<ActionResult<{ sent: number }>> {
  const { userId } = await requireUser();
  const res = await sendPush([userId], { title: "🔔 Alerts are on", body: "This is how a nudge will look.", url: "/me", tag: "test" });
  if (!res.sent) return fail("No device is subscribed yet");
  return { ok: true, data: res };
}

// ───────────────────────── profile photo ─────────────────────────

const AVATAR_BUCKET = "avatars";

/** Remove this user's uploaded photos except `keep`. Best effort. */
async function pruneUploads(userId: string, keep?: string) {
  const store = createAdminClient().storage.from(AVATAR_BUCKET);
  const { data } = await store.list(userId, { limit: 100 });
  const stale = (data ?? []).map((f) => `${userId}/${f.name}`).filter((p) => p !== keep);
  if (stale.length) await store.remove(stale);
}

async function googlePhoto(supabase: Awaited<ReturnType<typeof requireUser>>["supabase"]) {
  const { data } = await supabase.auth.getUser();
  const meta = data.user?.user_metadata ?? {};
  const url = (meta.avatar_url || meta.picture || "") as string;
  return /^https:\/\/[a-z0-9.-]+\.googleusercontent\.com\//.test(url) ? url : null;
}

/** The photo was already uploaded from the browser to avatars/<uid>/…; point the profile at it. */
export async function setUploadedAvatar(path: string): Promise<ActionResult<{ url: string }>> {
  const { userId } = await requireUser();
  if (!new RegExp(`^${userId}/[A-Za-z0-9_-]{1,64}\\.(jpg|png|webp)$`).test(path)) return fail("That upload didn't work. Try another photo.");
  const store = createAdminClient().storage.from(AVATAR_BUCKET);
  const { data: files } = await store.list(userId, { search: path.split("/")[1], limit: 1 });
  if (!files?.length) return fail("That upload didn't work. Try another photo.");
  const url = store.getPublicUrl(path).data.publicUrl;
  const { error } = await createAdminClient().from("profiles").update({ avatar_url: url }).eq("id", userId);
  if (error) return fail(friendly(error.message));
  after(() => pruneUploads(userId, path));
  refresh();
  return { ok: true, data: { url } };
}

export async function restoreGoogleAvatar(): Promise<ActionResult<{ url: string }>> {
  const { supabase, userId } = await requireUser();
  const url = await googlePhoto(supabase);
  if (!url) return fail("There's no Google photo on this account");
  const { error } = await createAdminClient().from("profiles").update({ avatar_url: url }).eq("id", userId);
  if (error) return fail(friendly(error.message));
  after(() => pruneUploads(userId));
  refresh();
  return { ok: true, data: { url } };
}

export async function removeAvatar(): Promise<ActionResult> {
  const { userId } = await requireUser();
  const { error } = await createAdminClient().from("profiles").update({ avatar_url: null }).eq("id", userId);
  if (error) return fail(friendly(error.message));
  after(() => pruneUploads(userId));
  refresh();
  return { ok: true };
}

