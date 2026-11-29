# Caregiver Updates audit — watch actions

**Baseline:** `main` at `8b1ced8` (29 Nov 2026) · **Audit date:** 29 Nov 2026
**Principle:** “The caregiver is notified of everything the wearer does on the watch.” (`TEAM_PLAN.md`)

“Updates” below means the caregiver phone’s **Updates feed** (`s.alerts`), not the
temporary pop-up cards and not the separate Talk log. A line is only counted when
it is persisted in that feed and visible after opening the phone’s Updates tab.

## Audit table

| Watch action | Where it happens | Updates before this pass? | What the caregiver saw | Gap / fix in this pass |
|---|---|---|---|---|
| **🏠 Home** tile | Watch home | **Yes** | `Guided return started` | Already logged by the store. No change. |
| **📞 Call** tile | Watch home | **No** | Transient pop-up only; tapping a face later created the request | Now `Opened Call` when the tile opens the face picker. |
| **💬 Talk** tile | Watch home | **No** | Transient pop-up only | Now `Started a Talk chat`. |
| **🎮 Game** tile | Watch home | **No** | Transient pop-up only, then all quiz steps are silent | Now `Opened Game`; the round result is grouped into one line. |
| SOS (hold 3 s) | Any screen | **Yes, urgent** | `Simulated SOS · help request received` | Already logged and marked urgent. No change. |
| Check-in **I’m okay** | Check-in question | **Yes** | `Wearer confirmed they are okay` | Already logged. No change. |
| Check-in **Help me** | Check-in question | **No** | Only the check-in history row changed | Now `Asked for help after the check-in`. |
| Check-in help → **Guide me home** | Help options | **Yes** | `Guided return started` | Already logged. No change. |
| Check-in help → **Call family** | Help options | **Yes** | `Wearer requested caregiver assistance` | Already logged. No change. |
| Check-in help → **I’m not sure** | Help options | **Yes** | `Wearer asked for calm support` | Already logged. No change. |
| Check-in help → **Go back** | Help options | **No** | Local screen change only | Deliberate navigation, not a care action; not logged to avoid spam. |
| Guidance **I see it** (each stop) | Guided return | **Yes** | `Landmark reached: … — wearer confirmed recognition` | Already logged. No change. |
| Guidance **Not yet** | Guided return | **Yes** | `Landmark not recognized — guidance stopped` | Already logged. No change. |
| Guidance mini **Call** | Guided return | **Yes** | `Wearer requested caregiver assistance` | Already logged. No change. |
| **I know my way** (cancel guidance) | Guided return / footer | **Yes** | `Guidance cancelled by wearer` | Already logged. No change. |
| No-landmarks **Contact caregiver** | Guided return | **Yes** | `Wearer requested caregiver assistance` | Already logged. No change. |
| **See it now** | Reorientation | **Yes** | `Wearer spotted the landmark after all …` + landmark line | Covered by existing store alerts. No new logger line. |
| **End guidance** / **I know my way** | Reorientation | **Yes** | `Wearer returned to the watch home` or `Family request cancelled by wearer` | Already logged. No change. |
| Reorientation **Call family** | Reorientation | **Yes** | `Wearer requested caregiver assistance` | Already logged. No change. |
| Zone **Yes, go home** | Safe-zone ladder | **Yes** | `Guided return started` | Already logged. No change. |
| Zone **Call family** | Safe-zone ladder | **Yes** | `Wearer requested caregiver assistance` | Already logged. No change. |
| Zone **I’m okay here** | Safe-zone ladder | **No** | Local zone state only | Now `Declined the safe-zone prompt`. |
| Call face pick (Sam / Mei / Jamie) | Call picker | **Yes** | `Wearer requested caregiver assistance` | Already logged. No change. |
| Call picker **Back** | Call picker | **No** | Local screen change only | Navigation only; not logged. |
| Ringing **Back** | Incoming call | **Yes** | `Family request cancelled by wearer` | Already logged. No change. |
| **Try <name>** after no answer | No-answer screen | **No** | A new ringing request, but no Updates line | Now `Tried calling <name>`. |
| **I’m ready** after an answered call | Family replied | **Yes** | `Wearer confirmed they are okay` | Already logged. No change. |
| Talk opening **Yes, guide me home** | Talk question | **Yes (delayed)** | `Guided return started` after Momo speaks | Covered by the store; no duplicate. |
| Talk opening **Yes, let’s chat** / **Just chat** | Talk question | **No** | Talk log line only | Now `Answered Talk: …`. |
| Talk opening **Not now** | Talk question | **No** | Talk log line only | Now `Answered Talk: Not now`. |
| Memory offer **Yes** / **No** | Talk memory | **No** | Talk log line only | Now `Answered Talk memory: Yes/No`. |
| Talk voice line (e.g. “Where am I?”) | Talk screen | **No** | Some replies went to the separate Talk log; generic replies were not stored at all | Every wearer utterance is now stored once and mirrored to one `Talk: “…"` line. |
| Game round answer, **every deck** (Places / Faces / Happy places) | Quiz question | **No** | Quiz buttons were explicitly silent | Grouped into **one** line at the end: `Played Places: 3 of 4 right`. |
| Game **Next / Back / finish** | Quiz shell | **No** | Navigation only | Not logged separately — prevents spam. |
| **OK** on a caregiver message | Momo message | **No** | Local dismissal only | Navigation only; not logged. |
| Mode choice (Normal / Focus / Dialogue) | Watch mode picker | **Yes** | `Alex changed the watch to Focus mode` | Already logged. No change. |
| Wearer taps **SOS** after it was answered/resolved | Any screen | **Yes, urgent** | New urgent SOS line | Already logged and marked urgent. No change. |

### Call picked / declined / answered (included for completeness)

These are caregiver-side steps in the same call lane, not wearer taps, but they
share the Updates feed:

| Call step | Updates before this pass? | What the caregiver saw |
|---|---|---|
| Phone **Answer** | **Yes** | `Caregiver acknowledged family request — simulation` and `Caregiver responded — simulation; no real call made` |
| Phone **Decline** or ring-out | **Yes** | `Missed call to <name> — simulation` |
| Watch **I’m ready** after the reply | **Yes** | `Wearer confirmed they are okay` |

## Outcome

The gaps were navigation-free, action-shaped lines only: opening Call/Talk/Game,
the check-in help answer, declining the safe-zone prompt, retrying a call,
Talk answers and voice lines, and all game results. They are now emitted once
each by `src/activity/`, which subscribes to the app stores and calls the
existing `notifyCaregiver(title)` API. No store, BLE, firmware or disorientation
code was changed.

The phone’s Updates tab now groups lines under **Just now**, **Earlier today**
(and **Earlier** for older persisted lines), keeps urgent lines visibly marked,
and stays calm and scannable. Before/after phone screenshots are in
`docs/caregiver-updates-audit/`.
