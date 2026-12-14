# Script mode (`/#/script`)

The stage play ([v3 script](../../docs/scripts/stage-script-v3.md)), replayed for the audience as **what she saw on her watch
and what Sam saw on his phone**. Nothing to set up and nothing to approve: press
**Next** (or Space, →, PageDown on a clicker). ← / PageUp goes back without replaying
Momo's voice. 9 steps: start, photo of her son, Momo notices, Momo checks in, blue gate,
call to Sam, ambulance (demo), help arrives, Game at home.

Steps and words live in `scriptBeats.ts`. Watch text stays ≤ 5 words (unit-tested).

## Momo's voice

- **No watch paired:** the laptop plays `public/script/voice/<id>.mp3`.
- **Watch paired** (small **Watch** button, top right, Chrome/Edge): the laptop stays
  quiet and the **watch speaks** the same recording from its SD card, and shows the
  matching screen (message, blue gate photo + left arrow, Calling Sam, …).

Copy `public/script/watch-sd/wayhome/` to the SD card root (merge with the existing
`wayhome/` folder) and flash the firmware from this branch. To change a line, edit
`scriptLines` in `scriptBeats.ts` and `firmware/voice/script-lines.tsv`, then run
`firmware/voice/make_script_voice.sh <piper voice.onnx>` (or `edge` for the Jenny voice).

The watch speaker is small: hold a microphone near it in a large room.
