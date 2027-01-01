import { describe, expect, it } from "vitest";
import { addDays, type Day } from "./dates";
import { NOT_IDLE, goodDaysState, yesterdayOpen, type GoodDaysInput } from "./good-days";
import { askText, breakNews, checkinMessages, eveningText, finishedText, grouped, headsUpText, keptGoingText, remindersFor, yesterdayText } from "./push-rules";
import type { CheckinCore, MemberCore, MissCore, PactCore } from "./streak";

const A = "ana";
const B = "ben";
const C = "cleo";
const START = "2026-11-01"; // a Sunday
/** the nth day of the pact, 1-based */
const d = (n: number) => addDays(START, n - 1);
const on = (user_id: string, ...ns: number[]) => ns.map((n) => ({ user_id, day: d(n) }));
const run = (user_id: string, from: number, to: number) => on(user_id, ...Array.from({ length: to - from + 1 }, (_, i) => from + i));

const daily: PactCore = { kind: "build", cadence: "daily", times_per_week: 7, duration_days: 30, start_date: START, freezes_allowed: 3 };
const weekly: PactCore = { ...daily, cadence: "weekly", times_per_week: 3, duration_days: 28 };
const quit: PactCore = { ...daily, kind: "break" };
const quitWeekly: PactCore = { ...weekly, kind: "break", times_per_week: 5 };
const people = (...ids: string[]): MemberCore[] => ids.map((user_id) => ({ user_id, joined_on: START }));
const gym = { emoji: "🏋️", title: "Hit the gym" };

function at(pact: PactCore, day: number, members: MemberCore[], checkins: CheckinCore[] = [], misses: MissCore[] = []) {
  const x: GoodDaysInput = { pact, members, checkins, misses, today: d(day) };
  const g = goodDaysState(x);
  return { x, g, r: remindersFor(x, g) };
}
/** who hears about today, and who about yesterday */
const due = (...args: Parameters<typeof at>) => {
  const { r } = at(...args);
  return { today: Object.fromEntries(r.today), yesterday: [...r.yesterday] };
};

describe("daily build pacts", () => {
  it("asks about today until it's logged, and about yesterday while it's empty", () => {
    expect(due(daily, 5, people(A, B), [...run(A, 1, 4), ...run(B, 1, 3)])).toEqual({ today: { [A]: "day", [B]: "day" }, yesterday: [B] });
    expect(due(daily, 5, people(A, B), [...run(A, 1, 5), ...run(B, 1, 3), ...on(B, 5)])).toEqual({ today: {}, yesterday: [B] });
  });

  it("on the last day about today, the day after only about yesterday, then nothing", () => {
    expect(due(daily, 30, people(A), run(A, 1, 29))).toEqual({ today: { [A]: "day" }, yesterday: [] });
    expect(due(daily, 31, people(A), run(A, 1, 29))).toEqual({ today: {}, yesterday: [A] });
    expect(due(daily, 32, people(A), run(A, 1, 29))).toEqual({ today: {}, yesterday: [] });
  });

  it("leaves out people who haven't started, unless nobody has", () => {
    expect(due(daily, 3, people(A, B), on(A, 1, 2))).toEqual({ today: { [A]: "day" }, yesterday: [] });
    expect(due(daily, 1, people(A, B)).today).toEqual({ [A]: "day", [B]: "day" });
  });

  it("asks nothing on the day someone joins partway through, even when nobody has started", () => {
    const members = [...people(A), { user_id: B, joined_on: d(4) }];
    expect(due(daily, 3, members).today).toEqual({ [A]: "day" });
    expect(due(daily, 4, members)).toEqual({ today: { [A]: "day", [B]: "day" }, yesterday: [A] });
  });

  it("leaves out people who left", () => {
    expect(due(daily, 6, [...people(A), { user_id: B, joined_on: START, left_on: d(5) }], [...run(A, 1, 5), ...run(B, 1, 4)])).toEqual({ today: { [A]: "day" }, yesterday: [] });
  });
});

