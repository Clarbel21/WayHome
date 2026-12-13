#!/usr/bin/env bash
# Momo's lines for the stage script (src/script/scriptBeats.ts → scriptLines).
# Makes the SAME recording twice, so the laptop and the watch sound identical:
#   public/script/voice/<id>.mp3            (website, used when no watch is paired)
#   public/script/watch-sd/wayhome/voice/script-<id>.wav   (copy to the SD card root)
# Usage: pip install piper-tts ; firmware/voice/make_script_voice.sh path/to/voice.onnx
#   or:  pip install edge-tts ; firmware/voice/make_script_voice.sh edge   (Jenny voice, needs internet)
set -euo pipefail
voice="$1"
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../.." && pwd)"
web="$root/public/script/voice"; sd="$root/public/script/watch-sd/wayhome/voice"
tmp="$(mktemp -d)"; mkdir -p "$web" "$sd"
while IFS=$'\t' read -r id text; do
  [ -z "$id" ] && continue
  if [ "$voice" = edge ]; then
    edge-tts --voice en-US-JennyNeural --rate=-5% --text "$text" --write-media "$tmp/raw.mp3"
    ffmpeg -nostdin -loglevel error -y -i "$tmp/raw.mp3" "$tmp/raw.wav"
  else
    echo "$text" | python3 -m piper -m "$voice" -f "$tmp/raw.wav" >/dev/null 2>&1
  fi
  # Watch: 16 kHz, 16-bit, mono PCM WAV with a plain 44-byte header (watch_audio.cpp).
  ffmpeg -nostdin -loglevel error -y -i "$tmp/raw.wav" -ar 16000 -ac 1 -c:a pcm_s16le \
    -fflags +bitexact -map_metadata -1 "$sd/script-$id.wav"
  ffmpeg -nostdin -loglevel error -y -i "$tmp/raw.wav" -ac 1 -b:a 64k "$web/$id.mp3"
  echo "$id"
done < "$here/script-lines.tsv"
rm -rf "$tmp"
