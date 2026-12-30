# The Loo: scope

**One-liner:** Beli for bathrooms. Find a good one when you need it, rank it when
you're done, and see where your friends go.

## Positioning

The home tab is still a map, not a feed. Someone opening the app usually needs a
bathroom now, so Nearby comes first and nothing sits in front of it, including
sign-up. Signed out, you can find a bathroom, see its score and get directions.
Everything else asks for an account. Ranking, friends and guides are why people come back.

## Core loops

**Find, under 10 seconds.** Open, see what's near, tap, get directions. "Need to go
now?" picks the closest place that's open to anyone and decent. It skips one that's shut or
that someone just reported closed, and puts what you said you need (step-free, a changing
table, all-gender and so on) first.

**Rank, under 30 seconds.** Pick the place, tap four quick ratings, get a score. Do it again
each time you go. Tags, notes and photos are optional.

**Share.** Follow people, see their visits, build a guide for an area, plan the stops on a
road trip, and share your year.

## How scoring works

Nobody types a number. Each visit is four taps from 1 to 5: cleanliness, supplies, smell
and privacy. Together they make that visit's score out of 10.

- **Your score** for a place is the average of your visits. A visit counts for half as much
  for every six months older it is than your newest, so a place that got worse drops.
- **Your list** is in order of that score. "Which was better?" only comes up for a tie.
- **A bathroom's score** averages people, not visits, so going daily doesn't count for more.
  There's a separate average for the people you follow.
- One visit a day per place. Logging another the same day edits the first.
- Visits only you can see never count toward anyone else's numbers. If you have both kinds
  for a place, your public score comes from the shared ones.

## Live reports

Anyone signed in can say a bathroom is closed or out of order (shows for 12 hours), out of paper (3 hours)
or has a long line (45 minutes). Two people saying it's fine clear it. Nobody sees who
reported it.

## What other people can see

- A **private profile** shows a name and photo. Everything else is for people you approve.
- **Only me** hides one visit from everyone, whatever your profile is.
- Only someone who follows you can be tagged on your visit, and not if they're private.
- Visits show the day, never the time. Nobody is told who added a place or set its hours.
- Photos open through links that run out after an hour.
- Saving someone's guide tells them, and so do likes, comments, tags and follows.

## The Loo Plus, $4.99 a month

Shows door codes. Anyone can add a code or report that one stopped working. The
newest three votes decide whether a code is trusted. You can always see a code you
added yourself. The server holds the digits back from everyone else.

## Promotions for businesses

A business claims its place and runs an offer. It gets the top slot in Nearby, a
ringed map pin and an offer card people show at the counter.

- Always labeled "Promoted".
- Changes placement, never the score.
- A business can hide its door code from the app.

## Decisions made

| Decision | Choice | Why |
|---|---|---|
| Platform | React Native and Expo, SDK 58 | One codebase for iPhone and Android, and it runs in the App Store version of Expo Go. |
| Scoring | Four taps a visit, averaged | One bad day shouldn't stick, and bathrooms change. Comparisons only settle ties. |
| Look | Dark chocolate on tan, dusty pink for promotions | Warm, and nothing like Beli. Pink only ever means paid. |
| Server | Supabase, with the rules in the database | The app's key is public, so the database has to be what says no. |
| Privacy | Signed-out visitors never see who went where | Where someone uses the bathroom is personal. Members can see each other's visits, unless a profile or visit is private. |
| Theme | Light only for now | One theme done well first. |
| Deleting places | Only your own, and only while nobody else has used it | Other people's rankings aren't yours to erase. Moderators can delete any. |

## Before launch

1. **Payments.** In-app purchase through RevenueCat, in `lib/billing.ts`, with a webhook
   that writes to `subscriptions`. Then turn off `free_plus_preview`.
2. **Email.** An email provider, so password resets reach people. Then turn on email
   confirmation.
3. **Safety.** Reporting, blocking and a moderator screen are built. Apple also expects
   community rules people agree to at sign-up, a way to contact you, a filter for
   objectionable posts, and prompt action on reports.
4. **Map data.** 1,099 cities are loaded, college towns first, but "restaurant" only means "probably has a
   bathroom". Coverage is thin in much of China and in conflict zones. Look at Refuge
   Restrooms for confirmed ones, move off the free map servers, and add a credits screen.
5. **Business side.** Decide how to prove someone owns a place (approval is by hand
   today), set a price, and check Apple's rules on selling ads inside the app.
6. **Next limits.** Each screen now loads its own page, and the database keeps every
   bathroom's score and count. Measured with 519,000 visits by 40,000 people: every screen's
   call took 35 ms or less. Two are slower: a long road trip takes up to 2.6 seconds, and
   finding places with what you need took about 0.16 seconds with 100,000 bathrooms in one
   city. Next to watch: the free
   Supabase plan's 500 MB, most of it the place list, and the list of removed places, which
   every phone still downloads whole.
7. **Sign in with Apple.** Quicker than a password, and required if you add Google.
8. **Routes and push.** Your own route server for road trips, and lock-screen notifications,
   which need an Apple Developer account.
