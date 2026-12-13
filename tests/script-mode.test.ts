import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { beats, scriptLines, BLUE_GATE_STOP } from "../src/script/scriptBeats";
import { beatWrites, sayPayload, CMD_SAY } from "../src/script/scriptWatch";

const words = (t: string) => t.trim().split(/\s+/).length;

describe("script mode beats", () => {
  it("follows the stage script in order", () => {
    expect(beats.map((b) => b.id)).toEqual([
      "start", "photo", "notice", "offer", "route", "call", "ambulance", "arrive", "home",
    ]);
  });

  it("keeps watch text to five words or fewer", () => {
    for (const b of beats) {
      const w = b.watch;
      const text = "line" in w ? w.line : "label" in w ? w.label : "";
      expect(words(text || "x"), b.id).toBeLessThanOrEqual(5);
    }
  });

  it("has a web clip and a watch clip for every spoken line", () => {
    for (const b of beats.filter((b) => b.voice)) {
      expect(scriptLines[b.voice!], b.id).toBeTruthy();
      expect(existsSync(`public/script/voice/${b.voice}.mp3`), b.voice).toBe(true);
      const wav = readFileSync(`public/script/watch-sd/wayhome/voice/script-${b.voice}.wav`);
      // 16 kHz mono 16-bit PCM with the plain 44-byte header watch_audio.cpp skips.
      expect(wav.toString("ascii", 36, 40)).toBe("data");
      expect(wav.readUInt32LE(24)).toBe(16000);
      expect(wav.readUInt16LE(22)).toBe(1);
      expect(wav.readUInt16LE(34)).toBe(16);
    }
  });

  it("matches the firmware voice list", () => {
    const tsv = readFileSync("firmware/voice/script-lines.tsv", "utf8")
      .trim()
      .split("\n")
      .map((l) => l.split("\t"));
    expect(Object.fromEntries(tsv)).toEqual(scriptLines);
  });
});

describe("script mode watch commands", () => {
  it("asks the watch to say a script clip by file name", () => {
    const p = sayPayload("calling-sam");
    expect(p[0]).toBe(CMD_SAY);
    expect(new TextDecoder().decode(p.slice(1))).toBe("script-calling-sam");
    expect(p.length).toBeLessThanOrEqual(20);
  });

  it("sends message, then screen, then Momo's line", () => {
    const route = beats.find((b) => b.id === "route")!;
    const writes = beatWrites(route);
    expect(writes).toHaveLength(3);
    expect(writes[0].value.length).toBe(0); // clears the message screen
    expect(writes[1].value[0]).toBe(3); // guided route screen
    expect(writes[1].value[2] & 0x0f).toBe(BLUE_GATE_STOP);
    expect((writes[1].value[2] >> 4) & 0x03).toBe(1); // turn left
    expect(writes[2].value[0]).toBe(CMD_SAY);
  });

  it("calls Sam without a ring or recording cue in the payload", () => {
    const call = beats.find((b) => b.id === "call")!;
    const screen = beatWrites(call)[0].value;
    expect(screen[0]).toBe(17);
    expect((screen[2] >> 6) & 0x03).toBe(2);
  });
});
