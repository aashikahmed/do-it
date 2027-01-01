# Do it.

Accountability pacts with friends. Pick a goal, pick your people, and check in on the days you do it. Every good day counts and stays yours: a day you miss takes nothing away, and nobody can lose one for you.

Mobile-first PWA: Next.js 16 (App Router, Cache Components), Supabase (Postgres + auth + realtime), Web Push.

## How it works

- **Pact**: first, build a habit or break one. A build pact is what, how often (daily, or 1–6× a week), how long (7–90 days, or 4–12 weeks), and a start day (today or tomorrow, or next Monday for weekly pacts, so anyone who wants Monday-to-Sunday weeks gets them). Optionally track a number (e.g. 50 push-ups).
- **Break a habit** (`pacts.kind = 'break'`): what you're giving up (`subject`) and how much is OK. *None at all* is a daily pact; *some days a week* is a weekly pact aiming for 7 − allowed good days; *a little each day* is a daily count with a ceiling (`target`, direction down). The one question is "did you stay off it?": a yes is a check-in, "I gave in" is a `misses` row and can be about today or yesterday (it replaces a yes). The sheet thanks them, says their good days are still theirs and what the next one makes. Today's question opens at 6pm pact time; yesterday's stays open until midnight. More options: ask the next morning only (for night-time rules), days off (`rest_days` weekday bitmask, neither good nor bad), lower the limit each week (`limit_step`), and a plan for cravings, shown with a once-a-day "ask for help" push.
- **Break pacts and notifications**: evenings are when a habit is hardest to resist, so break pacts get no evening push and partners never hear about an answer in real time. No push ever names the habit. One morning push per person, from 9am their time: "How did yesterday go?" if you haven't answered, otherwise how yesterday went for the group, once everyone being asked has answered (on weekly pacts, only the morning after a week ends). Nudges, "ask for help", someone joining, someone adding more days and "you finished" still push, worded without the habit.
- **Explore**: 115 ideas in eight domains (`/explore`, open signed out), drawn as the lanes of a track. Search reads names, feelings, goals and minutes and forgives typos; chips filter. Every idea has three levels (Starting out, Getting regular, Going further), each with a fact to judge yourself by and a suggested number. A level only fills in the number: it can go lower, higher, or (build ideas) be cleared so any amount counts. "Start" opens one sheet (length, start day, a plan for cravings) and creates the pact; "Change everything else" opens the create flow filled in. Signed out, what was set is kept through sign-in. Break ideas have coded addresses and plain page titles, so nothing names the habit. A source is only shown once it's been checked. Saved ideas stay on the device.
- **Ask a friend to choose**: from saved ideas, a link (`/ask/<code>`) with up to four of them. Whoever opens it picks one on its own page, sets how much is right for them and starts the pact; the person who asked is in it from the start and gets a push (never naming a break habit). One answer per link, for 30 days, and only a pact the chooser has just made from one of the ideas counts (`answer_ask()`). Opening the link shows a first name and the ideas, nothing else. Every idea also has a share button and a preview image; break ideas share one plain image and a message that doesn't say what it is.
- **Your own number**: in a build pact that counts something, the schedule is shared and the number is each person's. Friends pick theirs when they join (with the idea's levels, if it came from one), and anyone can change theirs from the pact's menu until their own first check-in. It's a promise, not a gate: any check-in counts, whatever it says. Headers, log sheets and charts use the viewer's; the roster shows "Aims for…" once numbers differ. Someone who leaves it alone follows the pact's number. Changing what the pact counts puts everyone back on it. Break pacts keep one shared limit. `lib/own-number.ts`, `set_my_number()`.
- **One level up**: a pact that came from an idea offers its next level next to "Keep going" (the first one that asks for more than the pact already does). The added days take that level's rules; own numbers the new level has passed go up with it.
- **Good days**: the one number in the app, on the pact screen, the home card, Progress and the recap. A good day is a calendar day of the pact, worth one. Build pacts: any check-in that day. Break pacts: a check-in within that day's limit, unless there's an "I gave in" for the day, which wins. Only correcting or undoing an entry takes one away. Everyone has their own number, and a group also sees the total ("25 between you"), which keeps the days of people who left. Days off and days with nothing logged are empty: neither good nor bad. Nothing is stored: `goodDaysState()` in `lib/good-days.ts` works it out from `checkins` and `misses`, for the screens and the cron alike.
- **Day tiles** (break pacts): the calendar says how each day went and nothing else. Green with a tick for a good day, soft red with a dash for a day they had it (a day a weekly pact allows is red too), an empty outline for no answer and days off, a sun outline for today, dashes for days to come. Pacts longer than 6 weeks put two weeks on a row. The home card shows this week's tiles on a white panel. `lib/tiles.ts`.
- **Badges** (build and break pacts): one at 1, 3, 7, 10, 14, 21, 30, 40, 50, 60, 75, 90, 120, 150, 180, 250 and 365 of your own good days, as far as the pact's length allows (once more days are added, the next one always shows), and one for finishing with at least one good day. They sit on a shelf under the calendar or the lanes: the last four, the next one filling up, and "7 more to your 21-day badge". Tap it for all of them with the date each was earned. On weekly pacts, ones past the target are "bonus". A bad day never takes one away. Nothing is stored, so dates follow the days: correcting an old day can move a date, and undoing one can put a badge back to be earned again. Earning one gets a full-screen moment, once per device (`localStorage`); the first look on a device puts what's already earned on the shelf quietly. `lib/badges.ts`.
- **Joining partway**: you can check in straight away, and that day counts. Otherwise your days start the next day, or the next week on weekly pacts (`joined_on`; the same week if you join on its first day, unless everyone in it has already met it). Break pacts still ask them, on screen only, about each day since they joined. Until someone's first check-in or answer, the roster says "Just joined" ("Not yet" for people who came along when it was kept going), then "Hasn't started yet".
- **Gone quiet**: after 3 days in a row with nothing logged (7 on weekly pacts; days off don't count), the roster says "Quiet since Tuesday", next to the nudge buttons. It costs nothing. The one thing it changes is the cron's reminders: once someone else carries on without them, a quiet person gets none until they log something themselves (`canRemind()`, `mayRemind()`), except the push on the last day of their first silent week. Logging today doesn't bring a push about yesterday with it: that one goes by how things stood before today's entry. Partners' check-ins and "you finished" still reach them. Days added with no gap carry this on until their next entry; after days off everyone starts fresh, as in a new pact.
- **Back on it**: a good day after a gap is met with "Back on it. That's 15 good days." On build pacts that's today's check-in, when the day before was empty (weekly pacts: nothing for 7 days). On break pacts it's an answer for today or yesterday, when the day before that one was a bad one. Never on someone's first good day (`backOnIt()`).
- **Yesterday**: a day can still be logged until midnight the next day (pact timezone). Build pacts show a card, "Did you do it on Tuesday?", with "I forgot to log it"; break pacts ask how it went. On weekly build pacts the card only shows when yesterday ended the week and would have made the target, but yesterday can be logged from the bottom bar whenever it's empty. Saying "I didn't do it" for yesterday (from the Progress calendar) puts the card and the reminders away.
- **Finish**: once the pact is over, its page becomes a recap ("24 good days in 30", with days off left out of the 30, the total between you, everyone's own number, and first-week vs last-week average) with a one-time celebration and a "you finished" push the next morning. Neither happens when someone added more days, because then it isn't over.
- **Keep going**: from three days before the last day, and for as long as nobody has, anyone in the pact can add more days: three lengths to pick from, "Change the rules first", or the idea's next level. It never happens by itself. They start the day after the last day, or today if that's gone by, for everyone still in the pact: the others get one push and can leave. Two people tapping at once add them once. Until the days you're on are over, home shows only those, and the added ones are a card on their page; on the changeover day home shows only the new ones, whose card and page say that the last day can still be logged, and link to where it belongs.
- **One number**: each stretch of days is its own pact row, linked by `previous_id`, with its own rules and dates that can't overlap. Your number is your good days in all of them ("24 before, 9 now"), and so is the total between you, which keeps people who left. New people start at 0, and someone who sat one out picks their number up again. Badges count the whole number. Lanes show your last lap as a thin line along the inside, break calendars show earlier days as small tiles above a line saying when these began ("19 days off, back since 19 January"), and "All your days" lists every stretch. You only see days of stretches you were in: what came from the others is only ever a number. Deleting a stretch takes its days out of everyone's number, and the menu says so first.
- **Edit a pact**: the creator's "Edit pact" in the pact's menu, next to Delete, until the pact ends. The name, icon and colour (and what a break pact gives up) can change any time. Everything that decides what counts (how often, how long, start day, tracking, how much is OK, days off, when it asks) can change until anyone logs anything; then it locks and the screen says who logged first. If the only thing logged is the creator's own check-in from today, undoing it there unlocks the rest. A start can stay or move to today, tomorrow or (weekly) Monday, never into the past. Whoever joined under the old rules gets a push (build pacts only) and a card on the pact saying what changed, until they log something themselves. Never editable: build or break, the timezone, the invite link. Rules can also change when it's kept going ("Change the rules first"; whoever added the days is the creator of the new ones), and added days can't be moved to start before the ones they follow are over. `update_pact()` enforces it; `lib/edit.ts` has the wording and the form rules.
- **Activity**: every check-in, and every "I gave in" on a break pact, under the day it's about. A day with nothing logged has no row. On build pacts "didn't do it" only shows when it replaced a check-in. Built by `activityDays()` in `lib/activity.ts`.
- **Earlier days**: any day you can change, including ones with no Activity row, is on a calendar: the log sheet's Earlier tab (next to Today and Yesterday; break pacts link to it from today's sheet), and your own days in the Progress tab's calendars. Tap a day for the same sheet as Change a day. After 3 or more of your days in a row with nothing logged, reaching the day before yesterday, a catch-up card at the top of the Today tab asks about them one at a time, oldest first ("Not sure, skip it" leaves one empty), says what your number becomes, and saves them together (`set_days()`). It leaves out weeks that met their target and days you've already said you didn't do. Yesterday has its own card. "Not now" hides the catch-up card until the run changes.
- **Change a day**: press and hold one of your own rows in Activity. The row lifts with a small menu ("Change Monday", what it says now, and "What it said before" if it was changed already); "Change" opens a sheet. Any day of the pact that's over can be changed, until a week after the pact ends (not days off, not before you joined). The sheet says what your number becomes before you save ("That makes 15 good days"). Trust-based, so the safeguard is visibility: `set_day()` keeps what the day said before in `day_changes`, and the row shows "changed on Tue". No push. Today's own check-in opens the usual edit sheet. Today's own "I gave in" on a break pact has "Take it back" instead (`take_back_miss()`): today isn't over, so it goes back to unanswered, like Undo on a yes.
- **Nudges**: one push nudge per person, per partner, per day, plus a WhatsApp button that opens WhatsApp with a ready-made message (you pick the contact). Someone who just joined a build pact, or has gone quiet, can be nudged too, with a message to match. Break pacts only nudge about yesterday, so a new member isn't chased.
- **Sign-in**: Google only. On iPhone Home Screen apps, Google opens in a separate sheet; the callback parks the one-time code (`auth_handoffs`, keyed by a hashed nonce), the sheet asks "Finish signing in?", and only after a yes there does the app collect the code and finish the PKCE exchange itself. The yes needs a secret cookie only that sheet has, so a sign-in link someone else started can't be collected silently. No emails are ever sent.
- **Notifications**: a partner checked in (your turn), everyone's in, a partner logged yesterday (if you still can too, or it completed the day or week), nudges, someone joined, someone added more days, the rules changed before anyone logged, plus the cron pushes: the morning "Tuesday is still open", the evening "One more makes 15" when today isn't logged (today and yesterday in one push), the weekly heads-up (below), the break pacts' morning push (above), and "you finished" the morning after a pact ends (held a day while someone may still log the last one). They state facts and never threaten a loss. Who gets which push, and its words, are decided in `lib/push-rules.ts`. Cron pushes go out on each person's own clock (`profiles.timezone`, refreshed from the device whenever the app opens): the evening one at 8pm when that's 2 to 12 hours before the pact's midnight, otherwise 4 hours before it, and never between 10pm and 8am; morning ones once the day has closed, between 9am and 9pm. Deadlines in pushes and on the pact screen are in your time when it differs from the pact's ("before 4pm your time"). Timing rules: `lib/reminders.ts`.
- **Weeks**: a weekly pact's weeks start on its start day (start on a Wednesday and weeks run Wednesday to Tuesday), so the app always names the day a week ends: "Week 2 of 4, ends Tuesday", "1 more by Tuesday", the dates next to "This week", and in nudges. The target is a pace: missing it takes nothing away, and days past it still count. On build pacts, `weekNote()` (`lib/week.ts`) says where someone stands: on track ("1 more by Tuesday"), tight, when every day left is needed ("You need today and tomorrow"), or, once it can't be reached, just the count ("2 of 5 this week"). Pushes, build pacts only: a morning heads-up the first day a week turns tight ("2 to go, 2 days left"), and on the last day of a week with nothing logged ("Today still counts"), at most one of each per person per week. The evening push goes out on those days too if today isn't logged, and on no other day of a weekly pact. Break pacts are never chased about their pace: they only show the count and the end day. The weeks are named up front too: "Weeks will run Wednesday to Tuesday" on the create flow's start step, "Weeks run…" on the invite page and in the pact's details, and on Keep going (added days can start on another weekday, so weeks can shift; the card and the push say so). On screen the week is drawn too: the home card shows your 7 days as squares under the lanes (letters from the pact's own weekday, "ends" under the last one; break pacts' tiles have the same letters), the "This week" list has a row of 7 dots per person under the letters, and the lanes get a tick where each week ends (solid for this one).
- **Timezone**: every pact runs on its creator's timezone so the whole group shares one calendar: each day ends at midnight there, for everyone. Only when reminders arrive and how deadlines are worded follow each person's own timezone.

## Staying current

Phones keep old pages around in more ways than one, and a Home Screen app has no reload button, so the app has to notice by itself.

- **A saved copy.** When iOS ends the app's page in the background, it puts a copy back from disk without asking the server, and that copy lives in the Home Screen app's own folder (which is why deleting the app used to be the only cure). `proxy.ts` sends pages with `no-store`, so none is saved; `components/service-worker.tsx` removes ones saved earlier, once per page.
- **Old data on screen.** `components/fresh.tsx` knows when the server loaded what's showing. It refreshes a page that opened from a copy, a screen the router kept and brought back, and whenever the app comes to the front or back online.
- **No connection.** Background refreshes check the server answers first (`lib/refresh.ts`): a failed refresh makes Next.js load the whole page, which offline means the browser's error page. Page loads that do fail get our own page from `public/sw.js`, which opens the real one once there's a connection. Nothing is cached there.
- **Live changes** come over Supabase Realtime (`components/live.tsx`), including being added to a pact.

Testing: none of this shows up in `next dev`. `next start` always sends `no-store`, and Vercel doesn't by itself, so check the header on the live site after a deploy that touches it. On an iPhone simulator, end the app's page with `kill -9` on its WebContent process while it's in the background, then reopen it.

## Local development

Requirements: Node 22, Docker, Supabase CLI.

```bash
npm install
# skips heavier services you don't need; storage is needed for profile photos
supabase start -x vector,logflare,imgproxy,studio,postgres-meta,edge-runtime,supavisor
supabase db reset            # applies supabase/migrations
cp .env.example .env.local   # fill from `supabase status -o env` + `npx web-push generate-vapid-keys`
npm run dev
```

Locally, the sign-in screen offers an email-code fallback (dev builds only); codes land in Mailpit at http://127.0.0.1:54324.

```bash
npm test          # unit tests (vitest)
npm run lint
npm run build
```

## Contributing

Help is welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first. Report security problems privately: see [SECURITY.md](SECURITY.md).

## Licence

[GNU AGPL v3](LICENSE). If you run a modified copy as a service, you need to publish your changes under the same licence.

## Production

Maintainer notes. Contributors don't need any of this.

- App: https://doit.launchit.ae (Vercel project `do-it`, functions pinned to `fra1`), fallback https://do-it-omega-puce.vercel.app
- Supabase project `do-it` (`ubdkikowagrmghxsgssi`, eu-central-1). DB password in `.env.production.local` (gitignored).
- Hourly reminder cron is in `vercel.json` (Vercel sends `CRON_SECRET` automatically). Each run writes a row to `cron_runs` (pushes by kind, failures, errors), shown on the admin Health page.
- Admin: `/admin` (overview, people, pacts, activity, health), view-only plus a test push to yourself. Only the emails in the `ADMIN_EMAILS` env var (Vercel) can open it; everyone else, signed in or not, gets a 404.
- Deploy: every push or merge to `main` deploys to production through Vercel's Git integration, and other branches get preview deployments (which have no env vars, so they don't work). `vercel deploy --prod` also works.
- Schema: `supabase db push` (with `SUPABASE_DB_PASSWORD` from `.env.production.local`). Apply a pull request's migration *before* merging it, because the merge goes live straight away. Keep migrations backward compatible with the code that's already live.
- **Auth config is managed in the dashboard** (site URL `https://doit.launchit.ae`, redirect allowlist, Google provider). Don't run `supabase config push` from this repo's config.toml: it targets local dev and would switch the Google provider off.

