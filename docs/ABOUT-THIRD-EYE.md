# Third Eye: everything about the app

## In one sentence
Third Eye is a civic-intelligence app. A citizen photographs a problem on the street (a pothole, garbage, a broken streetlight, a traffic violation, a safety hazard) and AI reads the photo, checks it is genuine, and turns it into a tracked record on a shared live map that the community and the municipality can both see, until it is fixed and verified.

*Tagline: "Civic intelligence for the ward."* Built for NexHack 2.0 and presented for ELP2.

---

## 1. The problem
Potholes, overflowing drains, dead streetlights and dangerous junctions are reported to nobody, or to a form that goes nowhere. There is no photo evidence, no location proof, no status, no way to tell a real report from a fake one, and no way for the person who reported it to see what happened. Authorities, meanwhile, get unverified complaints they cannot prioritise.

## 2. The idea
Treat every report like a small piece of evidence:

**Photo + location + time → AI detection → authenticity check → confidence and severity → tracked municipal record → community and officer verification → resolved.**

Citizens get transparency. The municipality gets reports that are already checked and ranked. Everyone sees the same live picture of the ward.

---

## 3. Who uses it
| Role | What they do |
|---|---|
| **Citizen** | Reports issues and violations, follows the map and the community feed, verifies neighbours' fixes, builds a Civic Trust score. |
| **Municipal officer** (officer view) | Works the Review Queue of held reports, approves or upholds them, reads Ward Analytics. |
| **Community** | Confirms that a reported fix is real with one tap (community verification). |

---

## 4. What a citizen can do

### Home
After sign-in the citizen lands on **Home**: a greeting, their locality, live counts (open issues, resolved, traffic clips), two big actions (**Report a civic issue**, **Report a traffic violation**), quick-action cards, recent activity, their Civic Trust summary, and a short "How Third Eye works".

### Report a civic issue
- Take a photo with the camera or upload one. **GPS and timestamp are captured automatically.**
- Choose one or more categories: **Pothole, Garbage, Waterlogging, Damaged road, Broken streetlight, Public safety, Other.**
- Tap the defect on the photo to mark exactly where it is. If they don't, an image pass suggests a spot to confirm.
- A vision AI can auto-detect the issues in the photo and write a title and description. Its claims are cross-checked, and nothing is invented.
- Emergencies (fire, accident, fallen tree and similar) can be filed **without a photo**, instantly, as an *unverified citizen report*. They become trusted once neighbours confirm them.

### Report a traffic violation
- Upload a junction photo or a short clip.
- A real on-device model (TensorFlow.js + COCO-SSD) draws a box around every road user: people, motorcycles, cars, buses, trucks. The count and the confidence are real.
- The citizen tags the violation and taps the rider. There are 15+ violation types, including helmet, signal jumping, wrong-side driving, illegal parking, seatbelt, speeding, wrong lane, mobile phone use, triple riding, overloading, stop-line, zebra blocking, no entry, illegal U-turn, bus lane and footpath driving.
- Detections below the confidence threshold, or that don't persist across enough frames, are dropped before any rule runs. A detection is never a violation by itself.

### The map (the main screen)
- A full-screen live **3D map** (MapLibre GL with real terrain, hillshade, sky and 3D buildings; satellite by default) that you can drag, rotate and tilt.
- Every report is a pin, clustered when zoomed out, with a card showing photo, status, verification, confidence, distance and reporter trust.
- **Layers and filters** by category and status; "Show on map" from any feed item.
- **Accident-prone zones** and area warnings shown as risk zones.

### Alerts and community feed
- **Proximity alerts**: "a reported issue is nearby". One master switch, sound with volume, vibration, optional voice, an alert distance (100 m to 2 km or custom), and a choice of which topics to hear about. A persistent **Skip** silences a spot.
- **Community feed**: every report with its photo, status, verification, confidence, distance and reporter trust, with search, sort and filters.
- **Locality-aware**: the app works out the user's locality and shows a "civic network" for it. A live-location mode is kept separate from alert settings.

### Evidence Reports
Signed-off municipal inspection **PDFs** with before/after imagery, detection results, GPS, a timeline and a **QR code** linking back to the live record.

### History and report detail
Every report a user filed, with its full timeline: *Submitted → Under review → Awaiting verification → Resolved*. Resolution is recorded as Resolved, Partially resolved or Not resolved, with a before/after comparison.

### Profile and Civic Trust
- A **Civic Trust score** (0–100) with levels: *Trusted Citizen, Verified Contributor, Active Reporter, New Contributor, Restricted Account.*
- Trust badges, a contribution record, and a ward leaderboard.
- **Identity verification (KYC)** for Aadhaar, Voter ID, Driving Licence or Passport. *In this build the ID check is simulated* (see limitations).