describe("people who went quiet", () => {
  it("aren't reminded while someone else carries on", () => {
    expect(due(daily, 9, people(A, B), [...run(A, 1, 8), ...on(B, 1)])).toEqual({ today: { [A]: "day" }, yesterday: [] });
  });

  it("nor once the other one stops too", () => {
    const checkins = [...run(A, 1, 8), ...on(B, 1)];
    expect(due(daily, 15, people(A, B), checkins)).toEqual({ today: { [A]: "day" }, yesterday: [A] });
    expect(due(daily, 15, people(A, B), [...checkins, ...on(B, 13)]).today).toEqual({ [B]: "day" });
  });

  it("nor again days later, when the other one stopped soon after them", () => {
    const checkins = [...run(A, 1, 4), ...run(B, 1, 6)];
    for (const day of [8, 9, 10, 11, 12]) expect(due(daily, day, people(A, B), checkins).today).toEqual({ [B]: "day" });
  });

  it("nor about yesterday on the day they come back", () => {
    for (const pact of [daily, quit]) {
      const checkins = [...run(A, 1, 8), ...on(B, 1)];
      expect(due(pact, 9, people(A, B), [...checkins, ...on(B, 9)]).yesterday).toEqual([]);
      // the day after, they're reminded like anyone else
      expect(due(pact, 11, people(A, B), [...run(A, 1, 10), ...on(B, 1, 9)]).yesterday).toEqual([B]);
    }
    expect(due(quit, 9, people(A, B), [...run(A, 1, 8), ...on(B, 1)], on(B, 9)).yesterday).toEqual([]);
    // nor on the day of their very first entry
    expect(due(daily, 5, people(A, B), [...run(A, 1, 4), ...on(B, 5)]).yesterday).toEqual([]);
    // logging today doesn't stop it for someone who wasn't quiet, or who had nobody carrying on without them
    expect(due(daily, 5, people(A, B), [...run(A, 1, 4), ...on(B, 1, 2, 3, 5)]).yesterday).toEqual([B]);
    expect(due(daily, 9, people(A), on(A, 1, 9)).yesterday).toEqual([A]);
  });

  it("nor on the day after the pact ends", () => {
    expect(due(daily, 31, people(A, B), [...run(A, 1, 29), ...on(B, 1)]).yesterday).toEqual([A]);
  });

  it("are reminded when they're on their own, or everyone stopped together", () => {
    expect(due(daily, 9, people(A), on(A, 1))).toEqual({ today: { [A]: "day" }, yesterday: [A] });
    expect(due(daily, 9, people(A, B), [...on(A, 1), ...on(B, 1)]).today).toEqual({ [A]: "day", [B]: "day" });
  });
});

describe("weekly build pacts", () => {
  it("only on days that are needed, and never once the week is met", () => {
    const w1 = on(A, 1, 3, 5);
    expect(due(weekly, 9, people(A), w1).today).toEqual({});
    expect(due(weekly, 12, people(A), w1).today).toEqual({ [A]: "tight" });
    expect(due(weekly, 12, people(A), [...w1, ...on(A, 12)]).today).toEqual({}); // today is logged
    expect(due(weekly, 14, people(A), [...w1, ...on(A, 8, 9)]).today).toEqual({ [A]: "tight" });
    expect(due(weekly, 14, people(A), [...w1, ...on(A, 8, 9, 10)]).today).toEqual({});
  });

  it("not when the target is out of reach, except on the last day of a silent week", () => {
    const w1 = on(A, 1, 3, 5);
    expect(due(weekly, 13, people(A), w1).today).toEqual({});
    expect(due(weekly, 14, people(A), w1).today).toEqual({ [A]: "silent" });
    expect(due(weekly, 14, people(A), [...w1, ...on(A, 8)]).today).toEqual({});
  });

  it("the silent week also reaches someone in a group, but only the first one", () => {
    const checkins = [...on(A, 1, 3, 5), ...on(B, 1, 3, 5, 8, 9, 10, 15, 16, 17)];
    expect(due(weekly, 14, people(A, B), checkins).today).toEqual({ [A]: "silent" });
    expect(due(weekly, 21, people(A, B), checkins).today).toEqual({});
    // never someone who hasn't started
    expect(due(weekly, 14, people(A, B), on(B, 1, 3, 5, 8, 9, 10)).today).toEqual({});
  });

  it("asks nothing in the week someone joined partway through", () => {
    const members = [...people(A), { user_id: B, joined_on: d(8) }];
    expect(due(weekly, 7, members).today).toEqual({ [A]: "silent" });
    expect(due(weekly, 8, members, on(B, 5, 6)).yesterday).toEqual([]);
  });

  it("about yesterday only when the week ended one short with it", () => {
    expect(due(weekly, 8, people(A), on(A, 1, 3)).yesterday).toEqual([A]);
    expect(due(weekly, 8, people(A), on(A, 1)).yesterday).toEqual([]);
    expect(due(weekly, 5, people(A), on(A, 1, 3)).yesterday).toEqual([]);
    expect(due(weekly, 29, people(A), on(A, 22, 23))).toEqual({ today: {}, yesterday: [A] });
  });
});

