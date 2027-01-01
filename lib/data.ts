import "server-only";
import { redirect } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "./supabase/server";
import { addDays, hourIn, todayIn, type Day } from "./dates";
import { goodDaysState, type GoodDays } from "./good-days";
import type { Cadence, Kind } from "./streak";
import type { Direction, Measure } from "./measure";
import { NOTHING_BEFORE, buildBefore, onlyFor, type Before, type EarlierData, type EarlierStretch, type NextStretch } from "./rounds";
import { createAdminClient } from "./supabase/admin";
import type { DayChange } from "./activity";
import type { PactEdit } from "./edit";

export type PactColor = "blue" | "sun" | "ember" | "mint" | "violet" | "rose";

export interface Pact {
  id: string;
  title: string;
  emoji: string;
  color: PactColor;
  cadence: Cadence;
  times_per_week: number;
  duration_days: number;
  start_date: Day;
  timezone: string;
  measure: Measure;
  direction: Direction;
  unit: string | null;
  target: number | null;
  freezes_allowed: number;
  invite_code: string;
  created_by: string;
  created_at: string;
  /** the stretch this one carries on from ("Keep going"); null for a first one */
  previous_id: string | null;
  round: number;
  /** build (do something) or break (stop or cut down) */
  kind: Kind;
  /** break pacts: what's being given up, as typed ("soda") */
  subject: string | null;
  /** days off, as a weekday bitmask (bit 0 = Sunday) */
  rest_days: number;
  /** "a little each day": lower the limit by this much each week */
  limit_step: number | null;
  /** break pacts: today can only be answered the next morning */
  ask_next_morning: boolean;
  craving_plan: string | null;
  /** what the rules were before each edit, for anyone who joined under them (lib/edit.ts) */
  edits?: PactEdit[];
  /** the Explore idea it came from, and the level it started at */
  idea_id?: string | null;
  idea_level?: string | null;
}

/** Break pacts open today's question at 6pm (pact time), or not at all when they ask the next morning. */
export const ANSWER_FROM_HOUR = 18;

export function canAnswerToday(p: Pick<Pact, "kind" | "ask_next_morning" | "timezone">, now: Date = new Date()) {
  if (p.kind !== "break") return true;
  return !p.ask_next_morning && hourIn(p.timezone, now) >= ANSWER_FROM_HOUR;
}

export interface Member {
  user_id: string;
  joined_on: Day;
  joined_at: string;
  left_on: Day | null;
  name: string;
  avatar_url: string | null;
  /** their profile's timezone: their reminders and deadlines are worded on it */
  timezone?: string | null;
  /** their own number (build pacts): null is the pact's, 0 is any amount. Read it with numberOf(). */
  target?: number | null;
}

export interface Checkin {
  id: string;
  pact_id: string;
  user_id: string;
  day: Day;
  value: number | null;
  note: string | null;
  feel: 1 | 2 | 3 | null;
  /** logged the next day as a make-up, as opposed to just logged late */
  made_up: boolean;
  created_at: string;
}

export type Reaction = "heart" | "fire";

export interface Heart {
  checkin_id: string;
  from_user: string;
  /** a double-tap sends a heart, a triple-tap a fire */
  kind: Reaction;
  created_at: string;
}

export interface PactBundle {
  pact: Pact;
  /** current members */
  members: Member[];
  /** everyone who was ever in it (their days stay in the total) */
  allMembers: Member[];
  checkins: Checkin[];
  /** nudges sent today (pact timezone) */
  nudges: { from_user: string; to_user: string }[];
  /** every "I gave in" (break pacts) and "I didn't do it" (build pacts, where it changes nothing) */
  misses: { user_id: string; day: Day; created_at: string }[];
  /** days people changed from Activity, oldest first: what each said before */
  changes: DayChange[];
  /** hearts on check-ins, oldest first */
  hearts: Heart[];
  /** whether today can be answered yet (break pacts open at 6pm) */
  canAnswerToday: boolean;
  /** everyone's good days, and where the pact is (lib/good-days.ts) */
  goodDays: GoodDays;
  /** what came before, if it's been kept going (lib/rounds.ts) */
  before: Before;
  /** the stretch after this one, once someone added more days */
  next: NextStretch | null;
  today: Day;
  yesterday: Day;
}

