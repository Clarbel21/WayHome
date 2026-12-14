# WayHome

> **New presentation:** the website now opens the continuous 14-slide stage story, with visuals on the left, Sprout in the center and brief copy on the right. Space advances the performance; **P** opens presenter controls, watch pairing and **Reset Presentation**. The older interactive prototype remains at `#/together`, the caregiver dashboard at `#/caregiver`, and the product overview at `#/overview`.

The presentation watch kit is available from **P → First-time watch setup** and at `story/watch-kit/WayHome-watch-install.zip`. It contains compiled firmware, source, matching SD assets and installation instructions. Clarine must install and verify it on the physical watch. With supported paired firmware, Momo’s recorded voice plays on the watch; otherwise it plays on the laptop. See [presentation guide](src/presentation/README.md) and [watch installation](firmware/wayhome-watch/PRESENTATION.md).

**Helping people find their way home.** A working, local-first Moonshot 101 prototype for a dementia-support companion and caregiver dashboard. Educational simulation, not a medical device. Location, calls, messages and emergency dispatch are simulated. Optional watch pairing and a connected demo phone are supported.

## Run on your laptop

Use Node.js 22.12+ (Node 24 recommended) and npm.

```sh
npm ci
npm run dev
```

Open the address printed by Vite. Start with the landing page, then enter Companion Mode or Caregiver Dashboard. No environment variables or secrets are needed. Internet access is only used for optional OpenStreetMap tiles or custom photo URLs; built-in landmark illustrations work offline. If tiles fail, the app shows an offline route diagram.

```sh
npm run build       # TypeScript check + production bundle in dist/
npm run preview     # Serve the production build
npm test            # State machine and core store tests
npx playwright install chromium
npm run test:e2e    # Browser interaction, persistence, cross-tab SOS, mobile tests
```

Static hosting works without rewrite rules: the app uses hash routes (for example `/#/companion`) and relative asset paths.

## Demonstrate in 2–3 minutes

1. Choose **Start Guided Demo** on the landing page. Click **Begin story**.
2. Use **Next** and **Back** to explore the eight narrated steps. Spend 15–20 seconds on each.
3. Try the wearable controls, including **I need help**, approved landmark recognition, **I'm confused**, and caregiver help.
4. The final step demonstrates an alternate **simulated SOS**. No real emergency services are contacted.
5. Open **Alerts** to see timestamps and mark requests read. **Reset presentation** starts the scenario again.

For a side-by-side pitch, open `/#/together`: the wearable and the caregiver phone share one desktop viewport and respond to the same event at the same moment; on small screens they stack. To show the two interfaces on separate screens of the same browser instead, open `/#/companion` and `/#/caregiver` in two tabs on the same origin. Hold SOS on the wearable for two seconds (pointer or hold Space/Enter with focus on the button). The caregiver alert and digital twin synchronize via localStorage events. These two legacy views synchronize only within this browser. For separate devices, use **Connect phone** in the presentation to pair the dedicated `#/phone` app through the demo service; see [connected phone setup](CONNECTED_PHONE.md). Calls and emergency actions remain simulated.

The **Demo Control Center** offers all nine scenario events plus reset. Full demo reset recreates fictional starting observations and is blocked during an unresolved S5; it preserves edited profiles and landmarks. Starting a normal walk changes the walking scenario only; it never reconnects the device or confirms wear. Device disconnection retains last known location and blocks simulated movement. Route progress is discrete demo movement, not real directions.

## Product structure

WayHome is organized as two experiences instead of separate screens:

```
Wearer experience — Companion Mode (`#/companion`)
├── Home            four large tiles: Go home, Call family, Talk, Memories
├── Companion       Sprout conversations and gentle check-ins
├── Memory Garden   reminiscence activities and the growing garden
└── Guided return   landmark-photo route home