## Project map

```
supabase/migrations/   schema, RLS, triggers (check-in window), RPCs, grants
docs/good-days.md      the good days spec, with the pull requests still to come
lib/good-days.ts       the rules: good days, quiet, the week's pace, "Back on it" (pure, + tests)
lib/push-rules.ts      who gets which push, and what it says (pure, + tests)
lib/streak.ts          shared types and helpers (limitOn, isRestDay, pactEndDate); the rest is the old
                       streak engine, which no screen or push reads
lib/view.ts            status lines and wording shared by the screens (+ tests)
lib/week.ts            a weekly pact's weeks, and where someone stands in this one (+ tests)
lib/activity.ts        Activity rows, which days can change, the catch-up run, previews (+ tests)
lib/lanes.ts           Your lanes, the build pacts' track (+ tests); drawn by components/lanes.tsx
lib/tiles.ts           day tiles for break pacts (+ tests); drawn by components/tiles.tsx
lib/badges.ts          badges, and when to celebrate one (+ tests); drawn by components/badges.tsx
lib/what-changed.ts    who sees the "Now every good day counts" card (+ tests)
lib/edit.ts            editing a pact: what's locked, what changed, the form (+ tests)
lib/rounds.ts          what came before a pact that was kept going: totals and earlier days (+ tests)
lib/keep-going.ts      when keeping going is offered, for how long, and with which rules (+ tests)
lib/reminders.ts       when each person gets a scheduled push, and deadlines in their time (+ tests)
lib/data.ts            loads a user's pacts in one parallel round-trip
lib/notify.ts, push.ts push fan-out after a check-in, and sending (web-push, dead subscriptions pruned)
app/actions.ts         server actions: create/join/check-in/change a day/nudge/push
app/p/[id]/            pact screen (good days, lanes or tiles, badges, roster, check-in, Activity, recap)
app/new/               4-step create flow + invite
app/ask/[code]/        the "ask a friend to choose" link
app/explore/           Explore: lanes, search, an idea's page and its start sheet
lib/explore/           the ideas, search, filters and wording (+ tests that every level can be created)
lib/pact-input.ts      what creating a pact takes, for the create flow and Explore
app/j/[code]/          invite landing (works signed out)
app/admin/             owner-only admin pages (ADMIN_EMAILS); data in lib/admin.ts
app/api/cron/reminders the hourly run: claims and sends what lib/push-rules.ts decides, and due announcements
public/sw.js           push + notification click handling
```
