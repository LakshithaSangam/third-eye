# Third Eye: production readiness audit

Audit date: 7 Dec 2026. Method: read the source, built it, then drove every route at phone (390 px) and desktop (1366 px) in a real browser as the demo user, and called the API routes.

## 1. What is solid today

| Area | Result |
|---|---|
| Type check and production build | Clean |
| Every route loads (phone and desktop, 13 routes incl. 404) | No page errors, no console errors |
| Google sign-in | Works on an authorised domain (verified against localhost); fails with a clear message on an unauthorised one |
| AI routes | 4 routes respond and validate input (`bad_image`, `bad_json`, `too_large`, `rate_limited`) |
| Cursor effects | Mouse only (`pointerType === 'mouse'`) and switched off by CSS on coarse pointers |
| PWA | Manifest, service worker (shell + hashed assets), installable |
| Secrets | `.env` and `.env.local` are git-ignored and not tracked; the AI key is server-side only |

## 2. Launch blockers (Critical)

| # | Finding | Evidence | Needed to fix |
|---|---|---|---|
| C1 | **There is no real database.** All reports, traffic analyses and evidence live in the browser's `localStorage` (`thirdeye:data:v5`). Firestore is initialised in `src/lib/firebase.ts` but never read or written. Two users, or one user on two devices, share nothing. Community confirmations, the locality feed and the officer view only work on one device. | `src/data/store.tsx`; no `getDoc`/`setDoc`/`onSnapshot` anywhere in `src` | Firestore data model + migration of `store.tsx` behind the same interface |
| C2 | **No file storage.** Photos are kept as data URLs inside `localStorage` (about 5 MB quota), so a handful of reports will fill it. | `store.tsx` persists images inline | Firebase Storage upload + thumbnails |
| C3 | **No security rules, indexes or Firebase config in the repo** (`firestore.rules`, `storage.rules`, `firebase.json`, `firestore.indexes.json` do not exist). | project root | Write and deploy them |
| C4 | **The AI endpoints are open to anyone with the URL** and spend your Gemini/Anthropic quota. The only guard is a per-IP counter held in each serverless instance's memory (resets on cold start, not shared across instances). | `api/_vision.ts` `limited()` | Verify the Firebase ID token on every call, add a durable rate limit and a per-user daily cap |
| C5 | **Phone OTP could be passed with a fixed test code (`123456`)** whenever the SMS provider errored, in any build. **Fixed in this pass** (see section 5). Still open: the "verified" flag and ID-check result are client-side only, so a user can set them in DevTools. | `src/context/KycContext.tsx` | Store verification server-side, enforced by rules |
| C6 | **No real roles.** "Officer view" is a client toggle; there is no officer identity or authorisation, so any user can act as an officer. | `Turn on officer view` in `ReviewQueue` | Custom claims (`role: officer`) + rules |
| C7 | **No push notifications.** No FCM, no messaging service worker, no VAPID key, no token storage. Nearby alerts only fire while the app is open. | no `firebase/messaging` import | FCM web push (+ Capacitor push for the store apps) |

## 3. High

| # | Finding | Status |
|---|---|---|
| H1 | Pages scrolled sideways on phones (35 px on 6 routes, 76 px on History) | **Fixed** |
| H2 | Small touch targets: up to 31 controls under 40 px on the map, 22 px demo-banner dismiss, 28-31 px toggles and range pills in Settings and Analytics | Open |
| H3 | Simulated features that must be gated or removed for launch: "Simulate nearby confirmations" (`CommunityVerification`), simulated walk/drive (`ProximityContext`), "Load demo data" banner (`DemoModeBar`), simulated document/face check (`KycContext`), "AI screening only" ID check | Open |
| H4 | No automated tests, no CI, `lint` is only `tsc`. No error monitoring (Sentry or similar) and no structured server logging | Open |
| H5 | No Terms, Privacy Policy, account deletion or data export. The App Store and Play Store both require these | Open |
| H6 | No native packaging. Store release needs Capacitor (or a TWA for Android only) for camera, geolocation permission prompts, push and store review | Open |
| H7 | No Content-Security-Policy. Other headers added in this pass | Partly fixed |
| H8 | Photo uploads are validated by type and size in the API, but there is no EXIF/GPS stripping before storing a public copy, and no abuse reporting or moderation path for the community feed | Open |
| H9 | Possible latent bug: `EvidenceTimeline.tsx:37` and `trust.ts:87` look up the check label `Duplicate report check`, but `ai.ts` labels it `Duplicate report detection` | Open (verify) |

## 4. Medium and Low

Medium
- Offline: the service worker caches the shell only. There is no offline report queue, and Firestore offline persistence is not enabled (nothing to persist yet).
- Bundle: initial JavaScript was cut by lazy-loading routes (below). `Map3D` (1.1 MB), `EyeScene`/three.js (570 KB, login only) and TensorFlow.js (1.3 MB, loaded only on the traffic page) are already on-demand. Next: image optimisation (`logo-full.png` is 376 KB) and a Lighthouse pass on a production build.
- Accessibility pass (focus order, labels, contrast in the tan light theme, reduced motion on the 3D eye).
- Copy contradictions already flagged: plate-reading claims ("AI never reads plate characters" vs ANPR/OCR wording); "You do not choose severity" vs the Override control.

