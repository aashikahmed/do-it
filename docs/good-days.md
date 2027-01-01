# Good days: spec

The working spec for replacing streaks, freezes and pauses with good days. Read this before touching any part of it.
Proposals (background, mockups): [good days](https://claude.ai/artifact/Nr31xHoPJUXgkagurbQPzd), [tiles and badges](https://claude.ai/artifact/6YuR8JjSmKuAwXnUWrGSsK), [keep going](https://claude.ai/artifact/5BhPC19tDebDHR4gUoKf6r). Where they differ from this file, this file wins.

## Why

A week or day is pass or fail today. Once a "5 days a week" break pact has its third slip, the week is lost and nothing rewards stopping, so people carry on until the next one. Freezes hide that once and add a behaviour of their own.

## Decided by the owner (2026-12-29)

- Streaks go completely: current, best and longest run. Good days are the only number, in the Progress tab too.
- Freezes and pauses go.
- Day tiles are green or red only, no third colour. A day that a weekly break pact allows is red too.
- When a pact ends, someone taps to keep it going. It never continues by itself. The offer shows from three days before the end.
- Four pull requests, in the order below.

The rest of this file is the working default the owner has seen and not objected to, plus details we filled in. Raise anything that turns out not to work instead of quietly changing it.

## The rules

1. A **good day** is a calendar day of the pact, worth one. Build: any check-in that day (own numbers and targets are a promise, not a gate). Break: a check-in within that day's limit (`limitOn()`), unless there's a "gave in" (`misses`) row for the day, which wins. `buildTokens()` already counts break pacts this way.
2. Good days never go down because of a bad day. Only correcting or undoing an entry changes them.
3. Everyone has their own number. The group total ("25 between you") is the sum of everyone's, including people who left. Solo pacts don't show it. Nobody can lose anything for anyone else.
4. A weekly target is a pace: "4 of 5 this week". Missing it takes nothing away, and days past it still count. Weeks still start on the pact's start day and always name the day they end.
5. Days off (`rest_days`) and unanswered days are empty. They are neither good nor bad, and never turn red by themselves.
6. The pact still ends on its date: "24 good days in 30".

## Words

- "good day" / "good days", for build and break. Never streak, chain, link, freeze, paused, "on the line", "at risk", "lost", "won't count" or "keep the chain going" in anything a person reads.
- Plain, sentence case, no arrows, no all-caps labels. State facts and leave out grades and guilt.
- Existing privacy rules stand: no push names a break habit, no evening push for break pacts.

## Pull request 1: good days replace streaks, freezes and pauses

No database change is expected. All of it derives from `checkins` and `misses`, so old pacts get their number from day one. If a migration looks unavoidable, stop and report it.

| Now | Becomes |
|---|---|
| Big number (streak, or periods kept once ended) on the pact page and home card | Your own good days, with "good days" under it. Beside it: progress ("Day 18 of 30", or the week and its end day), the week's pace on weekly pacts, and the total between you in a group |
| Freezes left, freeze and repair cards, gifts, automatic freezes | Gone. The cron stops writing freeze rows |
| Pauses, "You're paused", "out of freezes" | Gone. After 3 days in a row with nothing logged (7 on weekly pacts; days off don't count), the roster says "Quiet since Tuesday", with the nudge button. The only other effect is that their reminders stop while someone else carries on |
| "Hasn't started yet" for people who never logged anything | Stays |
| Who counts from when (`countsFrom`, `chainCountsText`) | No longer shown. Everyone's days count from the day they joined |
| Make-up card ("I'm doing it today to make up", "I missed it") on build pacts | Logging yesterday stays, as "I forgot to log it" only. Old `made_up` rows still count as the day they're for. "I didn't do it" takes the place of "I missed it": it only stops the asking, and shows only for days the person can change |
| "I gave in" on break pacts | Stays, with take back. The sheet thanks them, says their days are still theirs and what the next good day makes. No "won't count" |
| Earlier days, change a day, catch-up card, hold menu | Stay. Previews only say what your number becomes. `set_day()` is called with `p_freeze` false |
| Activity rows | Stay, without freeze chips. A build day with nothing logged gets no "missed it" row, and a weekly pact gets no "ended short" row. Break "gave in" rows and "changed on" notes stay |
| Your lanes | Stay. Painted per good day on daily and weekly pacts alike, gaps left unpainted. No ice, ember "late" or missed marks. Days off may stay faint |
| Weekly outlook | Pace only: "1 more by Tuesday", "You need today and tomorrow" while it's still reachable. Once it isn't, the count so far, with no consequence |
| Calendar and tokens (break pacts) | Leave the drawing alone, pull request 2 redesigns it. Only fix wording that mentions streaks |
| Recap | "24 good days in 30", per person, plus the amounts it already shows. No best streak. Headlines don't grade a low number |
| All your days | The viewer's good days in every stretch, and the total between everyone. No best streak |
| Evening push (build, today not logged) | Stays, without the threat: "One more makes 15." On weekly pacts only when a week is tight, or on the last day of a silent one |
| Morning "yesterday is still open" push (build) | Stays, at most as often as now: you can still log it |
| Weekly heads-up | Stays when a week turns tight and on the last day of a silent week, as information, without a consequence |
| Freeze, pause and "streak broke" pushes | Gone |
| Break morning push, nudges, "ask for help", finish push, joined, more days added | Stay, reworded where they mention a streak or chain |
| Create flow, Explore start sheet and levels, invite page, edit pact, settings help, alerts card, landing page, admin, `sw.js`, metadata | Remove every mention, explain good days where the old rules were explained. Landing headline: "Every good day counts." |

Settled after the foundation was built:
- Any answer counts as started, so someone whose only entry is "I gave in" doesn't read "Hasn't started yet".
- Reminders go through `canRemind()`: nobody who has gone quiet is chased while someone else carries on.
- "Back on it" also applies to yesterday's answer on break pacts, because pacts that ask the next morning never answer today.
- Changing an earlier day on a build pact offers "I did it" and "I didn't do it". `set_day()` stores a "no" as a `misses` row, which good days ignore. Activity shows a row for it only when the day was changed from a check-in.
- Break pacts say "4 of 5 this week", never "2 of 3 soda days left".
- Tokens say "good days" instead of "clean days" from this pull request on. Their drawing waits for the next one.
- "Good days in 30" uses `possible.total`, which leaves days off out.
- The app icon and the Explore share image still draw links. Left alone until the owner decides.

Two additions:
- **Back on it**: when someone logs a good day today after at least one bad or empty day (break: yesterday was a "gave in"; build daily: yesterday empty; build weekly: nothing for 7 days), and it isn't their first, the usual celebration says "Back on it. That's 15 good days."
- **What changed card**: one card, once per person per device (localStorage), shown on the home screen to people with a pact that started before the release. It says streaks and freezes are gone, the number is now your own good days, and why it may have changed. A constant holds the release day.

What must not change: the check-in windows and guards in SQL, sign-in, `Fresh`/`refreshSoon()`, Explore staying static, notification timing rules in `lib/reminders.ts`, and the most pushes anyone gets in a day (never higher than now; break pacts may ask about yesterday on mornings that used to be silent).

Code shape: the rules live in one pure, tested module, `lib/good-days.ts`. Screens and the cron read it instead of `streak`, `freezesLeftBy`, `paused`, `autoFreezes`, `repair` or `late`. Remove functions, components and tests that nothing uses any more, except the engine itself (`computePactState` in `lib/streak.ts`), which goes in pull request 4. Leave the SQL freeze functions and the `freezes` table alone.

Update `README.md` and `CLAUDE.md` in the same pull request: they describe the old rules in detail and would mislead the next person.

## Pull request 2: tiles and badges

- Break calendar tiles: green for a good day, soft red `#ee6a63` for a day they had it, with a small tick and dash for colour-blind people. Empty outline for unanswered and days off, sun outline for today, faint dashes for days to come. No weekly bars: weekly pacts say "4 of 5 this week" in words.
- A badge never lands on a tile. A shelf below the calendar shows the last four earned and the next one with its ring, and "7 more to your 21-day badge". Tapping it opens every badge with the date it was earned.
- Build pacts get the same shelf under the lanes. "Token" becomes "badge" in everything people read.
- Home card: tiles on a white panel, so green and red read on every pact colour, with only the next badge.
- Earning one: full-screen moment, once, then onto the shelf.

Settled while building:
- Nothing is stored. A badge's date is the day of the good day that reached it, so correcting an old day can move it, and undoing days can put a badge back to be earned again (without a second moment). A bad day never does either.
- The first look on a device puts earned badges on the shelf quietly. Only ones earned after that get the moment, which stays until it's closed. After a check-in it plays second, behind "Back on it" or the day's own.
- Milestones past a weekly pact's pace stay "bonus". One the days left can't reach isn't offered as the next.
- The finish badge stays, for anyone with at least one good day, and build pacts get it too.
- Pacts longer than 6 weeks put two weeks on a row, so 90 days still fit the screen.
- The Progress and Earlier calendars of break pacts use the same green and red.
- Home cards of build pacts keep their lanes, without a badge.

## Pull request 3: keep going

- Each stretch stays its own pact row linked by `previous_id`. Screens show a person's good days summed over the linked rounds, with "24 before, 9 now". Badges count the total, and are never earned twice. Add milestones 120, 150, 180, 250 and 365.
- "Go again" becomes "Keep going", with a choice of length and a way to change the rules first. One person can extend for everyone, the others get a push and can leave.
- It can be tapped from three days before the end. The next stretch then starts the day after the end, otherwise today. Needs a new or changed `start_next_round()`.
- Lanes show the last lap as a thin line inside the lane, and the break calendar shows earlier days as small tiles above a dated line. Gaps between stretches say "19 days off".
- New people start at 0. People who left stay in the total. Someone who sat one out picks up their own number.

Settled while building:
- `keep_going()` is new and sits beside `start_next_round()`, which the live code still calls. A second tap finds the first one's days, whatever length it asked for, and says "Someone already added more days".
- Only the person who added the days is announced, once. On a break pact the push says that the rules changed, not which, because that could name the habit.
- The lengths offered are the pact's own and its neighbours. "Up to 54" leaves days off out.
- A limit that comes down each week carries on from where it got to. Once it's at zero, the added days are "none at all".
- Rules changed by hand leave everyone's own number alone. Only a level up moves the ones it has passed.
- Home has one card per pact. While the days you're on last, it's theirs, and from the first added day it's the new one. On that day the card says the old last day can still be logged (or asks how yesterday went), counted once, and its page leads to the old stretch, where the answer is saved. The push about it opens the old stretch straight away. From the second day nothing asks about it. Joining in the last days joins the added ones too, and leaving leaves both.
- On the first added day nobody is "new": people who brought good days are asked and reminded like on any other day. Someone who had gone quiet stays quiet until their next entry, with no reminders while others carry on. After days off in between, reminders work as in a new pact: once someone has started, the others get none until their own first entry.
- Your own number, set or changed after days were added, goes along to them if they count the same thing.
- Once days are added, the shelf shows the next badge even if the days left don't reach it.
- "Lap 2" is only said on build pacts. With days off in between, the line says that instead.
- The badge moment for a pact with earlier days has its own key on the device, so the first look after the release is quiet. The finish badge is from the first stretch someone finished.
- Totals need days from stretches the viewer wasn't in. They're added up on the server, and only the numbers are sent.
- After more than a week it's "Pick it up again".
- Deleting a stretch takes its days out of everyone's number. An added one after it stays, and links to the one before.

## Pull request 4: cleanup

After the others have been live for a while: remove `computePactState`'s streak, freeze and pause rules, stop SQL reading or writing freezes, and simplify `set_day()`. Keep the old freeze rows.
