# Third Eye

**Civic intelligence for the ward.** Report a road defect or a traffic violation from your phone, and track it all the way to a fix. Built for NexHack 2.0.

Third Eye pairs citizen reporting with a two-stage AI pipeline: **Stage 1** locates and classifies the issue, **Stage 2** scores whether the evidence is genuine. The second stage can hold a report for review, but it never relabels the first. Where a model cannot decide, the app asks a human and says so.

---

## Why it exists

Potholes, overflowing drains, dead streetlights and dangerous junctions get reported to nobody, or to a form that goes nowhere. Third Eye turns a photo and a location into a tracked municipal record, ranks wards by need, and gives officers a clean queue instead of a WhatsApp forward.

---

## Features

### For citizens
- **Report a civic issue** — camera or upload, GPS and timestamp captured automatically, one or more categories, tap the defect on the photo to mark it.
- **Report an emergency without a photo** — fire, accident, fallen tree: filed instantly as an unverified citizen report, trusted once neighbours confirm it.
- **Report a traffic violation** — upload a junction photo or short clip; an on-device model boxes every road user, you tag the violation and tap the rider.
- **Home, a 3D map** — the app opens on a live map you can drag, turn and tilt, full screen, with real 3D terrain, hillshade and a sky (the official MapLibre 3D terrain example). You move on it with a blue dot, a walking figure or a car that turns with your heading, and it keeps updating whether or not alerts are on. Every kind of issue has its own icon and colour, and a tap opens a card with distance, severity, verification, report count, photos and time. Shaded areas show repeat accidents, recorded traffic violations, dark streetlight stretches, and places several residents flag as unsafe.
- **Alerts** (in the Feed and alerts drawer over the map) — one master switch, sound with a volume, vibration, optional voice, an alert distance (100 m to 2 km, or custom) and a choice of what to be alerted about. An alert is a sound, a toast and a pulsing marker, and never takes over the screen. Warnings come only from reports in Third Eye. There is no crime-hotspot alert because the app has no police data.
- **Community feed** (the Feed tab of the same drawer) — every report with its photo, status, verification, confidence, distance and reporter trust, with search, sorting and filters, and a Show on map action. It scrolls on its own, so the map never moves while you read.
- **Evidence Reports** — signed-off municipal inspection PDFs with before/after imagery, detection results, GPS and a QR link back to the live record.
- **Profile** — Civic Trust score, contribution record, KYC identity verification, ward leaderboard.
- Installable **PWA**, light / dark / system themes, one-tap **demo city** to explore every page populated.
- The map is behind a small engine interface. The default is the 3D engine (MapLibre GL JS built on its 3D terrain example, with OpenStreetMap tiles, Mapterhorn terrain, and 3D buildings and places from OpenFreeMap, with its own day and night looks, no key needed), with the flat OpenStreetMap map as a fallback when WebGL is unavailable. Set `VITE_MAP_ENGINE=tile2d` to force the flat map. See [docs/3d-map.md](docs/3d-map.md).

### Detection and AI
- **Two-stage pipeline**, shown as a panel under every result:
  `Image → Stage 1 detection → Stage 2 authenticity → confidence & severity → report`
- **Civic detection** — the reporter taps the defect, or a saliency pass suggests a spot to confirm. A regular or symmetric surface (a drain grate, a manhole cover) is rejected as *not a pothole* instead of boxed as one. Severity is graded from the image, not entered by the citizen.
- **Traffic detection** — real on-device object detection with **TensorFlow.js + COCO-SSD**: people, motorcycles, cars, buses and trucks, with real confidence and a real count. Compliant road users are drawn green; the tagged violation snaps to the nearest detected rider and turns red. Helmet, seatbelt and signal state are not COCO classes, so that call stays citizen-tagged and officer-confirmed.
- **Authenticity engine** — AI-generated-image check, perceptual-hash duplicate and web-reuse match, GPS and landmark validation, capture-metadata check, combined into a score out of 100. Below the threshold (default 70) a report is held in **Pending Authenticity Review** and kept out of the public map, analytics and alerts.

### For the municipality
- **Ward Analytics** — reporting volume, resolution rate, average response time, hotspots, a by-ward table, category breakdown and weekly / monthly trends.
- **Review Queue** — officer-gated, held reports lowest-score-first, approve or uphold with one click.
- **Ward reporting policy** — e.g. prefer the in-app camera for stronger authenticity.

