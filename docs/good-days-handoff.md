# Good days: handoff for pull request 1

Temporary: the coordinator deletes this before the pull request. `docs/good-days.md` is the spec and wins over this file. Line numbers are from the commit that added this file.

## What's there now

`lib/good-days.ts` holds the rules (pure, tested). Every `PactBundle` carries the result as `b.goodDays`, next to `b.state`. `lib/rounds.ts` has good-day totals next to the old fields. Nothing reads them on screen yet, apart from `buildTokens()` sharing the day rule.

```ts
goodDaysState({ pact, members: allMembers, checkins, misses, today }): GoodDays

GoodDays {
  kind, cadence, perWeek, phase, today, startDate, endDate, dayNumber
  people: Record<userId, PersonDays>   // everyone who was ever in it
  between: number                      // the total, people who left included
  possible: { soFar, total }           // days one person could have, days off left out
  week: { number, of, start, end, daysLeft } | null      // weekly pacts, while active
}
PersonDays {
  good: number
  days: DayKind[]                      // "good" | "bad" | "empty" | "off" | "today" | "ahead" | "out", first day to last
  here, started: boolean
  quietSince: Day | null
  week: { count, target, togo, room, pace: "met" | "ok" | "tight" | "out" } | null
}

dayKind(g, userId, day)                // "out" for anything outside
yesterdayOpen(g, userId)               // worth asking them about yesterday
canRemind(g, userId)                   // cron only: may we push them a reminder
backOnIt(g, userId, day = today)       // a good day on `day` is a comeback
goodDaysAfter(input, userId, answers)  // previews: the number after these answers
goodDaysText(n)                        // "15 good days"
answersBy(pact, checkins, misses)      // the day rule itself; buildTokens() uses it
```

```ts
const g = b.goodDays;
const mine = g.people[me];
// hero: mine.good, "good days", `Day ${g.dayNumber} of ${b.pact.duration_days}`, `${g.between} between you`
// the total only in a group: Object.keys(g.people).length > 1

// celebration, worked out from the bundle before saving
const today = dayKind(g, me, b.today);
const n = mine.good + (today === "good" ? 0 : 1);
const title = backOnIt(g, me) ? `Back on it. That's ${goodDaysText(n)}.` : goodDaysText(n);

// a preview. allMembers, not members: the total needs people who left
const x = { pact: b.pact, members: b.allMembers, checkins: b.checkins, misses: b.misses, today: b.today };
goodDaysAfter(x, me, [{ day, did: true, value }]);

