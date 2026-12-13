# WayHome continuous presentation

The site opens this presentation by default; `/#/story` remains a direct link.
The older interactive stage is at `/#/together`, the caregiver at `/#/caregiver`
and the product overview at `/#/overview`; P links to each. Product slides, companionship and SOS support now form one
ordered journey. There is no scenario picker or separate slide app.

- Space / Right advances one slide or acting cue. Only the staged caregiver response advances automatically, after three seconds; opening presenter tools or hiding the page suspends it. A newer SOS cancels that transition.
- Left reviews earlier slides without replaying actions or rewinding the watch.
- P opens the presenter panel. Voice diagnostics, actor notes, route approval,
  voice replay, restart and caregiver resolution live there, outside the audience
  view. Space does not hijack inputs, focused controls, or caregiver dialogs.
- Watch/Necklace changes only the pictured design. The same live display and
  actual safety observations remain mounted throughout.

The audience sees short editorial copy, the original live device, a small slide
counter and navigation, and one discreet simulated-sensing/calls prototype label. The watch itself
has no visible words, time, menus or touch targets. The website side button talks/confirms on a short press and requests SOS on a
three-second hold. On paired hardware, tap the face or short-press the side key to
advance; hold the face for three seconds for SOS. Cancelled holds never become taps.

## Recorded voice and lip sync

The dialogue uses fuller conversational phrasing without spoken demonstration/sample disclaimers.
The fixed dialogue uses **Microsoft en-US-JennyNeural** recordings generated via
[edge-tts](https://github.com/rany2/edge-tts), at -5% rate. The fixed MP3 clips are
bundled in `public/story/voice/`. Playback needs neither a Microsoft
account nor a live synthesis request. Scripted presentation mode does not silently
fall back to a different system voice if a recording is absent or blocked.

[Rhubarb Lip Sync](https://github.com/DanielSWolf/rhubarb-lip-sync) 1.14.0 analyzes
the actual recordings. Its nine phonetic/rest poses are stored in
`voice-catalog.json`. The real audio playback clock selects each mouth cue;
matching SVG contours blend over 75 ms. Pauses and endings close the mouth.
Changing slides cancels the previous clip and lip clock before starting another.
Both OS and saved reduced-motion preferences keep a still mouth and stop other
animations. Browser voice recognition remains optional/off by default.

To regenerate the fixed library, install ffmpeg and the official Rhubarb CLI,
set `RHUBARB_BIN`, and run:

```sh
uv run --with edge-tts python scripts/generate-presentation-voice.py
```

Generation uses the online Edge service; playback uses local assets only.
The script reuses existing audio by dialogue hash, so clear audio/build outputs
before changing its fixed voice/rate. Custom edited names/directions may need new
recordings. A missing stage recording is reported in the presenter panel, never
silently replaced with the old robotic voice.

## Demonstration and safety

Every slide preserves the original image-left, centered-device, text-right composition.
Three brief product pages introduce the product, how it works and its design innovation.
The audience sees titles and short subtitles; detailed acting/technical notes live in P. Three scenario headings introduce **Casual Chatting**,
**Leaving the Zone**, and **Help & the Way Home**. The default path has 16 slides, reduced from 22.

Casual Chatting has two warm spoken exchanges, including a fictional steady
heartbeat and location inside a familiar area. These observations never assert
that the wearer is healthy or safe. The boundary scene plays three quiet beeps,
then speaks after 850 ms. That same cue suggests returning; there is no extra reminder slide. The third
scene labels unusual pulse/movement as a script, offers SOS, and waits for Space
to mirror the actress's completed physical hold. No website hold is required.
It does not pretend the stage script is live multisensor detection.

SOS records one real local incident. A short spoken acknowledgment fits within
the three-second interval, then the first landmark photo appears automatically with the staged caregiver response. This
interval represents the performance, not a response-time promise or a real call.
Every landmark then takes two explicit presses: **I see it** reveals the spoken
instruction; **I arrived** advances to the next photo. These cues never update GPS
or device observations. Arrival at the last stop never resolves SOS.

The default generated photo route is garden → bakery → home. New presentation
landmarks have their own IDs and start unapproved. Press **P** before the show to
review each photo/instruction and independently approve each for navigation.
Older illustrated landmarks and their approvals are preserved. An old untouched
four-illustration route preference migrates to this photo route; custom selections
remain intact. The optional church route uses the generated home photo too.
The route IDs lock at the first advance. Withdrawal of approval, changed content,
missing images and device/GPS uncertainty still pause directions. A visible review
action appears when blocked. After reviewing a blocked route, the presenter can
explicitly retry with the same SOS still active. No alternative building is
substituted for a failed photo.

Image provenance and complete prompts: `public/story/landmarks/README.md`.

All pulse/location/call/emergency data are staged. No real calls or dispatch.
The existing core store remains the incident authority; D1 scoring and the firmware
disorientation algorithm are unchanged. Legacy routes retain their existing watch. SOS remains active
through refresh, completion and review of earlier slides. Nonurgent timers follow
the established presenter-ownership contract while acting; SOS runtime continues.
Physical hardware, real microphone quality and user-supplied videos remain outside
this browser milestone.

Use Node 22.12+. Verify with `npm test`, `npm run build -- --base=/WayHome/`, and
`npx playwright test --config playwright.story.config.ts`. This isolated browser
config uses port 5175; `/WayHome/` asset paths remain supported.

## Physical presentation watch

Press P to pair through **Presentation watch**. The panel includes the complete
installation kit for Clarine. See [firmware setup](../../firmware/wayhome-watch/PRESENTATION.md).
The new opt-in BLE cue channel renders the same exported RGB565 face/photo on the
watch and acknowledged website canvas; it does not stream the whole desktop page.
The desktop layout remains image left, device center, copy right.

The watch and website can each advance the same story. **Reset Presentation**
creates a fresh shared session, after independent resolution of an active SOS.
Stale/duplicate presses, missing SD files, version mismatches and disconnected
watch acknowledgments block hardware progression. The timed SOS handoff waits
for the display acknowledgment. A watch with the voice SD files speaks the lines; otherwise the laptop does.

`npm run watch:media` exports native assets from the running local story. Rebuild
firmware whenever its pack changes, then `npm run watch:package -- /path/to/app.bin`.
Physical installation and on-device checks are still required; browser BLE tests
use a simulator. No real emergency services or sensor acquisition are added.
