# The Loo: scope

**One-liner:** Beli for bathrooms. Find a good one when you need it, rank it when
you're done, and see where your friends go.

## Positioning

The home tab is still a map, not a feed. Someone opening the app usually needs a
bathroom now, so Nearby comes first and nothing sits in front of it, including
sign-up. Ranking, friends and guides are why people come back.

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
added yourself.

## Promotions for businesses

A business claims its place and runs an offer. It gets the top slot in Nearby, a
yellow map pin and an offer card people show at the counter.

- Always labeled "Promoted".
- Changes placement, never the score.
- A business can hide its door code from the app.

## Decisions made

| Decision | Choice | Why |
|---|---|---|
| Platform | React Native and Expo, SDK 54 | One codebase for iPhone and Android, and it runs in the App Store version of Expo Go. |
| Scoring | Comparisons, not a slider | It's what makes Beli's numbers mean something. |
| Look | Aubergine, tile pink, porcelain, pampas yellow | Vintage bathroom colors. Yellow only ever means paid. |
| Theme | Light only for now | One theme done well first. |

## Before launch

1. **Server and accounts.** Supabase is the proposal: Postgres with PostGIS for
   distance, plus auth and photo storage. The actions in `store/AppStore.tsx` are
   the list of calls it needs. Sign in with Apple is worth including from the start.
2. **Codes checked on the server.** Codes must only be sent to paying members. In this
   build they're in the app itself.
3. **Payments.** In-app purchase through RevenueCat, in `lib/billing.ts`.
4. **Real bathrooms.** Import OpenStreetMap `amenity=toilets` and Refuge Restrooms.
   Check each license first.
5. **Safety tools.** Apple requires reporting, blocking and moderation for apps with
   user posts. Photos in bathrooms need extra care.
6. **Business side.** Prove ownership of a place, set a price, and check Apple's
   rules on selling ads inside the app before charging there.
7. **Account deletion.** Apple requires it once there are accounts.
