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

`npm run web` opens it in a browser instead.

Until you add a server (next section), the app runs as a demo: invented people, saved
only on that phone. The bathrooms around you are real, from OpenStreetMap.

`npm run build:web` makes the web app, which people can add to their home screen, and
`npm run serve:web` serves it.

## Turn on accounts

Accounts, friends and rankings live in [Supabase](https://supabase.com), which has a
free plan.

1. Create a project at supabase.com. Save the database password it gives you.
2. Set up the database. The project ref is the part before `.supabase.co` in its URL.

   ```sh
   npx supabase login
   npx supabase link --project-ref YOUR_PROJECT_REF
   npx supabase db push --remote --include-seed
   npx supabase config push
   ```

   The last command turns off email confirmation and sets the email text. It shows
   you each change first.
3. Copy `.env.example` to `.env.local` and fill in the URL and publishable key.
4. Restart with `npx expo start --clear`.

**Email.** Supabase's built-in email only reaches people on your Supabase team, so
"Forgot password" won't work for anyone else until you add an email provider
(Authentication, Emails, SMTP). Once you have, turn on "Confirm email" too. The app
already handles it.

**Running it day to day**, in the Supabase table editor:

- Make yourself a moderator: add a row to `moderators` with your id from `profiles`.
  Restart the app, and Settings shows a Reports screen.
- Approve a business: change `status` to `approved` in `business_claims`.
- Stop giving Plus away: turn off `free_plus_preview` in `app_settings`.

## Colors

Four schemes are in `theme/palettes.ts`. Try one with
`EXPO_PUBLIC_PALETTE=wayfinder npx expo start --clear`, and change `DEFAULT_PALETTE`
in `theme/index.ts` to keep it. The app icon and splash color (`assets`, `app.json`)
are separate and match Cobalt.

## Checks

```sh
npm run typecheck
npm test
```

The database rules have their own tests. They need Docker:

```sh
npx supabase start
npm run test:server
```

## What's in it

| Area | Where |
|---|---|
| Nearby map and list, search, filters | `app/(tabs)/index.tsx` |
| Bathrooms anywhere, from OpenStreetMap | `lib/restrooms.ts`, `components/map` |
| Installable web app | `lib/pwa.web.ts`, `public` |
| Rank flow: bucket, head-to-heads, score | `app/rank.tsx`, `lib/ranking.ts` |
| Friends feed, comments, people, leaderboard | `app/(tabs)/feed.tsx`, `app/activity`, `app/people.tsx`, `app/leaderboard.tsx` |
| Guides | `app/(tabs)/guides.tsx`, `app/guide` |
| The Loo Plus and door codes | `app/plus.tsx`, `app/codes.tsx`, `lib/codes.ts`, `lib/billing.ts` |
| Business promotions | `app/business` |
| Sign in, sign up, profile | `app/welcome.tsx`, `app/sign-in.tsx`, `app/finish-profile.tsx`, `lib/auth.ts` |
| Reporting, blocking, moderation | `app/report.tsx`, `app/blocked.tsx`, `app/reports.tsx`, `lib/visibility.ts` |
| App state, and saving it | `store/AppStore.tsx`, `lib/server.ts` |
| Database, and who can do what | `supabase/migrations` |
| Colors and type | `theme` |

## What's still a stand-in

- **No payments.** `lib/billing.ts` unlocks Plus for free.

## Notes

**Map data.** Nearby loads public toilets within 3 km from OpenStreetMap's Overpass API.
They stay on the phone until someone ranks, saves or lists one, and then it's added to
the database. Overpass is a free, shared service, so run your own or pay for one before
launch, and check CARTO's terms for the web map's tiles.

Stay on Expo SDK 54 while you test with Expo Go: Expo's docs say newer SDKs
aren't in the App Store version. See
[Expo's page on it](https://docs.expo.dev/troubleshooting/expo-go-version-mismatch/).
