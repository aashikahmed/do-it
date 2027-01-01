import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addDays, type Day } from "@/lib/dates";
import { GET } from "./route";

// The route against an in-memory database: every push goes through the claim logs, whatever hour it runs.

type Row = Record<string, unknown>;
const KEYS: Record<string, string[]> = { reminder_log: ["pact_id", "user_id", "day"], checkin_notify_log: ["pact_id", "user_id", "day", "kind"] };
let db: Record<string, Row[]> = {};
let broken: string | null = null;
let sent: { at: string; to: string; title: string; body: string; url?: string }[] = [];

/** just enough of the Supabase client for this route */
function table(name: string) {
  const rows = (db[name] ??= []);
  const tests: ((r: Row) => boolean)[] = [];
  const q = {
    select: () => q,
    order: () => q,
    in: (k: string, v: unknown[]) => (tests.push((r) => v.includes(r[k])), q),
    lte: (k: string, v: string) => (tests.push((r) => String(r[k]) <= v), q),
    gte: (k: string, v: string) => (tests.push((r) => String(r[k]) >= v), q),
    range: async () => (broken === name ? { data: null, error: { message: "timeout" } } : { data: rows.filter((r) => tests.every((t) => t(r))), error: null }),
    delete: () => ({ lt: async () => ({}) }),
    insert: async (r: Row) => (rows.push(r), { error: null }),
    upsert: (add: Row[]) => {
      const key = (r: Row) => KEYS[name].map((k) => r[k]).join("|");
      const fresh = add.filter((r) => !rows.some((x) => key(x) === key(r)));
      rows.push(...fresh);
      return { select: async () => ({ data: fresh, error: null }) };
    },
  };
  return q;
}

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ from: table }) }));
vi.mock("@/lib/data", () => ({ fetchAll: async (build: () => { range: () => Promise<{ data: Row[] | null; error: unknown }> }) => build().range().then((r) => ({ data: r.data ?? [], error: r.error })),
  // earlier_stretches(): every stretch before these pacts, with everyone's rows
  loadEarlier: async ({ pacts }: { pacts: string[] }) => {
    const before: Row[] = [];
    for (const id of pacts) {
      for (let p = db.pacts.find((x) => x.id === id); (p = db.pacts.find((x) => x.id === p!.previous_id)); ) if (!before.some((x) => x.id === p!.id)) before.push({ ...p, ...Object.fromEntries(["members", "checkins", "misses"].map((k) => [k, (db[k === "members" ? "pact_members" : k] ?? []).filter((r) => r.pact_id === p!.id)])) });
    }
    return { before, next: [] };
  },
}));
vi.mock("@/lib/announce-send", () => ({ sendDueAnnouncements: async () => ({ sent: 0, failed: 0 }) }));
vi.mock("@/lib/push", () => ({
  sendPush: async (ids: string[], p: { title: string; body: string; url?: string }) => {
    for (const to of ids) sent.push({ at: new Date().toISOString(), to, title: p.title, body: p.body, url: p.url });
    return { sent: ids.length, failed: 0 };
  },
}));

const START = "2026-11-01"; // a Sunday
const d = (n: number) => addDays(START, n - 1);
const pact = (over: Row = {}) => ({ id: "p", title: "Read", emoji: "📖", kind: "build", cadence: "daily", times_per_week: 7, duration_days: 14, start_date: START, timezone: "UTC", created_at: `${START}T00:00:00Z`, ...over });
const member = (user_id: string, over: Row = {}) => ({ pact_id: "p", user_id, joined_on: START, left_on: null, profile: { display_name: user_id, timezone: "UTC" }, ...over });
const log = (user_id: string, ...days: number[]) => days.map((n) => ({ pact_id: "p", user_id, day: d(n) }));