### Trust and anti-abuse
- **Civic Trust score** per citizen with trust badges (Trusted Citizen, Verified Contributor, Active Reporter).
- **KYC identity verification**, false-report tracking, restricted accounts.
- **Community verification** — neighbours confirm a fix with one tap.
- **No fabrication rule** — the app never invents a checkable fact about a real upload: no made-up number plates, no guessed violation types, no phantom boxes.

---

## Tech stack

| Layer | Choices |
|---|---|
| Client | React 18, TypeScript (strict), Vite 5, React Router 6 |
| UI & state | Tailwind CSS 3, Framer Motion, React Hook Form, Context + localStorage (versioned, cross-tab sync), bespoke SVG maps & charts |
| On-device AI | TensorFlow.js + COCO-SSD, perceptual hash / dHash, image forensics (edge, noise, periodicity), saliency region estimator |
| Cloud services | Firebase Auth, Cloud Firestore, OpenStreetMap locality lookup, jsPDF + QRCode for evidence export |
| Delivery | PWA (installable, offline shell, service worker), Vercel (static SPA) |

---

## Demo video

<video src="https://github.com/LakshithaSangam/third-eye/raw/main/docs/demo-part-1.mp4" controls width="100%"></video>

<video src="https://github.com/LakshithaSangam/third-eye/raw/main/docs/demo-part-2.mp4" controls width="100%"></video>

<video src="https://github.com/LakshithaSangam/third-eye/raw/main/docs/demo-part-3.mp4" controls width="100%"></video>

<video src="https://github.com/LakshithaSangam/third-eye/raw/main/docs/demo-part-4.mp4" controls width="100%"></video>

If the players do not load, download the clips directly:
[part 1](docs/demo-part-1.mp4) · [part 2](docs/demo-part-2.mp4) · [part 3](docs/demo-part-3.mp4) · [part 4](docs/demo-part-4.mp4)

## Screenshots

<p align="center">
  <img src="docs/screenshots/nearby.png" width="49%" alt="Nearby home screen: live map with the Alerts panel" />
  <img src="docs/screenshots/community-feed.png" width="49%" alt="Nearby home screen: community feed beside the map" />
</p>
<p align="center">
  <img src="docs/screenshots/review-queue.png" width="49%" alt="Officer review queue" />
  <img src="docs/screenshots/analytics.png" width="49%" alt="Ward analytics" />
</p>
<p align="center">
  <img src="docs/screenshots/evidence-pdf.png" width="49%" alt="Generated evidence PDF" />
</p>

> Screenshot files are not in this repo yet. Save the PNGs into `docs/screenshots/` with the names above and push, and they will render here.

---

## Run locally

```bash
npm install
cp .env.example .env   # fill in your Firebase project keys
npm run dev            # http://localhost:5173
```

```bash
npm run build          # typecheck + production build to dist/
npm run preview        # serve the build
```

## Deploy (Vercel)

1. Import the repo at [vercel.com](https://vercel.com). It auto-detects Vite; `vercel.json` handles SPA routing and caching.
2. Add the `VITE_FIREBASE_*` variables from your `.env` under **Settings → Environment Variables**, then redeploy.
3. Add the `*.vercel.app` domain under **Firebase Console → Authentication → Authorized domains**.
4. On a phone, open the URL and **Add to Home Screen** to install it as an app.

---

## Project layout

```
src/
  pages/           route screens (Nearby is the home screen, ReportIssue, TrafficDetection, ...)
  components/       ui/ primitives, layout/ shell, nearby/ panel parts, map/ map-engine interface
  context/          Theme, Auth, Kyc, Toast, Location, Proximity providers
  data/             localStorage-backed store
  lib/              ai.ts (two-stage pipeline), vehicleDetect.ts (COCO-SSD),
                    imageForensics.ts, imageRegions.ts, catalog, geo, demo data
  types/            shared TypeScript types
```

---

## Honest limitations

- **No application server.** Records persist in the browser (versioned localStorage) for the demo. Firebase is wired for auth and is the intended backend.
- **No trained civic-defect model.** Civic detection is human-tap-confirmed plus lightweight image heuristics, not a CNN.
- **COCO-SSD sees vehicles and people, not violations.** Helmet, seatbelt, triple riding and signal state are citizen-tagged and officer-confirmed.
- **Number-plate recognition** appears on the bundled sample scene only. It is never fabricated for a real upload.
- **Identity verification (KYC) is simulated.** Any ID number and any document / selfie photo pass, and nothing leaves the browser. In production this step calls DigiLocker, Aadhaar eKYC or a KYC provider.
- Some authenticity sub-checks (GPS cross-reference, landmark match) use representative data in this build; the pipeline and thresholds are real.

---

Built for NexHack 2.0.
