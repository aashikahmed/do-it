import { describe, expect, it, vi } from "vitest";
import type { PactBundle } from "./data";
import { addDays } from "./dates";
import { dayKind, goodDaysState } from "./good-days";
import { buildBefore, type EarlierStretch } from "./rounds";
import { betweenText, breakTitle, didTheirPart, homeCards, inviteText, needsMe, notStartedText, owesYesterdayAnswer, pactName, progressText, statusLine, yesterdayAsk } from "./view";

// week.ts has its own tests: here it only matters that its note is used, and what's said around it
vi.mock("./week", async (original) => ({
  ...(await original<typeof import("./week")>()),
  weekNote: (g: PactBundle["goodDays"], u: string) => (g.people[u].week?.pace === "met" ? null : `${g.people[u].week?.togo} to go.`),
}));

const A = "a";
const B = "b";
const C = "c";
const NAMES: Record<string, string> = { [A]: "Aashik", [B]: "Sam Lee", [C]: "Jo" };
const START = "2026-11-01"; // a Sunday
/** the nth day of the pact, 1-based */
const d = (n: number) => addDays(START, n - 1);
const days = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

type Opts = {
  /** good days logged, by person: whoever is listed is in the pact */
  did: Record<string, number[]>;
  /** "I gave in", by person */
  gave?: Record<string, number[]>;
  joined?: Record<string, number>;
  left?: Record<string, number>;
  pact?: Record<string, unknown>;
};

/** the pact as its members see it on day `today` */
function on(today: number, { did, gave = {}, joined = {}, left = {}, pact: rules = {} }: Opts): PactBundle {
  const pact = { id: "p", title: "Run", emoji: "🏃", kind: "build", cadence: "daily", times_per_week: 7, duration_days: 30, start_date: START, measure: "none", target: null, limit_step: null, rest_days: 0, round: 1, ...rules };
  const allMembers = Object.keys(did).map((u) => ({ user_id: u, name: NAMES[u], joined_on: d(joined[u] ?? 1), joined_at: `${START}T09:00:00Z`, left_on: left[u] ? d(left[u]) : null, avatar_url: null }));
  const rows = (x: Record<string, number[]>) => Object.entries(x).flatMap(([user_id, ns]) => ns.map((n) => ({ user_id, day: d(n), value: null })));
  const input = { pact, members: allMembers, checkins: rows(did), misses: rows(gave), today: d(today) };
  return { ...input, allMembers, members: allMembers.filter((m) => !m.left_on), yesterday: d(today - 1), goodDays: goodDaysState(input as never) } as unknown as PactBundle;
}
const weekly = { cadence: "weekly", times_per_week: 3, duration_days: 28 };
const quit = { kind: "break", title: "No soda", subject: "Soda" };
const line = (b: PactBundle, me = A) => statusLine(b, me).text;

describe("daily build pacts", () => {
  it("on your own", () => {
    expect(statusLine(on(1, { did: { a: [] } }), A)).toEqual({ text: "Your turn today", tone: "act" });
    expect(statusLine(on(2, { did: { a: [1, 2] } }), A)).toEqual({ text: "Done. Invite someone to join you.", tone: "done" });
  });

  it("with other people", () => {
    expect(line(on(1, { did: { a: [], b: [] } }))).toBe("Nobody's in yet. Go first.");
    expect(line(on(1, { did: { a: [], b: [1] } }))).toBe("Sam did it. Your turn.");
    expect(line(on(2, { did: { a: [1], b: [1, 2] } }))).toBe("Sam did it. Your turn.");
    expect(statusLine(on(2, { did: { a: [1, 2], b: [1] } }), A)).toEqual({ text: "Done for today. Sam is still to go.", tone: "wait" });
    expect(line(on(2, { did: { a: [1, 2], b: [1], c: [1] } }))).toBe("Done for today. Sam and Jo are still to go.");
    expect(line(on(2, { did: { a: [1, 2], b: [1, 2] } }))).toBe("Everyone's in today");
  });

  it("offers yesterday without making it something to do", () => {
    const open = on(4, { did: { a: [1, 2] } });
    expect(yesterdayAsk(open, A)).toBe(true);
    expect(line(open)).toBe("Your turn today. You can still log yesterday.");
    const done = on(4, { did: { a: [1, 2, 4], b: [1, 2, 3, 4] } });
    expect(line(done)).toBe("Everyone's in today. You can still log yesterday.");
    expect(needsMe(done, A)).toBe(false);
    expect(line(on(4, { did: { a: [1, 2, 4] } }))).toBe("Done for today. You can still log yesterday.");
  });

  it("welcomes someone who joins later, and they can start right away", () => {
    const b = on(10, { did: { a: days(1, 9), b: [] }, joined: { b: 11 } });
    expect(statusLine(b, B)).toEqual({ text: "You're in. Check in for your first good day.", tone: "act" });
    expect(needsMe(b, B)).toBe(true);
    expect(line(b, A)).toBe("Nobody's in yet. Go first.");
  });

  it("says who hasn't started or has gone quiet, and waits on neither", () => {
    expect(statusLine(on(5, { did: { a: days(1, 5), b: [] } }), A)).toEqual({ text: "Done for today. Sam hasn't started yet.", tone: "done" });
    // nothing since day 3, a Tuesday
    expect(line(on(7, { did: { a: days(1, 7), b: [1, 2, 3] } }))).toBe("Done for today. Sam has been quiet since Wednesday.");
    expect(line(on(20, { did: { a: days(1, 20), b: [1, 2, 3] } }))).toBe("Done for today. Sam has been quiet since Nov 4.");
    expect(line(on(7, { did: { a: days(1, 7), b: [1], c: [1, 2] } }))).toBe("Done for today. Sam and Jo have been quiet for a while.");
  });
});

