# Backlog

Ideas, deferred work and half-formed thoughts, kept for later. Nothing here is a plan or a promise until it's picked up.

## How this works

- Add an entry when we defer something mid-task, when a brainstorm produces something worth keeping, or when an idea comes up ("I was thinking about…").
- Each entry has a title, the date it was added, a status, the idea in a few lines, and open questions. Keep entries short; the design happens when one is picked up.
- Status: `idea` → `shaping` → `ready` → `in progress` → `shipped` (link the PR) or `dropped` (say why). Move shipped and dropped entries to the last section instead of deleting them.
- This repo is public, so keep anything sensitive (users, metrics, business plans) out of this file.

## Ideas

### Good days instead of freezes
Added 2026-12-29 · `in progress` · high priority

Freezes add a behaviour of their own: once a week is lost, nothing rewards stopping, so people carry on until the next one. Drop freezes, pauses and the shared streak, and count good days that only add up, for build and break pacts. Three proposals, each ending in open decisions:
- Good days, no freezes: https://claude.ai/artifact/Nr31xHoPJUXgkagurbQPzd
- Tiles and badges (green or red tiles, badges on their own shelf): https://claude.ai/artifact/6YuR8JjSmKuAwXnUWrGSsK
- Keep going (a new round adds to the last one instead of starting from zero): https://claude.ai/artifact/5BhPC19tDebDHR4gUoKf6r

