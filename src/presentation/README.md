# WayHome continuous presentation

The site opens this presentation by default; `/#/story` remains a direct link.
The older interactive stage is at `/#/together`, the caregiver at `/#/caregiver`
and the product overview at `/#/overview`; P links to each. The current 14-slide
story follows the team's four-scene stage script and includes the connected phone.

- Space / Right advances one slide or acting cue. The staged call connects after
  four seconds when standalone. With a phone paired, its current answer enables
  Next; the deck does not skip ahead automatically. A new SOS interrupts it.
- Left reviews earlier slides without replaying actions or rewinding the watch.
- P opens the presenter panel. Voice diagnostics, actor notes,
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
The audience sees titles and short subtitles; acting notes live in P. After the
three product slides come the walk, Momo noticing a repeated corner, the offer
of help, garden, bakery, blue gate, call to Sam, police call, help arriving, home
and the closing. The script uses staged observations and never changes actual
device readings. The fixed fictional garden/bakery/blue-gate route needs no
setup or approval prompts. Separate caregiver navigation approvals remain in
live/interactive mode; rehearsing the script never changes those approvals.

The scripted call and emergency scenes do not create or resolve an SOS. A real
SOS action in the prototype interrupts the story and still requires explicit
caregiver resolution. Phone answers, location messages and arriving home cannot
establish safety. See [connected phone operation](../../CONNECTED_PHONE.md).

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