describe("weekly build pacts", () => {
  it("shows the pace until the target is met, and asks for nothing once today is logged", () => {
    const open = on(3, { did: { a: [1] }, pact: weekly });
    expect(statusLine(open, A)).toEqual({ text: "2 to go", tone: "act" });
    expect(needsMe(open, A)).toBe(true);
    const logged = on(3, { did: { a: [1, 3] }, pact: weekly });
    expect(statusLine(logged, A)).toEqual({ text: "1 to go", tone: "info" });
    expect(needsMe(logged, A)).toBe(false);
  });

  it("is only information once the target is out of reach", () => {
    expect(statusLine(on(7, { did: { a: [1] }, pact: weekly }), A)).toEqual({ text: "2 to go", tone: "info" });
  });

  it("met: extra days still count, and others who can't make it aren't mentioned", () => {
    const met = on(4, { did: { a: [1, 2, 3] }, pact: weekly });
    expect(line(met)).toBe("Target met this week. More days still count.");
    expect(needsMe(met, A)).toBe(false);
    expect(didTheirPart(met, A)).toBe(true);
    expect(line(on(4, { did: { a: [1, 2, 3], b: [1] }, pact: weekly }))).toBe("Target met this week. Sam is still to go.");
    expect(line(on(7, { did: { a: [1, 2, 3], b: [1] }, pact: weekly }))).toBe("Target met this week");
    expect(line(on(4, { did: { a: [1, 2, 3], b: [2, 3, 4] }, pact: weekly }))).toBe("Everyone met the target this week");
  });

  it("offers yesterday after a week that ended one short", () => {
    expect(line(on(8, { did: { a: [1, 2] }, pact: weekly }))).toBe("3 to go. You can still log yesterday.");
  });
});

