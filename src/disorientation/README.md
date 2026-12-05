# Disorientation presentation module

This implementation follows the disorientation section of Clarine's **WayHome
next plan** and `TEAM_PLAN.md` v8. The accepted presentation uses scripted
movement, route and pulse readings. No sensor hardware is required for this
version. The software applies its scoring rules and uses the existing watch
and caregiver flows.

## Review the presentation

Run the app and open `/#/together?disorientation=demo`. On the caregiver phone,
open **Presentation controls** in **Orientation support**.

1. **Ordinary walk**: activity and route progress do not trigger the example rule.
2. **A pause to rest**: an ordinary stop alone does not trigger it.
3. **Play Scene 2**: the pattern builds over 16 seconds. At about 14 seconds,
   sustained evidence triggers the existing check-in while inside the zone.
4. **Check-in cue**: a direct presenter fallback through the same response logic.

The presenter should start Scene 2 after the second pass of the corner in the
final script. The watch asks **How are you feeling?**. The phone shows the
concern index, contributing observations and what the watch actually did.
An okay or help answer updates the phone and caregiver Updates. The existing
okay event is reused, so one response does not produce duplicate alerts.

Use the existing **Reset Demo** between complete rehearsals. It retains the
app's unresolved-SOS restrictions and content-preservation rules. Stopping a
replay stops only the scripted readings. It does not dismiss a check-in or
resolve an incident.

Without the presentation query parameter, the panel stays hidden until a
disorientation event exists. During SOS the normal urgent card remains first;
the observation can still be read in Updates. The last detection/answer summary
is browser-local and synchronizes between same-origin tabs. Raw readings and
replay timers are not persisted or restarted by refreshing.

## Scoring rules

`scoring.ts` is a deterministic, presentation-only rule set:

| Evidence | Maximum | Example rule |
| --- | ---: | --- |
| Route | 50 | Repeated backtracking and lack of route progress |
| Movement | 35 | Repeated stopping/starting and movement changes |
| Pulse | 15 | Change above an activity-specific example baseline |

A candidate needs a score of at least 60, agreement from usable route and
movement inputs, and eight seconds of continuing evidence. High pulse alone
cannot trigger; a normal pulse cannot block an otherwise qualifying pattern.
Readings expire after 15 seconds, and poor/future/nonfinite values do not
contribute. Missing streams are not rescaled into a larger score.

One continuous pattern reports one event. Another automatic report needs the
pattern to clear, fresh qualifying evidence and the 60-second cooldown. Manual
and Bluetooth cues have a short retransmission debounce instead. SOS is never
suppressed by this module's cooldown.

These values are engineering choices for the prototype, not clinically
validated thresholds or a probability. Every scripted input is labeled
Simulated. `submitSensorFrame` is an owned, typed entry point for future
feature frames; it does not introduce new Bluetooth commands or pretend that
the current button/shake command carries pulse or position data.

## Fixed behavior from Clarine's next plan

| Context | Existing action used |
| --- | --- |
| Inside safe zone | `event("CHECK")` plus caregiver notification |
| Outside safe zone | `acceptGuide()` then `chooseAssistance("home")` plus notification |
| Already guiding, including a missed landmark | Notify only; retain route and guide index |

An existing pending check-in or family handover continues instead of being
restarted. Offline check-ins remain queued. Existing device/GPS gates can block
guidance, and the panel reports that review is needed. Detection does not clear
SOS, fabricate observations or approve a landmark.

`handleDisorientation(0/1)` accepts the existing `0x0D` contract for button/shake
reports, so Clarine can test that path unchanged. The current presentation is
driven from the website; no firmware changes or physical-watch verification
are claimed.

## Remaining next-plan integration

**D2 remains open.** The existing outside-zone ladder is still the team's
previous behavior. Its runtime in `src/zone/ZoneRuntime.tsx` currently calls
SOS at step four. Updating only the permitted `src/zone/store.ts` cannot safely
replace that side effect or change words on both watches.

Coordinate these changes with Clarine before implementing D2:

- Runtime: three Go home prompts, 30 real seconds apart; then family reminders
  every minute until **I'm handling it**. Keep the existing ladder, not a second
  timer system in this module. Confirm whether inside-zone check-ins join it.
- UI: matching steps 1-3 **Go home?**, step 4 **Family alerted** on web watch,
  caregiver phone and ESP32. Keep screen codes 9-12 and the +8 min control.
- Place **I'm handling it** in this owned panel once the shared ladder exposes
  an acknowledgment action. It stops reminders, not SOS or device review.

`ZoneRuntime.tsx`, `ZoneViews.tsx`, watch wording and firmware screens belong to
Clarine under the next plan. This change intentionally stays inside
`src/disorientation/` and new tests, rather than working around those ownership
boundaries. D3 is Clarine's actual physical-watch integration test.

## Verification

`tests/disorientation.test.ts` covers scoring, persistence, duplicate reports,
fixed dispatch behavior, navigation gates, SOS, answers and rehearsal lifecycle.
`tests/e2e/disorientation.spec.ts` covers the stage sequence, ordinary rest,
refresh, separate caregiver tabs and SOS priority. Run the project-wide unit,
build and Playwright checks before sharing the final source.