describe("break pacts", () => {
  it("never about today, about yesterday until they answer", () => {
    expect(due(quit, 5, people(A, B, C), [...run(A, 1, 3), ...run(B, 1, 4), ...run(C, 1, 3)], on(C, 4))).toEqual({ today: {}, yesterday: [A] });
    expect(due(quitWeekly, 7, people(A), on(A, 1))).toEqual({ today: {}, yesterday: [A] });
    expect(due({ ...quit, rest_days: 1 }, 9, people(A), run(A, 2, 7)).yesterday).toEqual([]);
    expect(due(quit, 31, people(A), run(A, 1, 29)).yesterday).toEqual([A]);
  });

  it("doesn't push someone who hasn't answered anything yet, though the screens ask them", () => {
    const mid = at(quit, 5, people(A, B), run(A, 1, 4));
    expect([yesterdayOpen(mid.g, B), [...mid.r.yesterday]]).toEqual([true, []]);
    const over = at(quit, 31, people(A, B), run(A, 1, 30));
    expect([yesterdayOpen(over.g, B), [...over.r.yesterday]]).toEqual([true, []]);
    // while nobody has answered, everyone is asked
    expect(due(quit, 2, people(A, B)).yesterday).toEqual([A, B]);
  });

  const news = (...args: Parameters<typeof at>) => {
    const { x, g, r } = at(...args);
    return breakNews(gym, x, g, r, (u) => u[0].toUpperCase() + u.slice(1));
  };

  it("tells a group how yesterday went, once everyone has answered", () => {
    expect(news(quit, 5, people(A, B), [...run(A, 1, 4), ...run(B, 1, 4)])).toEqual({ to: [A, B], title: "🏋️ You all made it through", body: "8 good days between you." });
    expect(news(quit, 5, people(A, B), [...run(A, 1, 4), ...run(B, 1, 3)], on(B, 4))).toEqual({
      to: [A],
      title: "🏋️ Ben had a tough day",
      body: "A quick message from you would help.",
    });
    expect(news(quit, 5, people(A, B), [...run(A, 1, 4), ...run(B, 1, 3)])).toBeNull();
    expect(news(quit, 5, people(A, B), [...run(A, 1, 3), ...run(B, 1, 3)], [...on(A, 4), ...on(B, 4)])).toBeNull();
  });

  it("coming back today changes nothing about yesterday's news", () => {
    const checkins = [...run(A, 1, 8), ...run(B, 1, 7), ...on(C, 1)];
    const before = news(quit, 9, people(A, B, C), checkins, on(B, 8));
    expect(before?.to).toEqual([A]);
    expect(news(quit, 9, people(A, B, C), [...checkins, ...on(C, 9)], on(B, 8))).toEqual(before);
  });

  it("over the day's limit is a tough day too", () => {
    expect(news({ ...quit, target: 2 }, 2, people(A, B), [{ user_id: A, day: d(1), value: 2 }, { user_id: B, day: d(1), value: 3 }])?.to).toEqual([A]);
  });

  it("not alone, not about a day off, not on the first day, and not about who went quiet", () => {
    expect(news(quit, 5, people(A), run(A, 1, 4))).toBeNull();
    expect(news({ ...quit, rest_days: 1 }, 9, people(A, B), [...run(A, 2, 8), ...run(B, 2, 8)])).toBeNull();
    expect(news(quit, 1, people(A, B))).toBeNull();
    expect(news(quit, 9, people(A, B, C), [...run(A, 1, 8), ...run(B, 1, 8), ...on(C, 1)])?.to).toEqual([A, B]);
    // nor does someone who hasn't answered yet hold it up
    expect(news(quit, 5, people(A, B, C), [...run(A, 1, 4), ...run(B, 1, 4)])?.to).toEqual([A, B]);
  });

  it("weekly: the morning after the week ends", () => {
    const both = [...run(A, 1, 7), ...run(B, 1, 5)];
    expect(news(quitWeekly, 7, people(A, B), both, on(B, 6))).toBeNull();
    expect(news(quitWeekly, 8, people(A, B), both, on(B, 6, 7))?.title).toBe("🏋️ You all made it through");
    expect(news(quitWeekly, 8, people(A, B), [...run(A, 1, 7), ...run(B, 1, 4)], on(B, 5, 6, 7))).toMatchObject({ to: [A], title: "🏋️ Ben had a tough week" });
  });
});