describe("break pacts", () => {
  it("ask about yesterday, never about today", () => {
    const b = on(3, { did: { a: [1] }, pact: quit });
    expect(statusLine(b, A)).toEqual({ text: "How did yesterday go?", tone: "act" });
    expect([needsMe(b, A), owesYesterdayAnswer(b, A), yesterdayAsk(b, A)]).toEqual([true, true, false]);
    expect(needsMe(on(3, { did: { a: [1, 2] }, pact: quit }), A)).toBe(false);
  });

  it("count the days they have, whatever came between", () => {
    expect(line(on(1, { did: { a: [] }, pact: quit }))).toBe("A fresh start today");
    expect(line(on(5, { did: { a: [1, 2, 4] }, gave: { a: [3] }, pact: quit }))).toBe("One more makes 4");
    expect(line(on(5, { did: { a: [1, 2, 4, 5] }, gave: { a: [3] }, pact: quit }))).toBe("Done for today");
    expect(line(on(4, { did: { a: [1, 2] }, gave: { a: [3] }, pact: { ...quit, measure: "count", target: 2 } }))).toBe("One more makes 3");
    expect(line(on(4, { did: { a: [1, 2, 3] }, pact: quit }))).toBe("3 days without soda");
    expect(line(on(2, { did: { a: [1] }, pact: { ...quit, measure: "count", target: 2 } }))).toBe("1 day within your limit");
  });

  it("after giving in today, what they have is still theirs", () => {
    expect(line(on(4, { did: { a: [1, 2, 3] }, gave: { a: [4] }, pact: quit }))).toBe("Your 3 good days are still yours");
    expect(line(on(2, { did: { a: [1] }, gave: { a: [2] }, pact: quit }))).toBe("Your good day is still yours");
    expect(line(on(1, { did: { a: [] }, gave: { a: [1] }, pact: quit }))).toBe("Tomorrow is a new day");
  });

  it("weekly: the good days so far, never what's left to have", () => {
    const five = { ...quit, ...weekly, times_per_week: 5 };
    expect(line(on(5, { did: { a: [1, 2, 4] }, gave: { a: [3] }, pact: five }))).toBe("3 of 5 this week");
    expect(line(on(6, { did: { a: days(1, 5) }, pact: five }))).toBe("Target met this week");
  });

  it("days off ask for nothing", () => {
    // day 2 is a Monday
    const b = on(2, { did: { a: [1] }, pact: { ...quit, rest_days: 1 << 1 } });
    expect(line(b)).toBe("Day off today");
  });
});

describe("before the start and after the end", () => {
  it("upcoming", () => {
    expect(statusLine(on(-1, { did: { a: [] } }), A)).toEqual({ text: "Invite someone before it starts", tone: "info" });
    expect(line(on(0, { did: { a: [], b: [] } }))).toBe("Starts tomorrow with Sam");
    expect(needsMe(on(0, { did: { a: [] } }), A)).toBe(false);
  });

  it("ended: good days out of the days there were, and the total in a group", () => {
    const ten = { duration_days: 10 };
    expect(line(on(15, { did: { a: days(1, 8) }, pact: ten }))).toBe("8 good days in 10");
    expect(line(on(15, { did: { a: days(1, 8), b: [1, 2] }, pact: ten }))).toBe("8 good days in 10, and 10 between you");
    expect(needsMe(on(15, { did: { a: days(1, 8) }, pact: ten }), A)).toBe(false);
  });

  it("the last day can still be logged the day after", () => {
    const b = on(11, { did: { a: days(1, 9) }, pact: { duration_days: 10 } });
    expect(yesterdayAsk(b, A)).toBe(true);
    expect(line(b)).toBe("That was the last day. You can still log it.");
    expect(needsMe(b, A)).toBe(false);
  });
});

describe("progressText", () => {
  it("daily, and one that carried on", () => {
    expect(progressText(on(18, { did: { a: [] } }))).toBe("Day 18 of 30");
    expect(progressText(on(18, { did: { a: [] }, pact: { round: 2 } }))).toBe("Day 18 of 30");
    expect(progressText(on(40, { did: { a: [] } }))).toBe("Finished");
    expect(progressText({ ...on(31, { did: { a: [] } }), next: { mine: true } as PactBundle["next"] })).toBe("Up to Monday, Nov 30");
    expect(progressText({ ...on(31, { did: { a: [] } }), next: { mine: false } as PactBundle["next"] })).toBe("Finished");
    expect(progressText(on(0, { did: { a: [] } }))).toBe("Starts tomorrow");
  });

  it("weekly pacts name the week's end", () => {
    // weeks run Sunday to Saturday
    expect(progressText(on(9, { did: { a: [] }, pact: weekly }))).toBe("Week 2 of 4, ends Saturday");
    expect(progressText(on(14, { did: { a: [] }, pact: weekly }))).toBe("Week 2 of 4, last day");
  });
});

describe("betweenText", () => {
  it("only in a group, people who left included", () => {
    expect(betweenText(on(5, { did: { a: [1, 2] } }).goodDays)).toBe(null);
    expect(betweenText(on(1, { did: { a: [], b: [] } }).goodDays)).toBe(null);
    expect(betweenText(on(5, { did: { a: [1, 2], b: [1] }, left: { b: 3 } }).goodDays)).toBe("3 between you");
  });
});

describe("breakTitle", () => {
  it("says No for none at all, Less otherwise", () => {
    expect(breakTitle("Soda", "none")).toBe("No soda");
    expect(breakTitle("Coffee", "amount")).toBe("Less coffee");
    expect(breakTitle("Takeout", "days")).toBe("Less takeout");
    expect(breakTitle("TikTok", "none")).toBe("No TikTok");
  });
  it("is empty without a subject", () => {
    expect(breakTitle("  ", "none")).toBe("");
  });
});

