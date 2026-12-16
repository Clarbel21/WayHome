# WayHome presentation watch — installation and rehearsal

For Clarine: this kit synchronizes the current website story with the native
Sprout watch display. It contains the compiled application, complete sketch
source, LVGL configuration, and matching SD-card images. Pack **460030284**.
Momo's voice comes from the watch speaker when the SD card has `wayhome/voice/pres-*.wav` (see below); otherwise from the laptop. No live sensing, calls or emergency dispatch are
provided by this presentation connection.

## Install

1. Keep a copy of the watch's working firmware and SD card. Confirm the board is
   **Waveshare ESP32-S3-Touch-AMOLED-2.06**, with the project's existing **16 MB
   flash / 3 MB app / 9.9 MB FAT** layout and **OPI PSRAM**. The binary is built
   for that layout; a different installed layout needs a source build using the
   correct board configuration.
2. Extract `sd-card.zip` to the SD-card root. The result must be
   `/wayhome/presentation/manifest.json` and 28 `.raw` files. Preserve existing
   voice/call files. Insert the card before restarting the watch.
3. Extract `firmware.zip`. For the matching existing layout, use esptool to write
   **only `firmware.bin` at `0x10000`**. Example with esptool 5:

   ```sh
   esptool --chip esp32s3 --port YOUR_SERIAL_PORT write-flash 0x10000 firmware.bin
   ```

   Do not erase all flash or write this application at address zero. This kit
   deliberately omits a merged full-flash image to preserve the existing FAT
   partition. If the layout is uncertain, use the source route below.
4. Source route: open `source/wayhome-watch/wayhome-watch.ino` in Arduino IDE.
   Use esp32 core **3.3.11**, NimBLE-Arduino **2.5.2**, and the Waveshare Arduino
   libraries. Replace the libraries' `lv_conf.h` with the supplied
   `source/lvgl-config/lv_conf.h`. Select ESP32S3 Dev Module, Flash16MB,
   16M Flash (3MB APP/9.9MB FATFS), OPI PSRAM, USB CDC On Boot enabled.
   Compile and upload. Board/library details are in the included sketch README.

The compiled application has been built successfully, and protocol/browser tests
pass with simulated Bluetooth. It has **not been flashed or tested on a physical
watch here**. Check the hardware before relying on it for the presentation.

## Connect and rehearse

1. Open `https://clarbel21.github.io/WayHome/` in desktop Chrome or Edge on the
   laptop, with Bluetooth on. For local rehearsal, use
   `http://localhost:5175/#/story`. Keep the site tab
   visible and close any other app connected to Sprout Watch.
2. Press **P**. Review and independently approve each garden, bakery and home
   landmark/instruction before the show. Confirm laptop sound works.
3. Open **Presentation watch**, click **Connect presentation watch**, and choose
   **Sprout Watch**. Wait for **Synchronized**, then close P.
4. **Tap the watch face** or **short-press the side key** to advance one cue.
   Website Space/Right/Next also advances both. Website Left reviews a slide
   without rewinding incident actions. The physical display mirrors the center
   watch artwork/photo, rather than the desktop's side text or photo panel.
5. **Hold the watch face for three seconds** to request SOS. Long-holding the
   side power key retains its hardware behavior. The watch speaks Momo's lines
   from its own speaker and the laptop stays quiet (the laptop still plays the
   three zone beeps). If the watch disconnects, the laptop speaks again.
6. Rehearse the full story: companionship → zone warning → check-in → SOS →
   first photo automatically after three seconds → recognize/arrive pairs → home.
   The emergency remains active until an independent caregiver resolution.
7. Open P and explicitly resolve the incident after rehearsal. Click **Reset
   Presentation**. Both displays must return to the opening. Reset is disabled
   during an active incident; neither recognition nor arrival establishes safety.

## Hardware acceptance checks

- Compare the face, mouth poses, garden/bakery/home photos on both displays.
- During a spoken line, watch for missing mouth poses, skipped blinks, and
  horizontal tearing. Compare an idle face, a spoken line, and a full photo change.
- Advance once from each physical input and once from Space; each advances once.
- Unplug/reconnect Bluetooth: further advances pause until the watch reconnects.
- Remove or mismatch the SD files: pairing must report missing media instead of
  showing a substitute photograph. Restore the card and restart.
- Test the three-second FACE hold, caregiver resolution and shared reset. Pair
  once while an SOS is already active on the watch; it must remain urgent and
  Reset Presentation must remain disabled.