export interface Me {
  id: string;
  name: string;
  timezone: string;
  avatar_url: string | null;
}

/** `at`: when this screen's data started loading, for components/fresh.tsx. */
export async function requireUser() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) redirect("/signin");
  return { supabase, userId: userId as string, email: (data?.claims?.email as string | undefined) ?? "", at: Date.now() };
}

export async function optionalUser() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return { supabase, userId: (data?.claims?.sub as string | undefined) ?? null, at: Date.now() };
}

type Row = Record<string, unknown>;

const PAGE = 1000;
/** PostgREST caps responses (max_rows), so page through anything that grows with time. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- any query builder
export async function fetchAll<T>(build: () => any): Promise<{ data: T[]; error: { message: string } | null }> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build().range(from, from + PAGE - 1);
    if (error) return { data: out, error };
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGE) return { data: out, error: null };
  }
}

/**
 * What came before these pacts and after them, in one query: `user`'s own pacts, or some `pacts`, or both. Uses the service
 * role, because a partner's number and the total between everyone include stretches the viewer wasn't in. For `user`
 * alone, the stretches they're in are left out: whoever asks for all their pacts has those already. Never send
 * what this returns to a browser: buildBefore() and onlyFor() turn it into what someone may see.
 */
export async function loadEarlier(o: { user?: string; pacts?: string[] }): Promise<EarlierData> {
  const { data, error } = await createAdminClient().rpc("earlier_stretches", { p_user: o.user ?? null, p_pacts: o.pacts ?? null });
  if (error) throw new Error(error.message);
  return data as EarlierData;
}

/**
 * Load pacts plus everything needed to render them in one parallel round-trip (RLS scopes to the caller's pacts; the admin pages pass the service-role client to load every pact).
 * `me`: also add up what came before each pact, for this person's screen, in the same round-trip.
 */
