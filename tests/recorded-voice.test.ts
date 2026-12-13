import { expect, it } from "vitest";
import { existsSync, statSync } from "node:fs";
import { initialLandmarks } from "../src/store";
import { recognitionLine, directionLine, storyPlaces } from "../src/presentation/voiceModel";
import { stageLines } from "../src/presentation/voiceScript";
import {
  recordedClips,
  clipForLine,
  RECORDED_VOICE,
  useWatchVoice,
  watchClipName,
} from "../src/presentation/recordedSpeech";
import { mouthShapeAt, mouthPose, posePath } from "../src/presentation/lipSync";
it("every stage line has a real bundled Jenny recording with ordered audio-derived lip cues", () => {
  expect(RECORDED_VOICE).toBe("en-US-JennyNeural");
  for (const line of Object.values(stageLines)) {
    const clip = clipForLine(line)!;
    expect(clip, line).toBeTruthy();
    const file = new URL(`../public/story/voice/${clip.file}`, import.meta.url);
    expect(existsSync(file)).toBe(true);
    expect(statSync(file).size).toBeGreaterThan(1000);
    // “Are you okay?” is under a second long.
    expect(clip.duration).toBeGreaterThan(0.5);
    expect(clip.mouthCues.length).toBeGreaterThan(2);
    let end = 0;
    for (const cue of clip.mouthCues) {
      expect(cue.start).toBeGreaterThanOrEqual(end - 0.001);
      expect(cue.end).toBeGreaterThan(cue.start);
      expect(cue.value).toMatch(/^[A-HX]$/);
      end = cue.end;
    }
    expect(end).toBeLessThanOrEqual(clip.duration + 0.1);
  }
});
it("mouth cues use the playback clock and return to rest in silence or outside a clip", () => {
  const clip = recordedClips[0];
  const cue = clip.mouthCues.find((c) => c.value !== "X")!;
  expect(mouthShapeAt(clip.mouthCues, (cue.start + cue.end) / 2)).toBe(
    cue.value,
  );
  expect(mouthShapeAt(clip.mouthCues, -1)).toBe("X");
  expect(mouthShapeAt(clip.mouthCues, clip.duration + 1)).toBe("X");
});
it("all phonetic poses share an interpolation topology and worried rest differs from a smile", () => {
  for (const shape of ["A", "B", "C", "D", "E", "F", "G", "H", "X"] as const) {
    const p = mouthPose(shape);
    expect(p).toHaveLength(12);
    expect(p.every(Number.isFinite)).toBe(true);
    expect(posePath(p)).toMatch(/^M.*C.*C.*Z$/);
  }
  expect(mouthPose("X", true)).not.toEqual(mouthPose("X", false));
});

it("all default route dialogue is recorded and speaks without demo disclaimers", () => {
  const lines = [
    ...Object.values(stageLines),
    ...initialLandmarks.flatMap((l) => [recognitionLine(l), directionLine(l)]),
    ...storyPlaces.map((place) => directionLine(place)),
  ];
  for (const line of lines) {
    expect(line).not.toMatch(
      /in (?:this|our) (?:demonstration|sample)|simulat|staged/i,
    );
    expect(clipForLine(line), line).toBeTruthy();
  }
});

it("names a watch clip for every recorded line, starting silent", () => {
  expect(useWatchVoice.getState()).toMatchObject({ clip: 0, watchSpeaks: false });
  expect(watchClipName(0)).toBe("pres-00");
  expect(watchClipName(recordedClips.length - 1)).toBe(`pres-${recordedClips.length - 1}`);
  expect(recordedClips.length).toBeLessThan(255); // fits the one-byte clip field
});
