/**
 * Momo's presentation lines for the physical watch's speaker.
 *
 *   node scripts/generate-watch-voice.mjs [outDir]   (needs ffmpeg)
 *
 * Converts every recording in src/presentation/voice-catalog.json to
 * <outDir>/wayhome/voice/pres-NN.wav (NN = catalog index): 16 kHz, 16-bit mono
 * PCM with a plain 44-byte header, what firmware watch_audio.cpp plays.
 * Copy <outDir>/wayhome to the SD card root. Re-run whenever the catalog changes.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.resolve(process.argv[2] ?? path.join(root, "watch-voice"));
const catalog = JSON.parse(
  readFileSync(path.join(root, "src/presentation/voice-catalog.json"), "utf8"),
);
const dir = path.join(out, "wayhome/voice");
mkdirSync(dir, { recursive: true });
catalog.clips.forEach((clip, i) => {
  const name = `pres-${String(i).padStart(2, "0")}.wav`;
  execFileSync("ffmpeg", [
    "-nostdin", "-loglevel", "error", "-y",
    "-i", path.join(root, "public/story/voice", clip.file),
    "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le",
    "-fflags", "+bitexact", "-map_metadata", "-1",
    path.join(dir, name),
  ]);
  console.log(`${name}  ${clip.text.slice(0, 60)}`);
});
console.log(`\nCopy ${path.join(out, "wayhome")} to the SD card root.`);
