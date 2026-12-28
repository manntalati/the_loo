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
now?" picks the closest place that's open to anyone and decent.

**Rank, under 30 seconds.** Pick the place, choose liked / fine / didn't like, answer
a few "which was better?" questions, get a score. Tags, notes and photos are optional.

**Share.** Follow people, see their visits, build a guide for an area.

## How scoring works

Nobody types a number. Each person has one ranked list in three buckets, and the
score comes from position: liked is 6.7 to 10, fine is 3.4 to 6.6, didn't like is 0 to
3.3. A bucket of 20 takes at most five questions. A bathroom's score is the average of
everyone's, with a separate average for the people you follow.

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
| Scoring | Comparisons, not a slider | It's what makes Beli's numbers mean something. |
| Look | Dark chocolate on tan, dusty pink for promotions | Warm, and nothing like Beli. Pink only ever means paid. |
| Server | Supabase, with the rules in the database | The app's key is public, so the database has to be what says no. |
| Privacy | Signed-out visitors never see who went where | Where someone uses the bathroom is personal. Members can see each other's visits. |
| Theme | Light only for now | One theme done well first. |
| Deleting places | Only your own, and only while nobody else has used it | Other people's rankings aren't yours to erase. Moderators can delete any. |

## Before launch

1. **Payments.** In-app purchase through RevenueCat, in `lib/billing.ts`, with a webhook
   that writes to `subscriptions`. Then turn off `free_plus_preview`.
2. **Email.** An email provider, so password resets reach people. Then turn on email
   confirmation.
3. **Safety.** Reporting, blocking and a moderator screen are built. Apple also expects
   community rules people agree to at sign-up, a way to contact you, a filter for
   objectionable posts, and prompt action on reports. Private profiles belong here too.
4. **Map data.** 1,099 cities are loaded, college towns first, but "restaurant" only means "probably has a
   bathroom". Coverage is thin in much of China and in conflict zones. Look at Refuge
   Restrooms for confirmed ones, move off the free map servers, and add a credits screen.
5. **Business side.** Decide how to prove someone owns a place (approval is by hand
   today), set a price, and check Apple's rules on selling ads inside the app.
6. **Load less.** The place list scales: phones only ask for what's near, or what matches a
   search. Activity doesn't. The app downloads every ranking, profile and comment when it
   opens, about 370 bytes a ranking and one request per 1,000. At 40,000 rankings that
   measured 41 requests and 17 MB. Before a few thousand rankings: have the database keep
   each bathroom's score and count, send those with the places near you, page the feed, and
   load a profile's list when it's opened.
7. **Sign in with Apple.** Quicker than a password, and required if you add Google.
