# The Loo

Beli for bathrooms. Find a good one near you, rank it against every other one
you've been to, and see where your friends go. Product decisions live in
[SCOPE.md](SCOPE.md).

## Run it on your phone

You don't need Xcode for this. Install **Expo Go** from the App Store, or update it if you
have it, then:

```sh
npm install
npx expo login
npm run phone
```

Scan the QR code with your iPhone camera. This goes through the internet, so it works on
any network. It needs a free Expo account and port 8081, so close any other copy of Expo
first. If the tunnel won't start, `npx expo start --tunnel ngrok` uses a different one.

On home Wi-Fi `npx expo start` reloads faster, but the phone has to reach your computer
directly. **"The request timed out"** in Expo Go means it can't: campus and office Wi-Fi
often keep devices apart. Use `npm run phone` there. At home, check that Expo Go is allowed
under Settings, Privacy & Security, Local Network on the iPhone, that any VPN is off, and
that your computer's firewall lets Node accept connections.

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
3. Copy `.env.example` to `.env.local` and fill in the URL and publishable key. Add a free
   [CARTO key](https://carto.com/basemaps/apikey) for the web app's map.
4. Load the places: add your secret key to `.env.local` as `SUPABASE_SECRET_KEY`, run
   `npm run places:load`, then delete that line.
5. Restart with `npx expo start --clear`.

**Email.** Supabase's built-in email only reaches people on your Supabase team, so
"Forgot password" won't work for anyone else until you add an email provider
(Authentication, Emails, SMTP). Once you have, turn on "Confirm email" too. The app
already handles it.

**Running it day to day**, in the Supabase table editor:

- Make yourself a moderator: add a row to `moderators` with your id from `profiles`.
  Restart the app, and Settings shows a Reports screen. You can also delete any place from
  its page. Everyone else can only delete ones they added that nobody else has used.
- Approve a business: change `status` to `approved` in `business_claims`.
- Stop giving Plus away: turn off `free_plus_preview` in `app_settings`.

## Colors

Eleven schemes are in `theme/palettes.ts`. Try one with
`EXPO_PUBLIC_PALETTE=peach npx expo start --clear`, and change `DEFAULT_PALETTE`
in `theme/index.ts` to keep it. The app icon and splash color (`assets`, `app.json`)
are separate and match Mocha.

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
| Bathrooms anywhere | `lib/restrooms.ts`, `lib/places.ts`, `lib/cities.ts`, `components/map`, `scripts/places` |
| Installable web app | `lib/pwa.web.ts`, `public` |
| Rank flow: four taps a visit, averages, ties | `app/rank.tsx`, `lib/ranking.ts` |
| Friends feed, comments, people, leaderboard | `app/(tabs)/feed.tsx`, `app/activity`, `app/people.tsx`, `app/leaderboard.tsx` |
| Guides | `app/(tabs)/guides.tsx`, `app/guide` |
| Opening hours, and open now | `app/hours`, `components/hours`, `lib/hours.ts`, `lib/placeTime.ts`, `scripts/places/zones.py` |
| Live reports: closed, long line, no paper | `lib/status.ts`, `lib/statusBoard.ts`, `store/status.ts` |
| What you need, first | `app/needs.tsx`, `lib/needs.ts` |
| Road trips | `app/trip.tsx`, `components/trip`, `lib/trips.ts`, `lib/route.ts` |
| Notifications | `app/notifications`, `lib/notifications.ts` |
| Private profiles and visits, follow requests | `app/privacy.tsx`, `app/requests.tsx`, `lib/privacy.ts`, `store/privacy.ts` |
| Yearly recap and streaks | `app/recap`, `lib/recap.ts` |
| The Loo Plus and door codes | `app/plus.tsx`, `app/codes.tsx`, `lib/codes.ts`, `lib/billing.ts` |
| Business promotions | `app/business` |
| Sign in, sign up | `app/welcome.tsx`, `app/sign-in.tsx`, `app/finish-profile.tsx`, `lib/auth.ts` |
| Profiles: photo, color, favorites | `app/edit-profile.tsx`, `components/people/ProfileView.tsx`, `theme/profile.ts` |
| Reporting, blocking, moderation | `app/report.tsx`, `app/blocked.tsx`, `app/reports.tsx`, `lib/visibility.ts` |
| App state, and saving it | `store/AppStore.tsx`, `lib/server.ts` |
| What each screen loads, a page at a time | `store/views.ts`, `store/useView.ts`, `lib/cache.ts` |
| Database, and who can do what | `supabase/migrations` |
| Colors and type | `theme` |

## What's still a stand-in

- **No payments.** `lib/billing.ts` unlocks Plus for free.
- **Routes.** Road trips ask OSRM's free demo server, which is for light use only and can
  turn anyone away. The app then draws a straight line and says so. Before launch, run or
  pay for your own and set `EXPO_PUBLIC_ROUTE_URL`.
- **Notifications stay in the app.** Sending them to the lock screen needs an Apple
  Developer account and a real build. Watch for inserts on the `notifications` table.

## Notes

**Map data.** Nearby loads public toilets within 3 km from OpenStreetMap's Overpass API.
The 42 kinds of place in `constants/places.ts` come from `data/places` for the 1,099 cities
of `constants/cities.json` (about 1.09 million places, loaded into the `places` table). 689 of the
cities are in the US, and the 244 in `scripts/places/college-towns.json` get the fullest lists.
Elsewhere, and in the demo, OpenStreetMap fills in some of those too.
Most say "not confirmed" until someone ranks them. A place moves to `bathrooms` the first
time someone ranks, saves or lists it. Overpass is a free, shared service, so run your own or pay for one before
launch. CARTO's free key has a monthly limit, lower for commercial use.

`scripts/places/build.py` rebuilds that data from [Overture Maps](https://overturemaps.org),
and `scripts/places/well-known.json` lists famous spots it should include. Google's Places
data isn't used: its terms don't allow showing it with a map that isn't Google's, and only
allow storing place IDs long term.

**Opening hours** come from OpenStreetMap, or from whoever last set them in the app.
`constants/zones.json` says which clock each city keeps. Run `scripts/places/zones.py` again
after changing the cities.

Credits: place data from Overture Maps Foundation (CDLA-Permissive-2.0, CC0) and
OpenStreetMap contributors (ODbL), cities from GeoNames (CC BY 4.0).

Expo Go from the App Store opens only the newest Expo SDK, 58 at the moment. When Expo
releases another one, upgrade with `npx expo install expo@latest --fix`. See
[Expo's page on it](https://docs.expo.dev/troubleshooting/expo-go-version-mismatch/).