describe("words", () => {
  it("evening, daily", () => {
    const { g, r } = at(daily, 15, people(A, B), [...run(A, 1, 14), ...run(B, 1, 13)]);
    expect(eveningText(gym, g, A, r, "midnight", [])).toEqual({ title: "🏋️ Still time for Hit the gym", body: "One more makes 15. Check in before midnight." });
    expect(eveningText(gym, g, B, r, "4pm your time", ["Ana"]).body).toBe("Ana already did it. One more makes 14. Check in before 4pm your time. Saturday is still open too.");
    const first = at(daily, 1, people(A));
    expect(eveningText(gym, first.g, A, first.r, "midnight", []).body).toBe("Check in before midnight.");
  });

  it("weekly: evening and heads-up", () => {
    const w1 = on(A, 1, 3, 5);
    const two = at(weekly, 13, people(A), [...w1, ...on(A, 8)]);
    expect(eveningText(gym, two.g, A, two.r, "midnight", []).body).toBe("Your week ends tomorrow, so you need today and tomorrow. Check in before midnight.");
    expect(headsUpText(gym, two.g, A, "tight")).toEqual({ title: "🏋️ 2 to go, 2 days left", body: "Hit the gym: your week ends tomorrow, so you need today and tomorrow." });
    const last = at(weekly, 14, people(A), [...w1, ...on(A, 8, 9)]);
    expect(eveningText(gym, last.g, A, last.r, "midnight", [])).toEqual({ title: "🏋️ Last day of the week", body: "Hit the gym: one more before midnight makes 3 this week." });
    expect(headsUpText(gym, last.g, A, "tight").body).toBe("Hit the gym: one more today makes 3 this week.");
    const silent = at(weekly, 14, people(A), w1);
    expect(eveningText(gym, silent.g, A, silent.r, "midnight", []).body).toBe("Nothing logged for Hit the gym this week. Today still counts, until midnight.");
    expect(headsUpText(gym, silent.g, A, "silent").body).toBe("Nothing logged for Hit the gym this week. Today still counts.");
  });

  it("yesterday", () => {
    expect(yesterdayText(gym, at(daily, 5, people(A)).g, "midnight")).toEqual({ title: "🏋️ Wednesday is still open", body: "Hit the gym: if you did it, you can still log it. You have until midnight." });
    expect(askText(gym, at(quit, 5, people(A), run(A, 1, 3)).g, A, "midnight")).toEqual({ title: "🏋️ How did yesterday go?", body: "A good day makes 4. You have until midnight to answer." });
    expect(askText(gym, at(quit, 2, people(A)).g, A, "midnight").body).toBe("You have until midnight to answer.");
  });

  it("finished: their own number, the total only in a group, and no habit on a break pact", () => {
    expect(finishedText(gym, at(daily, 31, people(A), run(A, 1, 24)).g, A)).toEqual({ title: "🏋️ 30 days of Hit the gym, done", body: "24 good days in 30. Keep going?" });
    expect(finishedText(gym, at(weekly, 29, people(A, B), [...run(A, 1, 12), ...run(B, 1, 8)]).g, B)).toEqual({ title: "🏋️ 4 weeks of Hit the gym, done", body: "8 good days in 28, 20 between you. Keep going?" });
    expect(finishedText(gym, at({ ...quit, rest_days: 1 }, 31, people(A), run(A, 2, 5)).g, A)).toEqual({ title: "🏋️ 30 days, done", body: "4 good days in 25. Keep going?" });
  });

  it("finished without a good day: no total and no grade", () => {
    const body = "It's over for now. Start again whenever you like.";
    expect(finishedText(gym, at(daily, 31, people(A, B)).g, A).body).toBe(body);
    expect(finishedText(gym, at(daily, 31, people(A, B), run(B, 1, 9)).g, A).body).toBe(body);
  });

  it("sends the same words together", () => {
    expect(grouped([A, B, C], (u) => ({ title: "t", body: u === B ? "b" : "x" }))).toEqual([{ title: "t", body: "x", to: [A, C] }, { title: "t", body: "b", to: [B] }]);
  });
});

