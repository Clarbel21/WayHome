# WayHome team plan v8

**Updated:** 29 Nov 2026 · **Decides:** Clarine (`clarbel21`) · **Reviews logic:** Ilyas (`itsme-lahlou`)
**Web:** https://clarbel21.github.io/WayHome/#/together · Supersedes v7.

## Goal and core principle

- **Watch = for the elderly wearer.** As simple as possible: big pictures, few words, big buttons.
- **Phone = for the caregiver.** Complete and easy to use.
- **The caregiver is notified of everything the wearer does on the watch.**
- **It's a demo.** No real calls, GPS, medical detection or police dispatch — say "Demo" where it matters.

The watch has **4 main buttons — 🏠 Home · 📞 Call · 💬 Talk · 🎮 Game — and SOS (hold 3 s)** on every screen.

## Who owns what

| Member | Owns |
|---|---|
| **Clarine** | Watch features (4 buttons, Guide Home), ESP32 firmware, hardware testing, approving PRs |
| **Ilyas** | Disorientation detection — research, logic, phone UI, ESP32 trigger (section below) |
| **Bells & Juvia** | Presentation, plus two scripts handed to Clarine: the **calling script** and the **Momo dialogue** |

## Where we are (29 Nov)

| Button | Web watch + phone | ESP32 |
|---|---|---|
| 🏠 Home | ✅ landmark photo + arrow, voice guidance, Not yet → "Your family is helping" + nearest police station on the phone, I know my way | ✅ same screens + voice clips |
| 📞 Call | ✅ pick Jamie / Sam / Mei → ringing → Answer / Decline → "No answer — Try Mei"; family can record messages (C3) | ✅ same + ring + placeholder messages |
| 💬 Talk | ✅ hands-free: "Shall I guide you home?" (outside the zone) / "Want to chat?"; take me home, call Jamie, time/day/where am I, memories; caregiver messages | ✅ same question + 2 buttons (no speech recognition yet) |
| 🎮 Game | ✅ Places / Faces / Happy places, memory line after each answer; caregiver edits them | ✅ same 3 games |
| SOS | ✅ hold 3 s → phone "Call police?" → caregiver taps Call police → watch "Police are coming" · ⏳ automatic call if nobody answers (S3) | ✅ same + voice |
| Demo moments | ✅ all buttons, presenter mode ("Play the story") | ✅ safe-zone ladder, lost/off route, no signal, taken off, police |

Tests: `npm test` 170, full Playwright 192. Firmware compiles at 86 % flash (pictures built in;
voice clips on the SD card).

## Clarine — what's left

- [ ] **C4 — Hard-code the calling script.** When Bells & Juvia hand over
  `docs/scripts/calling.md` (one short message per person, what they say when the call is
  answered): make the clips (`firmware/voice/lines.tsv` → `calls/jamie.wav` …), use the same
  text on the web watch (`public/audio/call-<id>.mp3` or browser speech).
- [ ] **T5 — Hard-code the Momo chit-chat.** When Bells & Juvia hand over
  `docs/scripts/momo-dialogue.md` (a short back-and-forth: Momo line → expected wearer reply
  → Momo answer): web Talk follows it in "chat"; the ESP32 plays the Momo lines as clips and
  moves on with one big tap (no speech recognition on the chip yet).