- Verify Momo's lines come from the watch speaker, in time with the mouth, and the
  laptop is silent. A missing `pres-NN.wav` leaves that line silent (Serial: `[AUDIO] ... missing`).

If pairing fails, check firmware/media pack equality, the SD folder path,
Bluetooth permission, browser support and power. A native reconnect notice means
watch acknowledgments stopped; reconnect through P. **Use website only** releases
the presentation channel and permits laptop-only rehearsal.

## Implementation notes

The website sends 20-byte versioned cues through BLE characteristic
`5a9c1f2e-4a0a-4c31-9a48-d1b7f30e6c21`. Native LVGL draws shared RGB565 face
patches or the exact exported photo, then acknowledges its applied cue. The
website watch canvas renders that acknowledged pose. Session/revision and button
sequence checks discard stale or duplicate advances. A heartbeat lease pauses
physical advances after a lost connection. The existing SOS characteristic stays
available, including while disconnected; urgent requests survive reconnect.

The presentation display checks for redraws every 16 ms. Mouth and eye
changes invalidate their own rectangles. Scene changes redraw the base image,
and heartbeat packets leave an unchanged picture alone. The browser samples
blinks on animation frames and keeps mouth cues tied to the recorded line.

The new channel does not fabricate GPS, wear or pulse observations. Legacy
screens/BLE stay available outside presentation mode. Re-export media with
`npm run watch:media` only when changing artwork, then rebuild firmware and run
`npm run watch:package -- /path/to/wayhome-watch.ino.bin` so all pack IDs match.

## Momo's voice on the watch

`npm run watch:voice` converts the presentation recordings to
`watch-voice/wayhome/voice/pres-00.wav` … `pres-48.wav` (16 kHz mono). Copy the
`wayhome` folder to the SD card root, next to `wayhome/presentation/`. Each cue
frame carries the line number (byte 10) and a playback counter (byte 11); the
watch starts a line only when they change, so mouth updates never restart it.
Firmware that can speak sets bit 32 in its capability pose; older firmware keeps
the laptop voice. Re-run the script whenever the recordings change.

## Staged call card

Firmware that reports capability bit 16 shows the stage script's call at the
top of the screen: "Sam · Calling..." (the watch rings), then a call timer,
then "Sam is calling the police · Your location was sent" over the blue gate
photo. The website sends it in the top two bits of the slide byte (0 none,
1 ringing, 2 connected, 3 police) only to firmware that reports the bit, so
older firmware keeps working. Nothing is dialled.

## Peek at the everyday screens

While the presentation is connected, swipe left or right on Momo to slide to
the main screen (a heartbeat half-circle and one "Call family" button), like
turning phone pages. A swipe is never a tap, so it never moves the slides on.
Swipe either way on the main screen, or let the next presentation cue arrive (Next, a call, the police
step, an SOS), to return to Momo. There is no SOS bar: hold anywhere for 3 s
instead. The bracelet has no pulse sensor, so the heartbeat (66-78 bpm) is
simulated for the demo. Those screens don't change the story. The
everyday screens use the same dark forest palette as Momo.

## Route arrow and minimal screens

On the garden, bakery and blue gate photos a big arrow pops up in the middle
once a second and glides toward the turn (garden: straight, bakery and blue
gate: left), the same as the website's bracelet (`arrow_pop.cpp`).

The everyday screens are minimal, with no buttons:

- **Guide Home**: the landmark photo and the popping arrow only. Tap anywhere
  or press the side button = "I see it". Swipe right = "I know my way" (back
  home). Hold anywhere for 3 s = SOS.
- **Talk**: Momo fills the screen (from the SD presentation pack), with her
  words on a dark band. Tap or press the side button = yes. Swipe right = bye.

## Motion sensor acts

The QMI8658 accelerometer is read about 25 times a second (`motion.cpp`).

- **Heartbeat**: the simulated reading rests around 70 bpm, rises while she
  moves (up to about 118) and eases back down over about 30 s.
- **Calling Momo**: while a call rings, Momo alternates the storyboard's
  Lift and Call pictures; on the call she listens and chats now and then.
  The everyday Call screen uses the same pictures.
- **Dizzy Momo**: shake the bracelet hard and Momo sways, wobbles and
  settles (3 s, with a short buzz).

The storyboard pictures are SD files `/wayhome/momo/act-1.raw` to
`act-6.raw` (copy `public/story/watch-kit/wayhome/momo/` to the card; made by
`firmware/tools/make_momo_acts.py`). Without them, simple drawn stand-ins
appear (`momo_fx.cpp`).
