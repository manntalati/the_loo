# The Loo

Beli for bathrooms. Find a good one near you, rank it against every other one
you've been to, and see where your friends go. Product decisions live in
[SCOPE.md](SCOPE.md).

## Run it on your phone

You don't need Xcode for this. Install **Expo Go** from the App Store, then:

```sh
npm install
npx expo start
```

Scan the QR code with your iPhone camera. Your phone and computer need to be on
the same Wi-Fi.

`npm run web` opens a quick preview in a browser. The map is a stand-in there.

## Checks

```sh
npm run typecheck
npm test
```

## What's in it

| Area | Where |
|---|---|
| Nearby map and list, search, filters | `app/(tabs)/index.tsx` |
| Rank flow: bucket, head-to-heads, score | `app/rank.tsx`, `lib/ranking.ts` |
| Friends feed, comments, people, leaderboard | `app/(tabs)/feed.tsx`, `app/activity`, `app/people.tsx`, `app/leaderboard.tsx` |
| Guides | `app/(tabs)/guides.tsx`, `app/guide` |
| The Loo Plus and door codes | `app/plus.tsx`, `app/codes.tsx`, `lib/codes.ts`, `lib/billing.ts` |
| Business promotions | `app/business` |
| Colors and type | `theme/index.ts` |

## What's still a stand-in

- **No server.** Everything is saved on the phone by `store/AppStore.tsx`. The
  other people, their rankings, the door codes and the promotions are invented
  demo data from `data/mock.ts`.
- **No payments.** `lib/billing.ts` unlocks Plus for free.
- **Business claims** are approved instantly.

## Notes

Stay on Expo SDK 54 while you test with Expo Go: Expo's docs say newer SDKs
aren't in the App Store version. See
[Expo's page on it](https://docs.expo.dev/troubleshooting/expo-go-version-mismatch/).