async function runAt(day: Day, hour: number) {
  vi.setSystemTime(new Date(`${day}T${String(hour).padStart(2, "0")}:00:05Z`));
  return GET(new NextRequest("http://localhost/api/cron/reminders", { headers: { authorization: "Bearer test" } }));
}
/** every hour of the pact's nth to mth day */
async function hours(from: number, to: number) {
  for (let n = from; n <= to; n++) for (let h = 0; h < 24; h++) await runAt(d(n), h);
}
const got = () => sent.map((s) => `${s.at.slice(8, 13)} ${s.to}: ${s.title}`);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.stubEnv("CRON_SECRET", "test");
  vi.spyOn(console, "error").mockImplementation(() => {});
  db = { pacts: [pact()], pact_members: [member("ana"), member("ben")], checkins: [], misses: [] };
  broken = null;
  sent = [];
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("the reminder cron", () => {
  it("sends each push once a day, at 9am and 8pm", async () => {
    db.checkins = [...log("ana", 1, 2, 3, 4), ...log("ben", 1, 2)];
    await hours(4, 4);
    expect(got()).toEqual(["04T09 ben: 📖 Tuesday is still open", "04T20 ben: 📖 Still time for Read"]);
  });

  it("sends nothing again when the old version already did that day", async () => {
    db.checkins = [...log("ana", 1, 2), ...log("ben", 1, 2)];
    db.checkin_notify_log = ["ana", "ben"].map((user_id) => ({ pact_id: "p", user_id, day: d(3), kind: "makeup" }));
    db.reminder_log = ["ana", "ben"].map((user_id) => ({ pact_id: "p", user_id, day: d(4) }));
    await hours(4, 4);
    expect(got()).toEqual([]);
  });

  it("weekly: one heads-up and one evening push, on the tight day and the silent last day", async () => {
    db.pacts = [pact({ cadence: "weekly", times_per_week: 3 })];
    db.pact_members = [member("ana")];
    await hours(1, 7);
    expect(got()).toEqual(["05T09 ana: 📖 3 to go, 3 days left", "05T20 ana: 📖 Still time for Read", "07T09 ana: 📖 Last day of the week", "07T20 ana: 📖 Last day of the week"]);
    expect(db.checkin_notify_log.map((r) => [r.kind, r.day])).toEqual([["week_tight", d(7)], ["week_quiet", d(7)]]);
  });

  it("break: one morning push, no evening one, and never the habit", async () => {
    db.pacts = [pact({ kind: "break", title: "No soda", subject: "soda" })];
    db.checkins = [...log("ana", 1, 2), ...log("ben", 1)];
    db.misses = log("ben", 2);
    await hours(2, 4);
    expect(got()).toEqual([
      "02T09 ana: 📖 You all made it through",
      "02T09 ben: 📖 You all made it through",
      "03T09 ana: 📖 ben had a tough day",
      "04T09 ana: 📖 How did yesterday go?",
      "04T09 ben: 📖 How did yesterday go?",
    ]);
    expect(sent.some((s) => /soda/i.test(s.title + s.body))).toBe(false);
  });

  it("finishes the morning after, a day later when the last day is still open", async () => {
    const days = Array.from({ length: 13 }, (_, i) => i + 1);
    db.checkins = [...log("ana", ...days, 14), ...log("ben", ...days)];
    await hours(15, 17);
    expect(got()).toEqual(["15T09 ben: 📖 Saturday is still open", "16T09 ana: 📖 14 days of Read, done", "16T09 ben: 📖 14 days of Read, done"]);
    expect(sent.map((s) => s.body).slice(1)).toEqual(["14 good days in 14, 27 between you. Keep going?", "13 good days in 14, 27 between you. Keep going?"]);
  });

  it("doesn't mention yesterday to someone who said they didn't do it", async () => {
    db.pact_members = [member("ana")];
    db.checkins = log("ana", 1);
    db.misses = log("ana", 2);
    await hours(3, 3);
    expect(sent.map((s) => s.body)).toEqual(["One more makes 2. Check in before midnight."]);
  });

  it("break: someone who never answered gets no question, and doesn't hold up the finish", async () => {
    db.pacts = [pact({ kind: "break", title: "No soda", subject: "soda" })];
    db.checkins = log("ana", ...Array.from({ length: 14 }, (_, i) => i + 1));
    await hours(13, 16);
    expect(got()).toEqual(["15T09 ana: 📖 14 days, done", "15T09 ben: 📖 14 days, done"]);
  });

  it("sends nothing when the check-ins can't be loaded", async () => {
    broken = "checkins";
    expect((await runAt(d(4), 20)).status).toBe(500);
    expect(got()).toEqual([]);
  });

  describe("kept going, from the 15th", () => {
    const both = (over: Row = {}) => {
      db.pacts = [pact(over), pact({ ...over, id: "q", previous_id: "p", start_date: d(15) })];
      db.pact_members = ["p", "q"].flatMap((pact_id) => ["ana", "ben"].map((u) => member(u, { pact_id, joined_on: pact_id === "q" ? d(15) : START })));
    };
    const first = Array.from({ length: 13 }, (_, i) => i + 1);

    it("nobody hears it's over, and the pushes are the ones a day in the middle has", async () => {
      both();
      db.checkins = [...log("ana", ...first, 14), ...log("ben", ...first)];
      await hours(15, 15);
      expect(got()).toEqual(["15T09 ben: 📖 Saturday is still open", "15T20 ana: 📖 Still time for Read", "15T20 ben: 📖 Still time for Read"]);
      expect(sent[1].body).toBe("One more makes 15. Check in before midnight.");
      expect(sent[2].body).toBe("One more makes 14. Check in before midnight. Saturday is still open too.");
    });

    it("opens the stretch the day is in, and the second day is only about the first added one", async () => {
      for (const kind of ["build", "break"]) {
        sent = [];
        both({ kind, subject: "soda" });
        db.checkin_notify_log = [];
        db.reminder_log = [];
        db.checkins = [...log("ana", ...first), ...log("ben", ...first, 14), { pact_id: "q", user_id: "ben", day: d(15) }];
        await runAt(d(15), 9);
        expect(sent.filter((s) => s.to === "ana").map((s) => s.url)).toEqual(["/p/p"]);
        sent = [];
        await runAt(d(16), 9);
        expect(sent.filter((s) => s.to === "ana").map((s) => s.url)).toEqual(["/p/q"]);
        expect(sent.some((s) => s.url === "/p/p")).toBe(false);
      }
    });

    it("someone who went quiet stays left alone, also when the others stop, until they log something", async () => {
      both();
      db.checkins = [...log("ana", ...first, 14), ...log("ben", ...first.slice(0, 5)), { pact_id: "q", user_id: "ana", day: d(15) }];
      await hours(15, 21);
      expect(got().filter((x) => x.includes("ben"))).toEqual([]);
      expect(got().filter((x) => x.includes("ana")).length).toBeGreaterThan(0);
      db.checkins.push({ pact_id: "q", user_id: "ben", day: d(22) });
      await hours(23, 23);
      expect(got().filter((x) => x.includes("ben"))).toEqual(["23T20 ben: 📖 Still time for Read"]);
    });

    it("yesterday alone is asked about in the morning, once", async () => {
      both();
      db.checkins = [...log("ana", ...first, 14), ...log("ben", ...first), ...log("ana", 15), ...log("ben", 15)].map((c, i) => (i > 26 ? { ...c, pact_id: "q" } : c));
      await hours(15, 16);
      expect(got()).toEqual(["15T09 ben: 📖 Saturday is still open", "16T20 ana: 📖 Still time for Read", "16T20 ben: 📖 Still time for Read"]);
    });

    it("break: the last day is asked about the next morning, and never the habit", async () => {
      both({ kind: "break", title: "No soda", subject: "soda" });
      db.checkins = [...log("ana", ...first), ...log("ben", ...first)];
      await hours(15, 15);
      expect(got()).toEqual(["15T09 ana: 📖 How did yesterday go?", "15T09 ben: 📖 How did yesterday go?"]);
      expect(sent.some((s) => /soda/i.test(s.title + s.body))).toBe(false);
    });
  });

  it("writes no freezes", async () => {
    db.checkins = [...log("ana", 1, 2, 3, 4, 5, 6), ...log("ben", 1)];
    await hours(1, 8);
    expect(Object.keys(db)).not.toContain("freezes");
  });
});