Decided (2026-12-29):
- The streak goes completely, current and best. Good days are the only number, in the Progress tab too.
- Day tiles are green or red only. A day a weekly break pact allows is red as well.
- Someone taps to keep a pact going (it doesn't continue by itself), offered from three days before the end.

Built in three steps (docs/good-days.md): good days, tiles and badges, keep going. The cleanup is left. Ideas from the keep going proposal that weren't built: "an easier version first", and an old invite link that leads to the days added since.

If it goes ahead, it replaces "Earn back a freeze", answers "Slack and coming back", and changes "I'm away" and "Spotters".

### Quests: turn a big goal into pacts
Added 2026-11-28, named 2026-11-29 · `shaping` · high priority

Proposal (research, screens, data model, build order, open decisions): https://claude.ai/artifact/GZMqbFjLK9Kcr2EcvFW2GS

People get excited about goals ("become a better basketball player", "become an AI engineer"), not about "4 pages a day". A guided brainstorm, by chat or voice, takes something vague and keeps asking until it's measurable: shooting percentage, dunking, being more explosive (measured how?). Then it splits it OKR-style: the goal is the objective, a few key results get you there, and each key result is driven by one or more pacts with a small daily or weekly target (3 days a week, 4 pages a day). The pacts are grouped under the goal, so you see "Level up basketball" with its reading, practice and project pacts together, and finishing them is how you reach it.

First thoughts:
- Keep three layers apart. A key result is an outcome you check now and then (vertical jump, shooting % over 50 shots). A pact is the habit that moves it (jump training 3 days a week). Pacts stay what they are; the goal and its key results sit on top.
- Named "Quest" (2026-11-29): fits level-up and Explore's levels.
- Next step: a dedicated session for the product vision and direction, then build it feature by feature.
- Ground the suggestions in the Explore catalog first (ideas, levels, `levelDraft()`, `createInput()`), and only invent a pact when nothing fits, so most of it reuses what's checked and tested.
- Needs an LLM (Claude API), which the app doesn't use yet: cost per conversation, rate limits, and the same rules as Explore (no weight, calories, fasting or daily hard training).

Open questions:
- Where it lives: a door inside Explore ("Start from a goal"), or does it become Explore's front door with the catalog underneath?
- Chat first and voice later, or voice from day one?
- Is a goal personal while its pacts are shared with different friends, or can friends join a whole goal?
- Do key results get their own measurements (a monthly "test yourself") or stay a label over the pacts?
- What happens when a pact in a goal ends: keep going, level up, or does the goal suggest the next one?
- "Keep going" already links pacts; does a goal reuse that or replace it?

### Spotters: a pact of your own, with someone watching
Added 2026-11-29 · `shaping`

Proposal (research, what a spotter does, how it fits, build order, decisions): https://claude.ai/artifact/1PUf1AJKExvEFhTx5oued9

Not every goal needs a partner doing it too. A solo pact can invite a spotter: someone who doesn't check in or count toward the chain, but sees your progress and is there at the moments you'd quit (a day on the line, paused, a craving on a break pact, the end of the week). "Keep an eye on me" is a smaller ask than "do this with me", so it opens do-it to goals no friend shares. Later, a spotter can back a whole quest.

First thoughts:
- The main risk is spotter fatigue: keen in week one, gone by week three. Pushes only at moments that matter, a weekly report as the core ritual, and a check when a spotter goes quiet.
- Keep spotters in their own table (`pact_spotters`), out of `pact_members`, so no chain query can count them.
- Test first with no build: a "Send your week" WhatsApp summary on solo pacts.

Open questions: in the proposal's Decisions table (name, solo only, how many, account needed, misses visible, break-pact privacy, freezes, leaving quietly).

### I'm away
Added 2026-11-19 · `idea`

Someone going on holiday can mark themselves away for a stretch (say a week), so the pact doesn't expect them while they're gone, and they pick it back up when they're back. Planned absences shouldn't burn freezes or break the chain for everyone.

Open questions:
- Does the chain keep going for everyone else while one person is away (they just aren't required those days), or does the whole pact pause? Per person fits the current model: `period_required()` in SQL and `countsFrom` in `lib/streak.ts` already decide who's required each period.
- What happens when everyone is away, or it's a solo pact: pause the pact and push the end date out?
- Does the end date move for the person who was away, or do they just have fewer days in their recap?
- Limits: longest stretch, how many per pact or round, and how far ahead it has to be set. It can't be set after the fact, or it becomes an unlimited freeze.
- Weekly pacts: away for part of a week lowers that week's target, or covers only whole weeks?
- Break pacts already have `rest_days` (weekday days off). Is away a dated version of that, and does it even make sense for a break pact (a holiday is when people slip)?
- How it shows: roster "Away until Sat", a distinct link on the chain, no reminders or nudges while away, a "welcome back" when it ends.
- Rules go in `lib/streak.ts` and get mirrored in SQL (check-in window trigger, `period_required()`).

### Explore
Added 2026-11-19, reworked 2026-11-25 · `in progress`

Ideas for pacts to start with a friend, to build and to break. People choose a domain they're excited about, find an idea, pick a level with a suggested number, and start. Proposal with a working prototype: https://claude.ai/artifact/HMu8s2PqXymMkWNztN1T5g

Decided:
- Eight domains as lanes ("Pick a lane") with three picks underneath, search, filter chips. Entry is a button next to New pact. All 115 ideas, in code, checked by a test.
- The level picker is made of inputs the app already had. A level only fills in the number. Levels: Starting out, Getting regular, Going further.
- Sources nobody could confirm aren't shown (18 at first: `checked: false` in `lib/explore/ideas.ts`).
- Seasonal sets and popular ideas are left out for now.

Built: the pages and catalog, your own number, one level up, suggestions (read in admin), a link and image per idea, ask a friend to choose.

Open questions:
- Who opens the 18 unchecked sources?
- A time target of seven hours reads "At least 7:00:00" on the pact. Fine on an input, odd in a sentence.
- The preview images use the default font: bundling Bricolage Grotesque would need a font file in the repo.

### Slack and coming back
Added 2026-11-25 · `idea`

Two findings from the Explore research that are about pacts in general. The field trial where "emergency reserves" worked gave about 29% slack (2 skips a week) and people chose when to spend it; ours gives about 10% and spends itself. And the best programme in a 61,000-person gym megastudy rewarded coming back after a miss.

Open questions:
- Celebrate the first check-in after a miss or a pause?
- Are freezes too tight, or too automatic to feel worth protecting?

## Deferred

Things we decided not to do yet during other work.

### Confirm the iOS viewport fix on a real phone
Added 2026-11-26 · `idea`

`components/viewport-heal.tsx` works around an iOS Home Screen app bug (fixed things pushed below the screen after the keyboard closes). It couldn't be reproduced on the simulators here (iOS 17.5 and 26.2), so it's shipped untested on an affected phone. If it keeps happening, log a `ui_events` row with `innerHeight`, `visualViewport.height`/`offsetTop` before and after a heal (needs a new event name and a details column), and look at what the phone reports.

Open questions:
- Which iOS version is the reporter on, and did they type anything before it happened?

### Remove the saved-copy cleanup
Added 2026-11-26 · `idea`

`dropSavedCopy()` in `components/service-worker.tsx` asks for each page once more per device, to remove copies iOS saved before pages were sent with `no-store`. Delete it once nobody opens the app from before then (a couple of months).

### Check an installed Android app
Added 2026-11-26 · `idea`

Staying current was tested on Android in a Chrome tab only: an emulator can't install the app from localhost. Repeat the close, kill and no-connection checks on a real phone with the app installed.

### Make a new pact from this one
Added 2026-11-25 · `idea`

For a running pact whose rules are wrong on day five, where Edit only covers the name and look: open the create flow filled in with its settings. Members would have to join again.

Open question: is it needed now that rules can change until the first check-in, and between rounds?

### Read a new pact back before inviting
Added 2026-11-25 · `idea`

A one-line summary with Edit on "Now bring someone in", since the create flow never reads the choices back. Left out of Edit a pact: the owner wants Edit in the pact's menu only.

## Shipped or dropped

### Pact pages redraw with reduced motion on
Added 2026-12-29 · `shipped` with tiles and badges

With reduced motion on, loading a pact logged "Hydration failed" and React redrew the page. `components/use-run.ts` now renders what the server sent first, then jumps to the end state.

### Earn back a freeze
Added 2026-11-19 · `dropped` 2026-12-29: good days replaced freezes, so there's nothing to earn back

When someone runs out of freezes, give them a way to earn one back. First thought: watch a short motivational video (YouTube or similar). Just a thought for now; the mechanism is open.

Open questions:
- What earns it: a video, a bonus effort (e.g. an extra check-in or a double session), a milestone (every 7 days kept), a partner vouching for you? It should cost something, or freezes stop meaning anything.
- Caps: how many can be earned per pact or round, and does it go above `freezes_allowed`? The freeze cap trigger and the `create_pact` allowance in SQL would need to know about it.
- A watched video can't really be verified (player events are easy to fake). Is the honour system fine here?
- Can an earned freeze be given to a partner like any other?

### Count Explore visits
Added 2026-12-04 · `shipped` (with announcements, the Announce page in admin)

`ui_events` logs `explore_open` (any Explore page) and `idea_view` (per idea), once per browser session, signed-in people only. The admin Ideas page shows the last 30 days as people: opened Explore, looked at an idea, started a pact from one, and the most looked-at ideas. Totals only, never who looked at what.

Open questions:
- Signed-out visitors (shared idea links) aren't counted. Worth an anonymous count?

### Edit a pact
Added 2026-11-25 · `in progress`

Fix a mistake without deleting the pact and resending the link. Proposal: https://claude.ai/artifact/2YErZ2rJBzonFZkdhkQLmY. Built A (rename and restyle any time) and B (every rule until anyone logs anything), from the pact's menu only. The other two parts are under Deferred.

Decided:
- Rules can change after others join, as long as nothing's logged and they're told. A rename tells nobody.
- The minimum each time locks with the rest, though the app doesn't enforce it. The easiest one to open up later.

### Show where the week ends
Added 2026-11-19, reworked 2026-11-23 · `shipped` in [#29](https://github.com/aashikahmed/do-it/pull/29) (A + C), [#30](https://github.com/aashikahmed/do-it/pull/30) (B) and [#31](https://github.com/aashikahmed/do-it/pull/31) (D)

People in weekly pacts can't tell when their week starts or ends. A pact's week starts on its start day (start on a Wednesday and weeks run Wednesday to Tuesday), and nothing on screen says so; most people assume Monday to Sunday. Since #20 the week's end decides whether you lose your own freeze or get paused (one silent week), and #25's "paused at midnight" warning only shows after a week ends, so on 2+ a week pacts it never shows for a quiet week. Proposal with mockups (v2): https://claude.ai/artifact/AQk7KPY3yJbuJgyYJPK1dD

- A: the end day on every weekly line ("Week 2 of 4, ends Tuesday", "1 more by Tuesday"), pushes and nudges included; drop "to keep the chain" now that the chain is gone.
- B: build pacts get the home-card week strip break pacts already have (7 squares from the pact's weekday, day letters, "ends"); week ticks and faint partial paint on the lanes; 7 dots per person in the roster; day letters on the break-pact strip.
- C: outcomes for the week in progress (next to `ifMissed`): tight, short (a freeze will cover it), heading for a pause ("One check-in by Tuesday and Jon isn't paused"); a morning push the first day a week turns tight and on the last day of a silent week, and the 8pm push reworded and skipped for weeks that can't be kept (build pacts only).
- D: "Weeks will run Wednesday to Tuesday" on the create start step, a "Next Monday" option, the same line on the invite page.
- Still parked: Monday-to-Sunday weeks for every pact. Lanes, tokens, the Earlier calendar and the quiet-week pause all count from the start day now.

Decided: Go again starts today and says what the weeks will be (keeping the old weekday would need a SQL change and could delay a round by up to 6 days).

Still open:
- Is the 8pm push on top of the morning heads-up too much on tight days? Watch the `week` count on the admin Health page.
- Other copy still mentions the chain (create flow "One link per week", the alerts card "when the chain is at risk").

### Log a day you forgot
Added 2026-11-19 · `shipped` in [#26](https://github.com/aashikahmed/do-it/pull/26)

A day you forgot completely often had no Activity row to hold, so it couldn't be changed. Proposal: https://claude.ai/artifact/L6zjhYmSJJJFfMazhZxeGz. Shipped A + B: the log sheet's Earlier tab and tappable days in your own Progress calendar open the Change a day form; a catch-up card after 3+ empty days in a row (reaching the day before yesterday) asks oldest first, previews all answers together and saves them in one go (`set_days()`). D (Activity rows for empty days) is parked on local branch `activity-empty-days`.

Still open:
- Break pacts only reach Earlier from today's sheet after 6pm (and Progress any time). Enough?
- Should D's empty-day rows come back if people still miss days?

### A fresher look for the chain
Added 2026-11-19 · `shipped` in [#27](https://github.com/aashikahmed/do-it/pull/27)

The chain felt plain. After five rounds of mockups (https://claude.ai/artifact/E1jpxSHvFCt6XNoAmgmZ19) the owner picked "Your lanes" for build pacts (a running track, a lane per person, animated from the start line to today on every open) and "Calendar and tokens" for break pacts (clean-day tokens that are never taken back, weekly bars against the goal).

Still open:
- The hero's big number is still the streak. Should break pacts show clean days there instead, to match the tokens?
- Other styles from the mockups (night, line, paper, sun) as a per-pact choice?
- A share image of a finished lap or a full token set.

### Log from a sheet instead of the dock
Added 2026-11-19 · `shipped` in [#21](https://github.com/aashikahmed/do-it/pull/21)

The check-in dock on the pact page covered the activity history. The bar is now one row ("Log today", plus "Yesterday" while it's still open), and the input lives in a sheet with a Today / Yesterday switch.

Decided:
- Pacts with nothing to measure keep hold to check in in the bar, with "Add details" to open the sheet.
- The make-up card opens the same sheet set to yesterday; `MakeUpSheet` is gone.
- Break pacts ask today's question in a sheet from a "How did today go?" button; `YesterdayCard` stays as the morning prompt.