### Settings, themes and install
- Light, dark or follow-the-system theme. Dark is "Emerald night"; light is "Emerald on dark beige".
- Installable as a **PWA** on a phone (offline shell, service worker, home-screen icon).
- Alert, map and privacy preferences.

### Demo mode
A one-tap **demo city** loads sample reports so every page is populated, plus a guided walkthrough for each page. Used for presentations.

### The opening animation
On a fresh open, the Third Eye logo (rebuilt as vector artwork) blinks three times; on the third blink the camera travels through the eye and the app is revealed from inside it. It plays once per page load, and respects reduced-motion settings.

---

## 5. What the AI actually does

### Two-stage pipeline (shown under every result)
`Image → Stage 1: detection → Stage 2: authenticity → confidence and severity → report`

- **Stage 1, detection.** Civic issues are located with a human tap plus image heuristics and, when configured, a server-side vision model. Regular or symmetric surfaces (a drain grate, a manhole cover) are rejected as *not a pothole*. Traffic detection uses real on-device COCO-SSD.
- **Stage 2, authenticity.** A score out of 100 combining: AI-generated-image check, perceptual-hash duplicate and web-reuse match, GPS and landmark validation, and a capture-metadata (EXIF) check. Below the threshold the report is **held for officer review** instead of being rejected outright.
- **Verdicts:** *Verified evidence*, *Requires manual review*, *Rejected*.
- **Severity:** Low, Medium, High.

### The "no fabrication" rule
The app never invents a checkable fact about a real upload: no made-up number plates, no guessed violation types, no phantom boxes. Anything simulated is labelled as simulated.

---

## 6. For the municipality
- **Ward Analytics**: reporting volume, resolution rate, average response time, hotspots, a by-ward table, category breakdown, weekly and monthly trends.
- **Review Queue**: officer-gated list of held reports, lowest authenticity score first, approve or uphold with one click.
- **Ward reporting policy**: for example, prefer the in-app camera for stronger authenticity.
- **Officer view** unlocks the officer-only screens inside the same app.

---

## 7. Trust and anti-abuse
- Civic Trust score with change history per citizen.
- KYC identity verification, false-report tracking, restricted accounts.
- Community verification of fixes.
- Duplicate detection and image-reuse detection.
- Authenticity gating with officer review.

---

## 8. How it is built
| Layer | Choices |
|---|---|
| Client | React 18, TypeScript (strict), Vite 5, React Router 6 |
| UI | Tailwind CSS 3, Framer Motion, GSAP (scroll reveals), React Hook Form, lucide icons, custom SVG charts and map backdrops |
| Maps | MapLibre GL JS (3D terrain, OpenStreetMap tiles) behind a small map-engine interface |
| On-device AI | TensorFlow.js + COCO-SSD, perceptual hashing, image forensics (edge, noise, periodicity), saliency region estimation |
| Server AI | Vercel functions in `api/` (civic photo analysis, authenticity, traffic, ID check). The AI provider key stays on the server. |
| Cloud | Firebase Auth and Cloud Firestore, OpenStreetMap locality lookup, jsPDF + QRCode for evidence export |
| State | React Context plus versioned localStorage with cross-tab sync |
| Delivery | PWA, deployed as a static SPA on Vercel (`vercel.json`) |

**Structure:** `src/pages` (screens), `src/components` (ui, layout, map, nearby, fx), `src/context` (Theme, Auth, KYC, Toast, Location, Proximity), `src/lib` (AI, geo, catalog, trust, demo data), `api/` (server functions).

---

## 9. Honest limitations (say these out loud if asked)
1. **No application server for records.** Reports persist in the browser (localStorage) for the demo. Firebase is wired for sign-in and is the intended backend.
2. **No trained civic-defect model.** Civic detection is tap-confirmed plus heuristics (and an optional vision model), not a custom-trained network.
3. **COCO-SSD sees vehicles and people, not violations.** Helmet, seatbelt, triple riding and signal state are citizen-tagged and officer-confirmed.
4. **Number-plate recognition** appears only on the bundled sample scene, and is never fabricated for a real upload.
5. **Identity verification is simulated.** Any ID number and any document or selfie passes, and nothing leaves the browser. Production would call DigiLocker, Aadhaar eKYC or a KYC provider (licensed access needed).
6. Some authenticity sub-checks (GPS cross-reference, landmark match) use representative data in this build. The pipeline and thresholds are real.

## 10. Next steps
Real ID verification, a shared database for all users, accuracy testing of the AI, a ward pilot with a municipality, and a native phone app.

---

## 11. Quick pitch lines
- *"Report it, we verify it, the ward fixes it, and you can see every step."*
- *"Every report is evidence: photo, place, time, and an AI authenticity score."*
- *"The map is the product: one live picture of the ward that citizens and officers share."*
