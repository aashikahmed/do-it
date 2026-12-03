"use client";

import { getBrowserClient } from "./supabase/client";

const seen = new Set<string>();

/** Someone tapped a partner's avatar (no profile view exists yet; this measures whether people want one). */
export function logAvatarTap(pactId: string, targetUser: string) {
  // once per person per page visit; repeated taps on the same face aren't extra signal
  const key = `${pactId}:${targetUser}`;
  if (seen.has(key)) return;
  seen.add(key);
  void getBrowserClient()
    .from("ui_events")
    .insert({ name: "avatar_tap", pact_id: pactId, target_user: targetUser })
    .then(({ error }) => {
      if (error) seen.delete(key);
    });
}

export type ViewEvent = "explore_open" | "idea_view";

/**
 * Someone opened Explore, or an idea's page. Once per browser session (per idea for idea_view), signed-in people
 * only: the admin Ideas page counts people, so repeats add nothing. Never throws, never retries.
 */
export async function logView(name: ViewEvent, ideaId?: string) {
  const key = `doit-seen:${name}:${ideaId ?? ""}`;
  try {
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
  } catch {
    // storage off: log anyway, it's counted per person
  }
  const supabase = getBrowserClient();
  const { data } = await supabase.auth.getSession();
  if (!data.session) return;
  const { error } = await supabase.from("ui_events").insert({ name, idea_id: ideaId ?? null });
  if (error) {
    try {
      sessionStorage.removeItem(key);
    } catch {}
  }
}