describe("after a check-in", () => {
  const says = (day: Day, ...args: Parameters<typeof at>) => {
    const { x, g } = at(...args);
    return checkinMessages(gym, x, g, { actor: A, name: "Ana", day, did: "", until: () => "midnight" }).map((m) => [m.to, m.title, m.body]);
  };

  it("tells whoever hasn't logged that it's their turn", () => {
    expect(says(d(3), daily, 3, people(A, B), [...run(A, 1, 3), ...run(B, 1, 2)])).toEqual([[[B], "🏋️ Ana just did it", "Hit the gym. Your turn."]]);
    expect(says(d(3), daily, 3, people(A), run(A, 1, 3))).toEqual([]);
  });

  it("says when everyone's in, once, with nobody hearing twice", () => {
    expect(says(d(2), daily, 2, people(A, B), [...run(A, 1, 2), ...run(B, 1, 2)])).toEqual([[[B], "🏋️ Everyone's in", "Ana was the last one in. 4 good days between you on Hit the gym."]]);
    // someone quiet doesn't hold it up, but still hears it's their turn
    expect(says(d(9), daily, 9, people(A, B, C), [...run(A, 1, 9), ...run(B, 1, 9), ...on(C, 1)]).map((m) => [m[0], m[1]])).toEqual([
      [[B], "🏋️ Everyone's in"],
      [[C], "🏋️ Ana just did it"],
    ]);
  });

  it("weekly: everyone's in when the last one reaches the target, not again after it", () => {
    const ben = on(B, 1, 2, 3);
    expect(says(d(4), weekly, 4, people(A, B), [...on(A, 1, 3, 4), ...ben])[0][1]).toBe("🏋️ Everyone's in");
    expect(says(d(5), weekly, 5, people(A, B), [...on(A, 1, 3, 4, 5), ...ben])).toEqual([[[B], "🏋️ Ana checked in", "7 good days between you on Hit the gym."]]);
  });

  it("yesterday: tells whoever can still log it, or everyone once the day is complete", () => {
    expect(says(d(3), daily, 4, people(A, B), [...run(A, 1, 3), ...run(B, 1, 2)])).toEqual([
      [[B], "🏋️ Ana logged Tuesday", "Hit the gym. If you did it too, you can still log it, until midnight."],
    ]);
    expect(says(d(3), daily, 4, people(A, B), [...run(A, 1, 3), ...run(B, 1, 3)])).toEqual([[[B], "🏋️ Ana logged Tuesday", "6 good days between you on Hit the gym."]]);
    expect(says(d(3), weekly, 4, people(A, B), [...on(A, 1, 3), ...on(B, 1)])).toEqual([]);
    expect(says(d(7), weekly, 8, people(A, B), [...on(A, 1, 3, 7), ...on(B, 1, 2, 3)])[0][1]).toBe("🏋️ Ana logged Saturday");
  });
});