export async function loadBundles(supabase: SupabaseClient, pactIds?: string | string[], me?: string) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- narrows any query builder to the given pacts
  const scope = (q: any, col: string) => (pactIds === undefined ? q : typeof pactIds === "string" ? q.eq(col, pactIds) : q.in(col, pactIds));
  const [pacts, members, checkins, nudges, misses, hearts, changes, earlier] = await Promise.all([
    scope(supabase.from("pacts").select("*"), "id"),
    scope(supabase.from("pact_members").select("pact_id,user_id,joined_on,joined_at,left_on,target,profile:profiles(display_name,avatar_url,timezone)"), "pact_id"),
    fetchAll<Checkin>(() =>
      scope(supabase.from("checkins").select("id,pact_id,user_id,day,value,note,feel,made_up,created_at"), "pact_id")
        // newest day first (a late "log yesterday" must not count as the latest), then entry time
        .order("day", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id"),
    ),
    scope(supabase.from("nudges").select("pact_id,from_user,to_user,day").gte("day", addDays(todayIn("UTC"), -2)), "pact_id"),
    fetchAll<Row>(() => scope(supabase.from("misses").select("pact_id,user_id,day,created_at"), "pact_id").order("day").order("user_id")),
    fetchAll<Row>(() => scope(supabase.from("hearts").select("pact_id,checkin_id,from_user,kind,created_at"), "pact_id").order("created_at").order("checkin_id").order("from_user")),
    fetchAll<Row>(() =>
      scope(supabase.from("day_changes").select("pact_id,user_id,day,before,before_value,after,after_value,created_at"), "pact_id").order("created_at").order("id"),
    ),
    me ? loadEarlier({ user: me, pacts: typeof pactIds === "string" ? [pactIds] : pactIds }) : null,
  ]);
  for (const r of [pacts, members, checkins, nudges, misses, hearts, changes]) if (r.error) throw new Error(r.error.message);

  const loaded = ((pacts.data ?? []) as Pact[]).map((pact) => {
    const ms: Member[] = ((members.data ?? []) as Row[])
      .filter((m) => m.pact_id === pact.id)
      .map((m) => ({
        user_id: m.user_id as string,
        joined_on: m.joined_on as Day,
        joined_at: m.joined_at as string,
        left_on: (m.left_on as Day | null) ?? null,
        name: ((m.profile as { display_name?: string } | null)?.display_name || "Someone").trim(),
        avatar_url: (m.profile as { avatar_url?: string | null } | null)?.avatar_url ?? null,
        timezone: (m.profile as { timezone?: string | null } | null)?.timezone ?? null,
        target: m.target === null || m.target === undefined ? null : Number(m.target),
      }))
      .sort((a, b) => a.joined_at.localeCompare(b.joined_at));
    const cs = ((checkins.data ?? []) as Checkin[]).filter((c) => c.pact_id === pact.id).map((c) => ({ ...c, value: c.value === null ? null : Number(c.value) }));
    const calls = ((misses.data ?? []) as Row[])
      .filter((x) => x.pact_id === pact.id)
      .map((x) => ({ user_id: x.user_id as string, day: x.day as Day, created_at: x.created_at as string }));
    const inIt = ms.map((m) => ({ ...m, joined_day: todayIn(pact.timezone, new Date(m.joined_at)) }));
    return { pact, ms, cs, calls, inIt };
  });
  // on home, earlier stretches the viewer is in are among the pacts just loaded, and earlier_stretches() leaves them out
  const stretches = earlier && [
    ...loaded.map(({ pact, cs, calls, inIt }): EarlierStretch => ({ ...pact, members: inIt, checkins: cs, misses: calls, mine: true })),
    ...earlier.before,
  ];

  return loaded.map(({ pact, ms, cs, calls, inIt }): PactBundle => {
    const today = todayIn(pact.timezone);
    const nd = ((nudges.data ?? []) as Row[])
      .filter((n) => n.pact_id === pact.id && n.day === today)
      .map((n) => ({ from_user: n.from_user as string, to_user: n.to_user as string }));
    const before = stretches && me ? buildBefore(pact, stretches, me, today) : NOTHING_BEFORE;
    const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
    return {
      pact: { ...pact, target: pact.target === null ? null : Number(pact.target), limit_step: pact.limit_step === null ? null : Number(pact.limit_step) },
      members: ms.filter((m) => !m.left_on),
      allMembers: ms,
      checkins: cs,
      nudges: nd,
      misses: calls,
      changes: ((changes.data ?? []) as Row[])
        .filter((x) => x.pact_id === pact.id)
        .map((x) => ({
          user_id: x.user_id as string,
          day: x.day as Day,
          before: x.before as DayChange["before"],
          before_value: num(x.before_value),
          after: x.after as DayChange["after"],
          after_value: num(x.after_value),
          created_at: x.created_at as string,
        })),
      hearts: (hearts.data as Row[])
        .filter((h) => h.pact_id === pact.id)
        .map((h) => ({ checkin_id: h.checkin_id as string, from_user: h.from_user as string, kind: h.kind === "fire" ? "fire" : "heart", created_at: h.created_at as string })),
      canAnswerToday: canAnswerToday(pact),
      goodDays: goodDaysState({ pact, members: inIt, checkins: cs, misses: calls, today, before }),
      before: onlyFor(before, ms.map((m) => m.user_id)),
      next: earlier?.next.find((n) => n.previous_id === pact.id) ?? null,
      today,
      yesterday: addDays(today, -1),
    };
  });
}

export async function getMe(supabase: SupabaseClient, userId: string): Promise<Me> {
  const { data, error } = await supabase.from("profiles").select("id,display_name,timezone,avatar_url").eq("id", userId).maybeSingle();
  // a valid token for an account that no longer exists: start over instead of looping on /welcome
  if (!error && !data) redirect("/signin");
  return { id: userId, name: (data?.display_name ?? "").trim(), timezone: data?.timezone ?? "UTC", avatar_url: data?.avatar_url ?? null };
}

export async function getHome() {
  const { supabase, userId } = await requireUser();
  const [me, bundles] = await Promise.all([getMe(supabase, userId), loadBundles(supabase, undefined, userId)]);
  return { me, bundles };
}

export async function getPact(id: string): Promise<{ me: Me; bundle: PactBundle | null; at: number }> {
  const { supabase, userId, at } = await requireUser();
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { me: await getMe(supabase, userId), bundle: null, at };
  const [me, bundles] = await Promise.all([getMe(supabase, userId), loadBundles(supabase, id, userId)]);
  return { me, bundle: bundles[0] ?? null, at };
}