- [x] **S3 — SOS safety rule (accidental presses).** *(Codex #72)* People with dementia can press SOS by
  accident, so **one SOS only alerts the caregiver** — the police are called (demo) only when:
  - the caregiver taps **Call police**, or
  - **nobody on the caregiver side responds for 5 min** after the first SOS **and** the wearer
    has held SOS **3 times** in that time.
  The caregiver can tap **False alarm** to end it. The phone shows the countdown
  ("Police in 3:12 unless you respond · Demo"); the watch keeps "Help is coming." until the
  police step. Both numbers live in one place in the store so they're easy to change, and the
  "+8 min" demo button jumps the clock. Web first, then the ESP32 (already shows code 20).
- [x] **ESP32 — caregiver message.** "Jamie: I'm on my way." on the watch + Momo reads it + OK (web has it, T4).
- [x] **ESP32 — Welcome home.** Show it when a walk ends (move "arrived" into the store so Bluetooth sees it).
- [x] **Core principle check.** *(WorkBuddy #74, docs/caregiver-updates-audit.md)* Every watch action (each button, answer, game round, Talk line,
  SOS) adds a line to the phone's Updates. List the gaps, then fix them.
- [ ] **Demo sections all work** on the web and the physical watch (run "Play the story" on both).
- [ ] **Support Ilyas:** test his ESP32 trigger on the board, fix ESP-specific issues (memory,
  display, drivers, speed), send logic bugs back to him — don't change his logic.
- [ ] **Hardware smoke test** after every firmware change (below).
- Later, if time: **V2** — the watch hears a few phrases (ESP-SR: yes, no, take me home, call
  Jamie). Needs a new partition layout, so pictures may move to the SD card first.

## Ilyas — Disorientation detection (full authority over detection)

Build the feature that detects when the wearer may be disoriented and responds.
**The watch only reports; the website decides.**

### What to do
1. **Pick the signals.** Research which signals show disorientation (pacing, stopping often,
   unusual motion, heart rate) and pick a sensor. Simulate it in code. Board:
   https://www.waveshare.net/wiki/ESP32-S3-Touch-AMOLED-2.06 — it has a **motion sensor
   (QMI8658)**, a clock and a battery monitor, and **no heart-rate sensor** (heart rate can only
   be simulated).
2. **Design the phone UI** for the alert and show it to the team first. It goes in
   `src/disorientation/Panel.tsx` (already shown at the top of the phone's Today view). A watch
   UI is optional: describe it and Clarine builds it (the ESP32 screens are in her files).
3. **Build the logic on the website** in `src/disorientation/index.ts` → `handleDisorientation(source)`:

   | Situation | What happens |
   |---|---|
   | Already guiding home (mode `GUIDED_RETURN`, or `REORIENTATION` with a missed landmark) | Caregiver alerted only — don't restart |
   | Inside the safe zone | `useStore.getState().event("CHECK")` (existing "How are you feeling?") + caregiver alerted |
   | Outside the safe zone | `useZone.getState().acceptGuide()`, then `useStore.getState().chooseAssistance("home")` + caregiver alerted |

   Alert with `useStore.getState().notifyCaregiver(title, urgent)`. The caregiver is told about
   every wearer answer too, including "I'm okay" — subscribe to the store inside your module
   (`useStore.subscribe`); don't edit `src/store.ts`.
4. **Build the trigger on the ESP32** in `firmware/wayhome-watch/disorientation.cpp`: fill in
   `begin()` and `tick()` (simulated sensor). On a button press or shake call `trigger(0)` /
   `trigger(1)` — it already sends `0x0D`. Only call `ui::` from `tick()`, never from a Bluetooth
   callback or another FreeRTOS task.
5. **Update the no-response ladder** in `src/zone/store.ts` (change the existing one):
   steps 1–3 = "Go home?" 30 s apart (real seconds); step 4 = "Family alerted", re-alert all
   family every 1 min until someone taps **"I'm handling it"** (put that button in your Panel).
   Keep 4 steps — `activeLadderStep()` must still return 1–4 (the ESP32 uses codes 9–12) and the
   "+8 min" demo button must still jump ahead. Update `tests/e2e/escalation-parity.spec.ts`.
6. **Test on the web first** (unit tests in new files under `tests/`), then hand the ESP32
   code to Clarine to test on the board.

### Already on main (don't re-add)
- `notifyCaregiver(title, urgent)` in the store.
- `handleDisorientation(source)` stub in `src/disorientation/index.ts`, rules written as comments.
- `0x0D` forwarded by `src/services/ble.ts` + `src/services/device.ts` (byte1: 0 = button, 1 = shake).
- `disorientation.cpp/.h`: `begin()`/`tick()` already called from `setup()`/`loop()`;
  `trigger(source)` already sends `0x0D` and opens the check-in when Bluetooth is off.
- `<DisorientationPanel />` slot (`src/disorientation/Panel.tsx`).
- `ui::startGuideHome()`, `ui::showCheckIn()`, `ui::isGuidingHome()` in `watch_ui.h` (offline fallback only).
- Reserved command codes: `0x0D`–`0x0F`.

If anything else is missing, ask Clarine — don't add it yourself.

### Don't
- ❌ Edit other existing files. Only exceptions: the ladder in `src/zone/store.ts` and
  `tests/e2e/escalation-parity.spec.ts`.
- ❌ Change the 4 main buttons or SOS (SOS rule S3 is Clarine's).
- ❌ Let the watch decide. It only sends `0x0D`.
- ❌ Claim real medical detection, calls or police dispatch.

| Part | Who decides |
|---|---|
| Signals/sensor, how detection works, when it triggers | ✏️ Ilyas |
| Alert wording, phone UI, optional watch UI design | ✏️ Ilyas |
| What happens after detection (table above) | 🔒 Team |
| How the code connects (0x0D, files, the Don't list) | 🔒 Fixed |

- [ ] **D1 — Detect → decide → hand off** (steps 1–4 above).
- [ ] **D2 — No-response ladder** (step 5).
- [ ] **D3 — Tested on the physical watch** with Clarine.

### Prompt for Ilyas's AI agent
```
Build disorientation detection for WayHome (repo Clarbel21/WayHome).
Read TEAM_PLAN.md first (section "Ilyas — Disorientation detection") and follow "How we work".

DETECTION (Ilyas decides, fill in)
- Signals / sensor: [e.g. motion sensor (QMI8658) pacing + simulated heart rate]
- Detection rule: [e.g. pacing back and forth for Y min, or stopping often]
- Simulated how: [e.g. fake values, shake = pacing]
- Demo triggers: 0 = button, 1 = shake
- Caregiver alert text: [e.g. "Possible disorientation (shake) · Demo"]
- Phone UI: [describe or attach design]
- Watch UI (optional): [describe for Clarine, or "none"]

Then do exactly what TEAM_PLAN.md lists under "What to do", using what is "Already on main",
and nothing from "Don't". Branch from latest main, keep the green bar, open a PR.
```

## Scripts from Bells & Juvia (format Clarine needs)

Put them in `docs/scripts/` as plain text, short lines (≤ 12 words each), English only:
- `calling.md` — for Jamie, Sam and Mei: what they say when the call is answered (≤ 15 s each).
- `momo-dialogue.md` — the chit-chat: Momo line → what the wearer might say (yes / no / a
  word) → Momo's answer. 5–8 turns. Guide-home voice is already done.

## Watch wording rules (every watch screen)

1. **One idea per screen.** One photo or icon, one line, up to 3 buttons, plus SOS.
2. **≤ 5 words per line, ≤ 3 words per button**, calm and first-person ("I know my way").
3. **Pictures before words.** During guidance the landmark photo is the largest thing.
4. **Arrow _and_ photo** of the next place — never left/right alone.
5. **No explanations on the watch.** Reasons and disclaimers go on the phone; the watch keeps
   one short "Demo".
6. **Minimum sizes:** text 15 px, buttons 44 px. Nothing scrolls; every screen can go back.
7. **SOS on every screen** (web and ESP32), always at the bottom.
8. **No typing, ever.** Wearers talk or tap big buttons.
9. **English only for now.**
10. **4 buttons only on the watch home** + SOS. The caregiver picks Normal / Focus / Dialogue on the phone.
11. **Same words on both watches** (`src/i18n.ts` → `firmware/wayhome-watch/watch_ui.cpp`).

## ESP32 reference

- **Bluetooth:** watch → web commands `0x02`–`0x0C` (Clarine), `0x0D`–`0x0F` (Ilyas).
  Web → watch screen codes: 0 home, 1 check-in, 2 help, 3 route, 4 SOS, 5 thanks, 6 other,
  7 Not yet, 8 taken off, 9–12 safe-zone step 1–4, 13 calm, 14 Welcome home, 17–19 call ringing / answered /
  no answer, 20 police coming, 21 no signal. Full table: `firmware/wayhome-watch/README.md`.
- **Voice:** clips on the SD card in `wayhome/voice/` and `wayhome/calls/` — see `firmware/voice/README.md`.
- **Flash 86 %.** New pictures or sounds go on the SD card, not into the firmware.

### Hardware smoke test (after any firmware change)
Pair from **Connect Sprout watch** → 4 home tiles → Home: I see it, Not yet → I see it now,
two walks in a row → Call → Sam (ring) → Talk (question + Momo's voice) → Game (3 decks) →
each demo moment matches the web watch → SOS tap (nothing) → SOS hold 3 s (sends once).

## Files by area

| Area | Files | Owner |
|---|---|---|
| Watch look | `src/components/Wearable.tsx`, `src/watch-ui.css` | Clarine |
| Phone | `src/components/CaregiverPhone.tsx`, `src/caregiver-phone-ui.css` | Clarine |
| Logic | `src/store.ts`, `src/zone/*`, `src/services/*` | Clarine (Ilyas: ladder only) |
| Disorientation | `src/disorientation/*`, `firmware/wayhome-watch/disorientation.*` | Ilyas |
| Physical watch | `firmware/wayhome-watch/*`, `firmware/voice/*` | Clarine |
| Scripts | `docs/scripts/*` | Bells & Juvia |
| Tests | `tests/*` | whoever changes the code |

## How we work

1. Branch from the latest `main` (`<owner>-<short-name>`). No direct pushes to `main`.
2. One task per PR, with before/after screenshots of the watch **and** the phone.
3. **Green bar:** `npm test`, `npm run build`, full Playwright. A PR may not lower it.
4. Firmware PRs also compile:
   `arduino-cli compile --fqbn esp32:esp32:esp32s3:FlashSize=16M,PartitionScheme=app3M_fat9M_16MB,PSRAM=opi,CDCOnBoot=cdc firmware/wayhome-watch`
5. Merge: PR → Ilyas reviews logic PRs → Clarine approves → squash-merge → Pages deploys.

## Done (history)

Built 21–29 Nov by Clarine with Claude, Codex, ZCode and WorkBuddy: physical watch working
(touch, Bluetooth, lag fix, rounded-corner layout); H1–H3 Guide Home; C1–C3 Call; T1–T4 Talk +
memories; G1–G4 Game; S1–S2 SOS → police; V1 Momo's voice from the SD card; demo moments
(steps 1–8, safe-zone ladder, calm, no signal) on web and ESP32; phone design audit; first-time
setup; presenter mode. Paused: Step 6 "Weak GPS" demo moment.