describe("pactName", () => {
  it("uses the title for either kind", () => {
    expect(pactName({ kind: "build", title: " Push-ups " })).toBe("Push-ups");
    expect(pactName({ kind: "break", title: "No soda", subject: "soda" })).toBe("No soda");
  });
  it("names a break pact from its subject when there's no title", () => {
    expect(pactName({ kind: "break", title: "", subject: "soda", cadence: "daily", measure: "none" })).toBe("No soda");
    expect(pactName({ kind: "break", title: null, subject: "coffee", cadence: "daily", measure: "count" })).toBe("Less coffee");
    expect(pactName({ kind: "break", subject: "takeout", cadence: "weekly", measure: "none" })).toBe("Less takeout");
  });
  it("is empty only when there's nothing to go on", () => {
    expect(pactName({ kind: "build", title: "" })).toBe("");
    expect(pactName({ kind: "break", title: "", subject: null })).toBe("");
  });
});

describe("inviteText", () => {
  it("quotes a build pact's name", () => {
    expect(inviteText({ kind: "build", title: "Push-ups", emoji: "💪" })).toBe(`💪 Do "Push-ups" with me. Every good day counts.`);
  });
  it("says what a break pact gives up", () => {
    expect(inviteText({ kind: "break", title: "No soda", subject: "soda", emoji: "🥤", cadence: "daily", measure: "none" })).toBe(
      "🥤 Give up soda with me. Every good day counts.",
    );
    expect(inviteText({ kind: "break", title: "Less coffee", subject: "coffee", emoji: "☕", cadence: "daily", measure: "count" })).toBe(
      "☕ Cut down on coffee with me. Every good day counts.",
    );
    expect(inviteText({ kind: "break", title: "Less takeout", subject: "takeout", emoji: "🥡", cadence: "weekly", measure: "none" })).toBe(
      "🥡 Cut down on takeout with me. Every good day counts.",
    );
  });
  it("falls back to the title when a break pact has no subject", () => {
    expect(inviteText({ kind: "break", title: "No soda", subject: null, emoji: "🥤" })).toBe(`🥤 Do "No soda" with me. Every good day counts.`);
  });
  it("never leaves empty quotes", () => {
    const empty = [
      { kind: "build" as const, title: "", emoji: "🔥" },
      { kind: "break" as const, title: "", subject: "", emoji: "🔥" },
      { kind: "break" as const, title: "   ", subject: null, emoji: "🔥" },
    ];
    for (const p of empty) {
      const text = inviteText(p);
      expect(text).not.toContain('""');
      expect(text).toBe("🔥 Join my pact. Every good day counts.");
    }
    expect(inviteText({ title: "", emoji: "" })).toBe("Join my pact. Every good day counts.");
  });
});

describe("someone with no entry yet", () => {
  const made = "2026-11-10T09:00:00.123456+00:00";
  const text = (round: number, joined_at: string, yesterday = d(9), start = d(10)) => notStartedText({ pact: { round, created_at: made, start_date: start } as PactBundle["pact"], yesterday }, { joined_at });

  it("just joined, unless they came along from the stretch before", () => {
    expect(text(1, made)).toBe("Just joined");
    expect(text(2, made)).toBe("Not yet");
    // joined the second stretch with the link
    expect(text(2, "2026-11-10T11:30:00+00:00")).toBe("Just joined");
  });

  it("hasn't started, after a day or two", () => {
    expect(text(1, made, d(11))).toBe("Hasn't started yet");
    expect(text(2, made, d(11))).toBe("Hasn't started yet");
    // the days were added three days ahead: the first one isn't late
    expect(text(2, made, d(12), d(13))).toBe("Not yet");
  });
});