Low
- `ThirdEye` vs `Third Eye` brand spelling, Title Case vs sentence case labels, abbreviations such as "Traffic viol.".
- Abort noise on `/home` in dev only (`@vite/client`, map worker cancelled on navigation).

## 5. Changed in this pass (all verified: type check, production build, route crawl at phone and desktop)

1. **Mobile overflow**: `AppLayout` main now clips horizontal overflow (a decorative glow in `PageHeader` was 35 px wider than a phone) and the History filter selects shrink to fit. Crawl: 0 px overflow on all 13 routes at 390 px.
2. **Test OTP gated** (`KycContext.tsx`, `vite-env.d.ts`): the fixed code is accepted only when `import.meta.env.DEV` or the deploy sets `VITE_ALLOW_TEST_OTP=true`. A production build with real SMS failure now shows "We could not send the code right now" instead of letting `123456` through.
3. **Route code-splitting** (`App.tsx`): all pages except Login load on demand behind one `Suspense` loader. Largest eager app chunk went from 684 KB to 318 KB (gzip 102 KB).
4. **Security headers** (`vercel.json`): `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Strict-Transport-Security`.

5. **Shared database layer, switched off by default** (C1, C2, C3 groundwork): `src/data/cloudSync.ts` + `src/lib/cloudSerialize.ts`, wired into `store.tsx` with a few lines. With `VITE_USE_FIRESTORE=true`, signed-in (non-demo) accounts read and write Firestore (`reports`, `traffic`, `evidence`) and upload photos to Storage; the reporter's e-mail never leaves the device; a local cache keeps it working offline. With the switch off, or for the demo account, the app behaves exactly as before. 12 unit tests cover the pure helpers (`npm test`).
6. **Firebase project files**: `firebase.json`, `.firebaserc` (project `third-eye-1754d`), `firestore.rules`, `storage.rules`, `firestore.indexes.json`. Owner-only writes, community confirmations limited to adding one confirmation, traffic/evidence private to owner and officers, officer role by custom claim, photos limited to 5 MB images in the account's own folder.
7. **Demo separated from real data**: the "Load demo data" bar and buttons, "Simulate nearby confirmations" and the walk/drive simulation show only for the demo account (or when the shared database is off). A real account never sees them.

8. **Google sign-in hardened** (`AuthContext.tsx`): pop-up first; full-page redirect for installed home-screen apps and when a pop-up is blocked; a clear message inside Instagram/Facebook/LINE in-app browsers (Google blocks sign-in there); the unauthorised-domain error now names the exact host to add; extra error messages (account exists with another method, disabled, too many attempts, storage blocked). Verified in a real browser: pop-up opens Google's sign-in, forced redirect leaves for Google, tunnel host shows the named-domain message, in-app browser shows the guidance. `vercel.json` proxies `/__/auth/*` to Firebase so the redirect flow works on your own domain. Completing a real Google login was not tested (needs a Google account).

### Not yet verified against live Firebase

There is no Java or Firebase CLI on this machine, so the rules could not be run in the emulator, and I did not sign in to your real project. What was verified: type check, 12 unit tests, production build, and both the switch-off and switch-on builds booting cleanly as the demo user across all 13 routes. What still needs a real test once rules are deployed: sign-up, create a report with a photo, see it from a second account, confirm it from the second account, delete it, and officer actions.

To turn it on:

```
npm i -g firebase-tools
firebase login
firebase deploy --only firestore:rules,firestore:indexes,storage
# then set VITE_USE_FIRESTORE=true in .env.local (dev) or Vercel env vars (production)
```

Launch switch inside `firestore.rules`: `phoneOk()` currently returns `true` so testing with the fixed test OTP still works. Change it to require the `phone_number` token claim before launch.

Nothing was committed.

## 6. Proposed order of work

1. **Data layer (C1, C2, C3):** Firestore schema (`users`, `reports`, `confirmations`, `traffic`, `evidence`, `alerts`), Storage uploads, rules + indexes, `store.tsx` swapped to Firestore behind the same hooks so no page changes. Demo mode keeps using local data.
2. **Auth and roles (C5, C6):** server-side verification flag, officer custom claims, rules enforcing them.
3. **AI hardening (C4):** ID-token check, durable rate limit, daily per-user cap, graceful messages (most already exist).
4. **Push (C7):** FCM web push, token storage, a Cloud Function for nearby alerts.
5. **Mobile polish (H2, H3):** 44 px touch targets, hide simulation controls outside demo mode.
6. **Quality (H4, H5, H7):** tests for the pure logic (`ai.ts`, `trust.ts`, `trafficRules.ts`), CI, Sentry, Terms/Privacy, delete-account, CSP.
7. **Store release (H6):** Capacitor wrap, push + camera + location permissions, store assets.

## 7. Decisions and access needed from you

- Firebase console access to deploy rules and functions (or run `firebase login` and `firebase deploy` yourself when I hand over the files).
- Whether the Firebase project is on the **Blaze** plan (needed for Cloud Functions and, in practice, for real SMS OTP beyond test numbers).
- Whether the public demo (one-tap demo user, "Load demo data") should stay in production or be removed.