// lanes: paint days[i] === "good" from i to i + 1, "off" faint, leave the rest
// recap: `${mine.good} good days in ${g.possible.total}`
// roster: !p.started ? "Hasn't started yet" : p.quietSince ? `Quiet since ${weekday}` : ...
```

Things to know:
- `today` means nothing logged yet. Once it's answered, today is `good` or `bad`.
- `b.pact` with the viewer's own number (`withOwnNumber`) changes nothing here: numbers don't decide build days.
- The browser gets `b.goodDays` ready-made. Don't recompute it in a component, except through `goodDaysAfter()`.
- Yesterday can be *logged* whenever it's inside the pact and has no check-in (`canLogYesterday()`, pact-view.tsx:665). `yesterdayOpen()` is narrower: when to *ask* about it.
- `quietSince` is more than 7 days ago for long silences, so use a date rather than a weekday then.
- `Series` has `good` and `between`; each `RoundSummary` has `good`, `possible` and `between`.
- The cast bundle in `lib/view.test.ts:11` has no `goodDays`. Add it when `view.ts` starts reading it.

## Who owns what

One owner per file. If you need a change in someone else's file, ask the coordinator.

| Shared file | Owner | Why |
|---|---|---|
| `lib/view.ts` + test | B, home | `statusLine()`, `progressText()`, `needsMe()` and `inviteText()` are its bulk |
| `lib/lanes.ts`, `components/lanes.tsx` + test | B, home | the pact page only calls `buildLanes()` |
| `lib/week.ts` + test, `components/week-strip.tsx` | C, cron | mostly push wording; the screens read the notes |
| `lib/activity.ts` + test, `components/avatar.tsx` | A, pact page | previews and Activity live there |
| `app/actions.ts`, `lib/client-actions.ts` | C, cron | mostly pushes |
| `lib/rounds.ts` + test | A, pact page | `keptCount()`, `kept`, `best` and `total` go once A and C stop using them |
| `lib/good-days.ts` + test, `lib/data.ts` | coordinator | the seam between all three |
| `README.md`, `CLAUDE.md`, `CONTRIBUTING.md` | coordinator, last | they describe the result |

So nobody waits, build against these signatures from the start:

- `week.ts` (C): `weekNote(g: GoodDays, userId, name?): string | null`, null when the target is met, when there's no week, or for break pacts. `weekDays(g: GoodDays, userId): WeekDays | null`. `weekOutlook()`, `weekAtRisk()`, `ShortOutcome` and `WeekPace` go. `daysNeeded()` takes `{ room, doneToday, end }` as now. The date helpers don't change.
- `view.ts` (B): `statusLine(b, me)`, `progressText(b)`, `needsMe(b, me)`, `answerOn()`, `owesYesterdayAnswer()` (now `yesterdayOpen()` for break pacts) and `didTheirPart()` keep their signatures. A new `yesterdayAsk(b, me)` replaces `owesMakeUp()` for build pacts. `makeUpLabel()`, `lateOutcome()`, `pausingSoon()`, `othersRiskingChain()`, `othersOwingMakeUp()`, `quietSpan()`, `isPaused()`, `isStarting()`, `hasStarted()`, `chainCountsText()`, `streakUnit()`, `myFreezes()`, `freezeOffer()` and `missOutcome()` go.
- `lanes.ts` (B): `buildLanes({ pact, goodDays, members, me, today, light })`. `Lane.kept` becomes `Lane.good`. `create-flow.tsx:447` builds a model by hand, so it changes too (also B).
- `actions.ts` (C): `setDay()` without `freeze`, returning plain `ActionResult`. `callMiss(pactId, { when })` for break pacts only. `checkIn()` without `madeUp`. `takeBackMiss()` returning plain `ActionResult`. `applyFreeze()` goes. `nudge()` keeps its `about` values.
- `avatar.tsx` (A): the `paused` prop goes. `pact-card.tsx:72` (B) stops passing it.

Remove a shared function only once nobody imports it. If you work in separate branches, leave it in place and let the coordinator delete it after merging.

## A. Pact page

**`app/p/[id]/pact-view.tsx`** (use the function names, the numbers will move)
- 68 `PactView`: the card choice at 109 to 115 (`late`, `repair`) becomes one "yesterday" card. `PausedCard` at 128 goes.
- 170 `Hero`: the big number, `label`, "on the line", `Best`, freezes left, the track's `unit`. The token burst says "clean days".
- 281 `Roster`: the paused section, `lateOutcome`, `isStarting`, `chainCountsText`, `weekOutlook`, "Still owes". Add "Quiet since", with the nudge.
- 424 `PausedCard`: delete. 454 `breakStatus`: reads `cur.slips` and `cur.rest`.
- 489 `weekLine`, 499 `WhatsAppNudge`: "won't be paused", "The chain breaks", "back in the chain".
- 564 `ActionBar`: the counts come from `state.current.counts`.
- 679 `saveToday`, 710 `saveYesterday`: the predicted moment; add "Back on it" here.
- 757 `LogForm`: the forgot or made up choice goes, and the hold button no longer waits for it.
- 881 `MakeUpCard`: becomes the "yesterday is still open" card. 962 `MissSheet`, 994 `RepairCard`: delete.
- 1051 `BreakBar`: "won't count", "saved with a freeze", `streak + 1`, "Day kept".
- 1215 `YesterdayCard`: `older`, `freezeOlder`, "waiting on". 1309 `GiveInSheet`: `missOutcome`, "won't count".
- 1445 `SoloInvite`: "The chain only counts when everyone shows up".
- 1465 `useFinishMoment`, 1490 `Recap`: `keptCount`, best streak, headlines graded by percentage.
- 1624 `AllRounds`: `series.kept`, `series.best`, `r.kept of r.total`.
- 1672 `MenuSheet`: "Streak only" (1702), the Freezes row (1705), how it works (1721, 1722).

**`app/p/[id]/activity.tsx`**: 31 to 37 inputs, 75 toast, 152 to 215 freeze chip, "short" rows and "missed it" / "didn't check in", 227 "made it up", 232 `coverText`, 245, 286, 321 to 455 `DaySheet` (freeze switch, `previewDay`, `changeText`, "I missed it" at 377), 496 `rowForDay` (`cover`).

**`app/p/[id]/earlier.tsx`**: 23 to 95 `Look`, `lookOf()`, colours, labels and legend (frozen, "Paused or not started", red "missed"): use `dayKind()`. 182 `useCatchUp`. 195 `CatchUpCard`: the reasons at 200 to 203. 227 `CatchUpSheet`: `batchText` and `previewDays` at 257 to 259, "I missed it" at 329.

**`app/p/[id]/edit-pact.tsx`**: 24, 154, 155 (`freezesUsed`), 284 (freezes in the summary line).

**`lib/activity.ts`**: 15 to 20 comment, 41 to 53 `ActivityFreeze`, `Cover`, the `short` row, 67 `coverFor`, 72 `activityDays` (automatic freezes, the "days that are over" loop), 169 `emptyRuns` (reads `state.periods`), 243 to 330 `previewDay` and `previewDays`, 334 to 545 `batchText` and `changeText`: most of it is replaced by `goodDaysAfter()`.

**`lib/edit.ts`**: 176 "called a day a miss", 212 and 216 "streak only".

**`components/progress-view.tsx`**: 349 to 371 `DaysCalendar`, "kept". **`components/avatar.tsx`**: 32, 44, 45, 61, 66, 87. **`lib/rounds.ts`**: 31 to 34, and `kept`, `total`, `best`.

Checked, nothing to change: `number-sheet.tsx` ("The days are shared" is still true), `entry.tsx`, `hearts.tsx`, `hold-menu.tsx`, `hold-button.tsx`.

## B. Home, lanes, create, Explore, settings, landing, admin

- **`app/page.tsx`**: 5, 39 to 43 landing (headline, text, `LandingChain`), 67 to 75 `owesMakeUp` and `repair` in the order and the count. The "what changed" card goes here, as a new component.
- **`components/pact-card.tsx`**: 3, 16, 19, 43 to 45, 72, 77 to 83.
- **`components/landing-chain.tsx`**: draws seven links closing. Replace it.
- **`lib/view.ts`**: 5, 19 to 23, 30 to 69, 124 to 134 (`tail`), 172 to 207, 216 to 226, 231 to 330, 335 to 380, 381 to 419.
- **`lib/lanes.ts`**: 34 to 39 marks, 65 `kept`, 84 inputs, 96 `markFor`, 109 `buildLanes`. **`components/lanes.tsx`**: 20 to 36 strokes, 110 to 113, 221, 250.
- **`components/tokens.tsx`**: drawing stays. 123, 265 say "clean" in labels only.
- **`components/pact-created.tsx`**: 44. **`components/pact-fields.tsx`**: 81, 196. **`components/number-picker.tsx`**: 35. **`components/push.tsx`**: 255. **`lib/measure.ts`**: 26.
- **`app/new/create-flow.tsx`**: 20, 263, 312, 320, 447.
- **`app/explore/[slug]/start-form.tsx`**: 8, 40, 68. **`components/explore/level-picker.tsx`**: 9, 17, 32. **`lib/explore/ideas.ts`**: 4613 "the streak is the trophy", the only one of its other hits about our streaks.
- **`app/explore/[slug]/opengraph-image.tsx`**: 20 to 23 draws two chain links. **`app/icons/[kind]/route.tsx`**: also draws links (`linkW`). Neither is in the spec, so leave both unless the owner says otherwise.
- **`app/j/[code]/page.tsx`**: 102, 103. **`app/me/settings.tsx`**: 122, 139 to 143.
- **`app/layout.tsx`**: 18. **`app/manifest.ts`**: 8. **`app/globals.css`**: 8, 10 (comments).
- **`lib/admin.ts`**: 50 to 70 statuses, 106 to 128, 225 to 236, 310 to 318, 349 to 425 (misses and freezes in the feed). Old freeze events can go from the feed. **`app/admin/ui.tsx`**: 11. **`app/admin/page.tsx`**: 99 to 123. **`app/admin/pacts/pacts-table.tsx`**: 12, 45, 46, 63, 64. **`app/admin/pacts/[id]/page.tsx`**: 5, 48 to 54, 70. **`app/admin/activity/feed.tsx`**: 12 to 14, 23, 25. **`app/admin/health/page.tsx`**: 19, 23.
- **`components/chain.tsx`**: only admin uses it; delete it with that.
- **`components/live.tsx`**: 38 can stop listening to `freezes`.

Checked, nothing to change: `welcome-form.tsx`, `signin/*`, `ask-friend.tsx`, `share-invite.tsx` (its text is in `view.ts`), `join-form.tsx`, `lib/explore/lanes.ts`, `lib/own-number.ts` (comment names `streak.ts`).

## C. Cron and pushes

- **`app/api/cron/reminders/route.ts`**: 4 to 8, 12, the comment at 14 to 34, 48 and 94 `paused` in the tally, 121 to 156 loading, `saveAutoFreezes` and `announcePauses` (calls and functions), `late` / `owesLate` / `atRisk`, the "makeup" and evening texts, `streakBit`, the finish push, all of `breakMorning`. Load every miss: today it stops at 9 days, which is too short for a break pact's total.
- **`lib/notify.ts`**: 5, 8, 34 on: `computePactState`, "Everyone's in ... streak", "made up", "The chain holds", "Your turn to make it up".
- **`app/actions.ts`**: 15, 16, 37 to 65 error texts, 209 "The chain is shared now", 410, 411, 439, 440, 488 to 535, 567 to 600 nudges, 636 to 680 `applyFreeze`, 682 to 737 `callMiss`.
- **`lib/client-actions.ts`**: 40.
- **`lib/week.ts`**: 1 to 9, 12 to 47, 65 to 83, 125 to 156, 188 to 220.
- **`lib/reminders.ts`**: comments only (76, 133). The timing rules don't change.
- **`public/sw.js`**: no old wording in it. Nothing to change.

Per person:
- Evening: `canRemind(g, u)` and `dayKind(g, u, today) === "today"`; on weekly pacts also `week.pace === "tight"`, or nothing logged on the last day.
- Morning, build: `canRemind(g, u) && yesterdayOpen(g, u)`.
- Finish push: wait while anyone still here has `yesterdayOpen()`, as `state.late` did.

## Coordinator

- **`README.md`**: 3, 10 to 27, 57, 85, 86, 92, 93. **`CLAUDE.md`**: 5, 17, 19 to 23, 25, 28, and the notes on lanes, rounds and check-ins. **`CONTRIBUTING.md`**: 40.
- **`lib/data.ts`**: 102, 106, 109 comments. `freezes` stays loaded as long as `state` is computed.

## Where the spec is unclear or meets the real code

1. **Fewer pauses means more pushes.** Paused people get no reminders today. Without pauses, someone who left the app would get an evening push every day. `canRemind()` keeps them quiet while someone else carries on, the way pausing did. Someone who runs out of freezes was also paused after one miss; they now keep getting reminders until they go quiet, at most the usual one evening and one morning push. Recommendation: accept.
2. **"Back on it" on pacts that ask the next morning.** They never log today, so "a good day today" can't happen. `backOnIt()` takes a day. Recommendation: use it for yesterday's answer too, on all break pacts.
3. **Someone whose only entry is "I gave in".** The spec says "Hasn't started yet" is for people with no check-in, so that's what they get, and it reads wrong for someone who answered. Recommendation: count any answer as started. It's one line in `goodDaysState()`; ask the owner.
4. **"I missed it" in Change a day and the catch-up, on build pacts.** `set_day()` can't empty a day: "no" always writes a `misses` row. Good days ignore it, so the number is right. Recommendation: word it "I didn't do it", and show the Activity row only when the day was changed from a check-in, so the "changed" note keeps its place.
5. **The day someone joins partway through.** `joined_on` is the next day, or the next week. A check-in on the joining day counts, but `set_day()` refuses to fill in days before `joined_on`. So those days are "out", not "empty", until they log one. After a mid-week join, days between the first check-in and `joined_on` show as empty but can't be changed. Recommendation: leave it, a migration isn't worth it.
6. **The joining week on weekly pacts.** Asking 5 of someone who joined on day 4 isn't fair, so the pace is never "tight" that week. No push, as now.
7. **"24 good days in 30" with days off.** `possible.total` leaves days off out ("in 26"). It's the same for everyone, so someone who joined late reads "9 good days in 30". Recommendation: fine for the recap.
8. **`set_day()` still hands back freezes** and its errors mention them. With `p_freeze` false they can't be reached, apart from "Days off always count". No migration needed.
9. **Weekly build pacts and "yesterday is still open".** Asking every day would mean more pushes, so `yesterdayOpen()` is true only the day after a week that ended one short.
10. **"Quiet since" counts yesterday**, which can still be logged. That's what "3 days in a row" says, and it has no effect beyond reminders.
11. **Break pacts' "2 of 3 soda days left".** Not on the list of words to drop, but it treats the week as an allowance, which is the thing the spec moves away from. Recommendation: use "4 of 5 this week".
12. **Tokens say "clean days"** while everything else says "good days". Recommendation: change the words in pull request 1, leave the drawing.