describe("home, when more days were added early", () => {
  const OLD = days(1, 30);
  /** the old stretch is days 1 to 30, the added one 31 to 60; `did`: A's good days, whichever they fall in */
  function home(today: number, did: number[], { rules = {}, nextMine = true, start = 31 }: { rules?: Record<string, unknown>; nextMine?: boolean; start?: number } = {}) {
    const upTo = did.filter((n) => n <= 30);
    const from = did.filter((n) => n >= start);
    const old = on(today, { did: { a: upTo, b: OLD }, pact: rules });
    old.next = { id: "q", previous_id: "p", start_date: d(start), duration_days: 30, mine: nextMine };
    const pact = { ...old.pact, id: "q", previous_id: "p", start_date: d(start), round: 2 };
    const members = old.members.map((m) => ({ ...m, joined_on: d(start) }));
    const stretch = { ...old.pact, members: old.allMembers, checkins: old.checkins, misses: old.misses, mine: true } as unknown as EarlierStretch;
    const before = buildBefore(pact, [stretch], A, d(today));
    const checkins = from.map((n) => ({ user_id: A, day: d(n), value: null }));
    const added = { ...old, pact, members, allMembers: members, checkins, misses: [], before, next: null, goodDays: goodDaysState({ pact, members, checkins, misses: [], today: d(today), before }) } as unknown as PactBundle;
    const bundles = nextMine ? [old, added] : [old];
    const cards = homeCards(bundles, A);
    return { old, added, cards, ids: { active: cards.active.map((b) => b.pact.id), ended: cards.ended.map((b) => b.pact.id) }, todo: cards.active.filter((b) => needsMe(b, A)).length };
  }

  it("shows the days still on until they're over", () => {
    expect(home(28, days(1, 27)).ids).toEqual({ active: ["p"], ended: [] });
    expect(home(30, days(1, 29)).ids).toEqual({ active: ["p"], ended: [] });
  });

  it("on the first added day shows only those, and says yesterday is still open, once", () => {
    const { ids, cards, todo, added } = home(31, days(1, 29));
    expect(ids).toEqual({ active: ["q"], ended: [] });
    expect(line(cards.active[0])).toBe("Nobody's in yet. Go first. You can still log yesterday.");
    expect(todo).toBe(1);
    // the answer goes to the stretch that day is in
    expect(added.before.yesterday).toEqual({ id: "p", day: d(30) });
    const logged = home(31, days(1, 30));
    expect(line(logged.cards.active[0])).toBe("Nobody's in yet. Go first.");
    expect(logged.todo).toBe(1);
    // today logged, yesterday not: nothing that has to be done
    expect(home(31, [...days(1, 29), 31]).todo).toBe(0);
  });

  it("break: the new card asks how yesterday went, and that's one thing to do", () => {
    const { ids, cards, todo } = home(31, days(1, 29), { rules: quit });
    expect(ids).toEqual({ active: ["q"], ended: [] });
    expect(statusLine(cards.active[0], A)).toEqual({ text: "How did yesterday go?", tone: "act" });
    expect(todo).toBe(1);
    expect(home(31, days(1, 30), { rules: quit }).todo).toBe(0);
  });

  it("someone who's only in the old one keeps its card", () => {
    const open = home(31, days(1, 29), { nextMine: false });
    expect(open.ids).toEqual({ active: ["p"], ended: [] });
    expect(line(open.cards.active[0])).toBe("That was the last day. You can still log it.");
    expect(home(31, days(1, 30), { nextMine: false }).ids).toEqual({ active: [], ended: ["p"] });
  });

  it("one card too when the added days were moved to start later", () => {
    expect(home(31, days(1, 29), { start: 33 }).ids).toEqual({ active: ["p"], ended: [] });
    expect(home(31, days(1, 30), { start: 33 }).ids).toEqual({ active: ["q"], ended: [] });
  });

  for (const rules of [{}, quit])
    it(`the second day is about the first added one (${"kind" in rules ? "break" : "build"})`, () => {
      const { ids, old, added, cards, todo } = home(32, days(1, 29), { rules });
      expect(ids).toEqual({ active: ["q"], ended: [] });
      expect(added.before.yesterday).toBeNull();
      expect(yesterdayAsk(old, A) || owesYesterdayAnswer(old, A)).toBe(false);
      expect(dayKind(added.goodDays, A, d(31))).toBe("empty");
      expect(yesterdayAsk(added, A) || owesYesterdayAnswer(added, A)).toBe(true);
      expect(line(cards.active[0])).toContain("yesterday");
      expect(todo).toBe(1);
      // every day is in exactly one of the two, and counted once
      const all = home(32, days(1, 32), { rules });
      const where = days(1, 60).map((n) => [all.old, all.added].filter((b) => dayKind(b.goodDays, A, d(n)) !== "out").length);
      expect(where).toEqual(days(1, 60).map(() => 1));
      expect(all.added.goodDays.people[A].total).toBe(32);
    });
});