Caregiver experience — caregiver workspace (`#/caregiver`)
├── Overview        status, live location, alerts, emergency assistance, digital twin
├── Contacts        validated caregiver contacts with escalation order
├── Safety          shared safety policy, safe zone, notification history
├── Landmarks       familiar places with separate memory/navigation approvals
├── Memories        Memory Library and Memory Journeys
└── Activity history  alert timeline, notification receipts, garden history
```

The caregiver sidebar groups its pages under **Overview & safety**, **Care settings** and **Present**; Companion Mode — the wearer experience — is one link away at the bottom of the sidebar, and `#/together` shows both experiences in one desktop viewport.

## Features

- Sprout wearable with blinking, breathing, reassuring expressions and optional browser speech
- Six explicit companion states, deterministic simulation events, two-second SOS
- Caregiver overview, live sample map, offline route, alert center, synchronized digital twin
- Landmark create/edit/delete, built-in images/custom photo URLs, approval gates for guidance
- Persisted profiles, notification indicators, large text and reduced motion preferences
- Guided presentation with Next, Back, Reset and step selection
- Responsive layouts, keyboard focus states, form validation and image fallback

## Architecture

- `src/store.ts`: typed states, event transition function, Zustand persisted store, cross-tab synchronization
- `src/services/device.ts`: `DeviceService` and typed GPS/SOS/battery/wear/connection events; the simulated adapter plus `applyDeviceEvent`, the shared mapping every device event flows through
- `src/services/ble.ts`: `BleDevice`, a Web Bluetooth adapter for the ESP32-S3 Sprout watch ([firmware](#esp32-s3-sprout-watch)); both adapters are interchangeable and write the same store state
- `src/components/`: shared wearable, Sprout illustration, safe image fallback, Leaflet route, device pairing panel
- `src/App.tsx`: routed caregiver, companion, landing and guided presentation views
- `src/styles.css`: warm ivory/sage visual system and responsive/accessibility styles with Tailwind integration
- `public/images/`: bundled original SVG landmark illustrations, no third-party image dependency
- `firmware/wayhome-watch/`: Arduino firmware for the Waveshare ESP32-S3-Touch-AMOLED-2.06
- `tests/`: deterministic store tests and Playwright browser flows

Data stays in this browser under `wayhome-v1`. This app is a presentation prototype; it has no clinical validation or real safety monitoring. Browser speech support and available voices vary. Optional map requests go to OpenStreetMap; route coordinates represent a fictional walk and must not be used for navigation.

## ESP32-S3 Sprout watch

The watch firmware in [`firmware/wayhome-watch/`](firmware/wayhome-watch/) runs on the Waveshare ESP32-S3-Touch-AMOLED-2.06. It shows the companion UI (tiles, route steps, 2-second-hold SOS) and streams the device events over BLE: real battery percentage from the AXP2101, wear motion from the QMI8658 IMU, and simulated route progress (the board has no GNSS). To pair, open the demo page's **Wearable configuration** panel and click **Connect Sprout watch** (Web Bluetooth needs Chrome/Edge/Android on HTTPS or localhost). The watch is a demo aid: no call, GPS fix or emergency service is ever real. Protocol and build instructions are in the firmware README.

## GitHub Pages deployment

The Pages workflow builds and deploys on pushes to `main`, or manually through Actions → Deploy WayHome to GitHub Pages → Run workflow. In repository Settings → Pages, select **GitHub Actions** as the source. After a successful deployment, visit https://clarbel21.github.io/WayHome/. Routing, lazy-loaded maps, and bundled landmark images support this repository subpath.

## Companion personalization and emergency assistance

Under **Caregiver → Settings → Companion Personalization**, enter a name (1–24 Unicode characters), then choose **Save companion name**. The greeting, digital twin, dashboard, guided script and avatar labels update immediately. **Reset to Default** restores Sprout. Existing saved profiles receive the default name without losing other settings.

Under **Caregiver → Emergency Assistance**, choose **Simulate Police Notification**, review the confirmation, and supply an alert reason. Confirming creates a local emergency event with the wearer, fictional route coordinates, time, safety status and reason; no police, SMS, calls or emergency API are contacted. Cancel or Escape leaves the simulation unchanged. SOS still logs immediately from every state, including when notification indicators are disabled.

S5 remains active through acknowledgment and **Request incident resolution**. Acknowledgment is receipt only, not a safety claim. The request moves the incident to **awaiting verification** without changing device inputs. An independent caregiver confirmation ends the incident. Device verification is tracked separately: unresolved readings remain visible and still block navigation, while caregiver-reviewed local memory activities may continue. Neither step changes connection/wear observations or fabricates a wearer check-in. Full **Reset Demo** is unavailable during unresolved S5 and cannot bypass verification.

See `PROJECT_AUDIT.md` for verified coverage and remaining gaps. Memory Garden now provides the separate reminiscence activities described below. Safety landmark recognition remains separate from these activities.

## Memory Garden

From **Companion Mode**, choose **Explore Memories**, then **Let's begin**. Explore Familiar Faces, My Happy Places, Music Memories, Everyday Moments, and the growing Memory Garden. The activity menu shows at most three activity choices at once; **More activities** reveals the others. Names and family stories stay hidden until a gentle response/reveal. Approved content rotates on repeated visits. There are no tests of correctness, countdowns, scores, streaks, penalties or predictions. Every completed interaction adds a garden keepsake, once per activity visit. Skipping or exiting never removes progress. Everyday Moments accepts the wearer’s chosen order, not a graded “correct” answer.

Use **Caregiver → Memory Library** to add/edit/delete people, places, songs and three-step routines, manage approval, preview content and see timestamped selected/completed/skipped/exited/paused history (latest 300 retained; 30 displayed). New personal entries start unapproved. Only approved content can be selected or revealed in Companion Mode; revoking approval or deleting an active entry immediately hides it. Caregiver previews can show unapproved content, clearly labeled, without affecting progress. Built-in family/place content is fictional, original SVG illustration—not an actual family photograph. Upload authorized photographs for a personal presentation.

**Photos and audio:** files stay as blobs in IndexedDB (`wayhome-memory-media`), never large base64 strings in localStorage. Photos support PNG/JPEG/WebP/GIF up to 5 MB. Audio supports MP3/WAV/Ogg/M4A/WebM/FLAC up to 20 MB; codec availability depends on the browser. Only use your own or properly authorized recordings. No music is streamed, scraped or provided as copyrighted sample audio. Without a recording, the app explicitly says nothing is playing. Sound is off by default; enabling it still requires an explicit Play. Playback stops when the activity closes or safety interrupts it.

**Preferences:** preferred activities filter the menu (none selected means all remain available). Duration, reminder frequency and music notes are saved caregiver preferences; they do not create timers, scheduled notifications, popups or adaptive difficulty. Optional music sound is separate from the existing companion voice setting. The saved avatar name is used throughout the activities.

**Storage and backup:** memory metadata, engagement and garden progress use a separate localStorage key (`wayhome-memory-v1`); the existing safety store remains separate. Data is specific to this browser profile/origin. Same-origin tabs share data, but browsers/devices do not sync. IndexedDB and localStorage can be cleared/evicted, so keep a private downloadable backup of important media. **Export metadata JSON** exports library entries only. **Back up with media** embeds uploaded files in a downloadable JSON, not localStorage. **Import backup** validates and adds new copies without overwriting existing entries; review approvals after importing. Metadata-only files cannot restore missing uploaded media. Library backups do not include garden progress, history, or preferences. Clearing browser data removes those; full demo/safety resets do not remove the garden. Private browsing or disabled browser storage can prevent saving, and missing media gets a friendly fallback.

**Safety:** any non-normal safety state or disconnection/removal pauses Memory Garden. SOS immediately uses the existing S5 machine and caregiver alert history. The paused activity and garden remain saved. Request resolution and complete verification in Emergency Assistance, then explicitly **Resume activity**. Activities cannot clear S5, issue navigation instructions, or change safety rules.

**Presentation:** choose **Demo Control Center → Memory Garden Demo → Prepare sample demo**. This explicitly adds approved fictional sample copies without changing personal entries. Use Next/Back through the ten-step story: invitation, familiar face, reveal, growing flower, happy place, caregiver history, then simulated SOS interruption. **Reset sample scenario** preserves garden/history and does not clear an emergency. Reset S5 from Emergency Assistance before replaying. Open `/#/together` to show caregiver updates alongside the wearer in one viewport.

This is a reminiscence and connection prototype, not a diagnostic test or proven dementia treatment. GitHub Pages continues to deploy through the existing workflow on pushes to main, including all routes/assets under `/WayHome/`.

## Safety review, modular attachments and shared memory-place photos

See `IMPLEMENTATION_DECISIONS.md` for the design decisions and `DEMO_REFINEMENTS.md` for a short presentation script.

**Incident lifecycle:** active → awaiting verification → resolved, alongside the existing S0–S5 companion states. A new SOS always records an urgent event and returns the incident to active, invalidating pending verification. Read/acknowledged alerts do not mean anyone is safe. Before closing an incident, the caregiver independently checks on the wearer and explicitly confirms help was received. Restoring the connection, recording fresh attachment observations and clearing outstanding scenario readings are separate device/navigation review steps. Disconnected/unknown/possibly removed/not worn inputs remain pending for device/navigation review; they no longer prevent a caregiver from recording that help was received. The app never repairs those readings as a side effect. “No active alerts” is not a guarantee of safety. Only a full fictional demo-fixture reset clears history, and that reset is blocked while S5 is unresolved.

**Deterministic scenario controls:** Demo Control Center and Emergency Assistance provide route deviation (≥100 m with GPS confidence ≥60%), prolonged inactivity (≥15 simulated minutes), missed check-ins (≥2), and low GPS confidence (<60%). Support priority is handover > reorientation > check-in; SOS always overrides all of them. Low-confidence GPS suppresses deviation inference and pauses guidance. Readings are manually simulated, not wall-clock or actual GPS monitoring. Nothing automatically dispatches police. Clear readings explicitly, then review the check-in; clearing readings alone does not clear S5 or certify safety.

**Wearable modules:** choose Wristwatch, Pendant, or Clothing clip in Settings, Demo Control Center, or Emergency Assistance. Wristwatch uses simulated strap + skin contact; pendant uses lanyard + near-body proximity; clip uses clip attachment + garment motion. Both positive readings infer likely worn; both negative infer not worn; conflicting readings infer possibly removed; missing readings or disconnection mean unknown. All four outputs are uncertain inferences. Stillness can be rest, so these are illustrative rules rather than validated wear detection. Switching attachment or reconnecting clears wear observations. The digital twin changes its case/attachment styling. Modular inspiration does not imply integration with Memoket Gem hardware.

**Optional memory suggestions:** Memory Garden uses approved content, explicit preferred types, music notes, brief/unhurried preference and selected/completed/skipped history. It explains each optional idea and offers variety after a skip while leaving the skipped activity available. Suggestions never launch an activity, score cognition, change difficulty, penalize skipping or create a streak.

**Memory-place proposals:** in Memory Library, an approved place with an image can be proposed for guidance. Add a separate simple navigation instruction; it is never copied from the reminiscence story. A pending independent landmark is created with navigation approval off. Go to Familiar landmarks, review its photo/place/instruction, and explicitly select **Separately approve for navigation**. Only then may it appear in guidance. Uploaded photographs are copied into independent IndexedDB blobs so deleting the memory does not delete the navigation photo. Changing reminiscence approval later does not change navigation approval; revoke each separately. Existing library backups do not include separate navigation copies or landmark metadata, and browser storage remains local to the origin.

**Limitations:** these thresholds, inputs and verification checks are demonstration assumptions, not a clinical/device safety system. Attachment uncertainty is deliberately conservative. History and incident records are browser-local; concurrent tab writes still use last-write-wins and are not a reliable emergency transport. Previously saved binary wear data migrates to unknown and needs fresh simulated observations. The ESP32-S3 watch pairs over BLE and reports real battery/motion telemetry, but its route progress stays simulated (no GNSS) and no medical, GPS-location or emergency service integration exists.

### If Explore Memories seems unresponsive

Companion-to-Memory Garden navigation now returns to the top and focuses the destination heading; activity changes also reveal the new question instead of retaining the previous scroll position. A paused garden explicitly lists the active check-in/device/SOS reasons and offers **Open caregiver review (demo)**. Review the simulated observations there, complete incident verification if required, then choose **Return to Memory Garden**. Progress is preserved and safety checks are never automatically dismissed. After a Pages update, refresh the site to load the latest build.

### Ending a resolved SOS

The wearable and Emergency Assistance screen now include **Help received — resolve SOS** while an SOS is active. After a caregiver has checked on the wearer and help has arrived, choose the button and **Caregiver confirms — resolve SOS**. This uses the existing incident-resolution/verification checks, returns to the companion when those checks pass, and preserves the emergency history. **Keep SOS active** cancels the confirmation. Disconnected, removed/uncertain wear, or outstanding scenario readings remain recorded for navigation review, but do not disable caregiver confirmation or local Memory Garden continuation. The button does not fabricate healthy device readings. A newer SOS invalidates an older open confirmation.

### Continuing after caregiver confirmation

SOS resolution and device health are now independent. **Caregiver confirms — resolve SOS** ends the incident after explicit human review even if the sample device is offline, wear status is unknown, or GPS confidence is low. The app keeps those observations unchanged and labels device review as pending. Choose **Explore Memories**, then **Resume activity** (or **Let's begin**) to continue local activities. This caregiver-review allowance is tied to that exact resolved incident; a new SOS, safety request or changed device/scenario observation revokes it. Navigation and simulated movement keep their device/GPS checks. Acknowledgment alone still does not end SOS or enable continuation.

### Side-by-side interfaces

Open `#/together` (or Companion Mode) to use the wearer’s device beside a caregiver phone. Both views share the existing demo state. Send a check-in from the phone, answer on the wearable, then use the phone’s Today/Updates controls for caregiver response and history. On small screens the interfaces stack; longer phone content scrolls inside its screen. The caregiver sidebar also includes **Side-by-side view**. Existing SOS resolution and Memory Garden safety gates remain in effect.

### Caregiver phone tools and viewport demo

`#/together` now fits the wearable and caregiver phone into one desktop viewport. Use the phone's **Caregiver phone section** selector for Contacts, Safety policy, Familiar landmarks, Memory Library, Activity history, or Settings. Phone panels scroll internally; smaller screens and zoomed layouts reflow vertically.

Contacts use fictional sample numbers, format validation, permissions, escalation order and a final-required-caregiver guard. Policy settings operate on the existing check-in machine and only record simulated notifications. Optional Memory Journeys connect approved library content without grading. Memory and navigation approvals remain independent. Full details, changed modules, test results, demonstration steps and limitations: [CAREGIVER_UPGRADE.md](CAREGIVER_UPGRADE.md).

## Connected caregiver phone (PWA)

Use **Connect phone** in the presentation to create a QR-paired caregiver
experience on another device. A Node session service synchronizes simulated
calls, phone responses and slide summaries across independent browsers.
The phone supports optional home-screen installation. Full local setup,
cloud hosting, privacy boundaries and acceptance steps are in
[CONNECTED_PHONE.md](CONNECTED_PHONE.md). The existing local-only routes and
GitHub Pages deployment remain available; Pages needs a separately hosted relay
for cross-device sessions.