describe("keep going", () => {
  const before = { good: { [A]: 24, [B]: 20 }, between: 50, idle: { [A]: NOT_IDLE, [B]: NOT_IDLE } };
  const with_ = (day: number, checkins: CheckinCore[], members = people(A, B)) => {
    const x: GoodDaysInput = { pact: daily, members, checkins, misses: [], today: d(day), before };
    const g = goodDaysState(x);
    return { x, g, r: remindersFor(x, g) };
  };

  it("counts on from before", () => {
    expect(finishedText(gym, with_(31, run(A, 1, 27)).g, A).body).toBe("27 more good days in 30, which makes 51. 77 between you. Keep going?");
    const { g, r } = with_(3, run(A, 1, 2));
    expect(eveningText(gym, g, A, r, "midnight", []).body).toContain("makes 27");
  });

  it("the first day asks everyone who came along, also once someone has gone first", () => {
    expect([...with_(1, on(A, 1)).r.today.keys()]).toEqual([B]);
    // and someone new is left alone until they start
    expect([...with_(1, on(A, 1), people(A, B, C)).r.today.keys()]).toEqual([B]);
  });

  it("after days off, asks no more than a new pact would", () => {
    const gap = { good: before.good, between: before.between };
    for (const pact of [daily, weekly, quit])
      for (let day = 1; day <= 10; day++)
        for (const checkins of [[], on(A, 1), run(A, 1, 9), [...on(A, 1, 2), ...on(B, 3)]]) {
          const x: GoodDaysInput = { pact, members: people(A, B), checkins: checkins.filter((c) => c.day <= d(day)), misses: [], today: d(day) };
          expect(remindersFor({ ...x, before: gap }, goodDaysState({ ...x, before: gap }))).toEqual(remindersFor(x, goodDaysState(x)));
        }
  });

  it("says when yesterday is still open in the stretch before", () => {
    const { g, r } = with_(1, []);
    expect(eveningText(gym, g, A, r, "midnight", [], true).body).toMatch(/Saturday is still open too\.$/);
  });

  it("tells the others, and never what a break pact is about", () => {
    const next = { ...gym, kind: "build" as const, cadence: "daily" as const, duration_days: 30, start_date: d(5) };
    expect(keptGoingText(next, "Ana", d(2), [], false)).toEqual({ title: "🏋️ Hit the gym keeps going", body: "Ana added 30 more days, from Thursday. You're in, and your good days carry on." });
    expect(keptGoingText({ ...next, start_date: d(2) }, "Ana", d(2), ["20 pages (was 10 pages)"], false).body).toBe("Ana added 30 more days, starting today. You're in, and your good days carry on. 20 pages (was 10 pages).");
    expect(keptGoingText({ ...next, cadence: "weekly", duration_days: 28 }, "Ana", d(4), [], true).body).toBe("Ana added 4 more weeks, from tomorrow. You're in, and your good days carry on. Weeks run Thursday to Wednesday.");
    const soda = keptGoingText({ ...next, title: "No soda", emoji: "🥤", kind: "break" }, "Ana", d(2), ["Up to 2 sodas a day"], false);
    expect(soda.title).toBe("🥤 30 more days");
    expect(soda.body).toBe("Ana added 30 more days, from Thursday. You're in, and your good days carry on. The rules changed, so have a look.");
  });
});
