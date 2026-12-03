import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * Someone tapped an announcement push. The service worker posts here with the device's cookies, so the open is
 * logged as whoever is signed in on it (RLS: only your own row). Signed out, or a bad id: nothing to log.
 */
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as { id?: unknown } | null;
  const id = body?.id;
  if (typeof id !== "number" || !Number.isSafeInteger(id) || id < 1) return new NextResponse(null, { status: 400 });
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) return new NextResponse(null, { status: 204 });
  await supabase.from("ui_events").insert({ name: "announce_open", announcement_id: id });
  return new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}
