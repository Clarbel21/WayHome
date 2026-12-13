import { expect, it } from "vitest";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import {
  crc32,
  encodeFrame,
  decodeWatchEvent,
  newerSequence,
  WatchFlag,
} from "../src/presentation/watchProtocol";
import { watchPack } from "../src/presentation/watchMedia";
it("every display asset is present with its exact size and checksum", () => {
  for (const f of watchPack.files) {
    const b = readFileSync(
      new URL(
        `../public/story/watch-kit/wayhome/presentation/${f.name}`,
        import.meta.url,
      ),
    );
    expect(b.length).toBe(f.bytes);
    expect(crc32(b)).toBe(f.crc);
    expect(f.x + f.width).toBeLessThanOrEqual(410);
    expect(f.y + f.height).toBeLessThanOrEqual(502);
  }
  expect(watchPack.photos.map((p) => p.id)).toEqual([
    "story-garden",
    "story-bakery",
    "story-home",
    "story-church",
  ]);
});
it("the wire format is 20 bytes, little endian and refuses malformed events", () => {
  const bytes = encodeFrame({
    session: 0x12345678,
    revision: 9,
    slide: 4,
    visual: 2,
    mouth: 8,
    flags: WatchFlag.Urgent,
    packId: watchPack.packId,
  });
  expect(bytes.length).toBe(20);
  expect([...bytes.slice(2, 6)]).toEqual([0x78, 0x56, 0x34, 0x12]);
  expect(bytes[15]).toBe(2);
  expect(decodeWatchEvent(new DataView(bytes.buffer))).toBeNull();
  expect(decodeWatchEvent(new DataView(new ArrayBuffer(19)))).toBeNull();
  expect(newerSequence(0, 65535)).toBe(true);
  expect(newerSequence(9, 9)).toBe(false);
  expect(newerSequence(8, 9)).toBe(false);
});
it("the actual native protocol header compiles and rejects stale/corrupt packets", () => {
  const dir = mkdtempSync(join(tmpdir(), "wayhome-watch-"));
  try {
    const header = new URL(
      "../firmware/wayhome-watch/presentation_protocol.h",
      import.meta.url,
    ).pathname;
    const program = `#include "${header}"\n#include <cassert>\nint main(){using namespace presentation_protocol; uint8_t b[20]={1,1};put32(b+2,100);put32(b+6,9);put32(b+16,42);Frame f;assert(decode(b,20,42,f));assert(f.session==100&&f.revision==9);assert(!decode(b,19,42,f));assert(!decode(b,20,43,f));b[13]=5;assert(!decode(b,20,42,f));b[13]=0;b[14]=9;assert(!decode(b,20,42,f));assert(!revisionAtLeast(8,9));assert(revisionAtLeast(0,0xffffffffU));return 0;}`;
    execFileSync(
      "clang++",
      ["-std=c++17", "-x", "c++", "-", "-o", join(dir, "check")],
      { input: program, timeout: 20_000 },
    );
    execFileSync(join(dir, "check"), { timeout: 5_000 });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  // CI can start the compiler cold while other test files run in parallel.
}, 30_000);
it("frames carry the recorded line the watch should speak", () => {
  const bytes = encodeFrame({
    session: 1,
    revision: 2,
    slide: 3,
    visual: 0,
    mouth: 4,
    flags: 0,
    packId: watchPack.packId,
    clip: 12,
    voiceToken: 255,
  });
  expect(bytes[10]).toBe(12);
  expect(bytes[11]).toBe(255);
  const silent = encodeFrame({
    session: 1,
    revision: 2,
    slide: 3,
    visual: 0,
    mouth: 4,
    flags: 0,
    packId: watchPack.packId,
  });
  expect([silent[10], silent[11]]).toEqual([0, 0]);
});
it("the call card rides in the top two bits of the slide byte", () => {
  const bytes = encodeFrame({
    session: 1,
    revision: 1,
    slide: 9,
    visual: 3,
    mouth: 0,
    flags: 0,
    packId: 42,
    call: 3,
  });
  expect(bytes[12] & 63).toBe(9);
  expect(bytes[12] >> 6).toBe(3);
});
it("the native decoder reads the voice bytes", () => {
  const dir = mkdtempSync(join(tmpdir(), "wayhome-voice-"));
  try {
    const header = new URL(
      "../firmware/wayhome-watch/presentation_protocol.h",
      import.meta.url,
    ).pathname;
    const program = `#include "${header}"\n#include <cassert>\nint main(){using namespace presentation_protocol; uint8_t b[20]={1,1};put32(b+2,100);put32(b+6,9);put32(b+16,42);b[10]=49;b[11]=7;Frame f;assert(decode(b,20,42,f));assert(f.clip==49&&f.voiceToken==7);b[12]=5|(3<<6);assert(decode(b,20,42,f));assert(f.slide==5&&f.call==CALL_POLICE);return 0;}`;
    execFileSync(
      "clang++",
      ["-std=c++17", "-x", "c++", "-", "-o", join(dir, "check")],
      { input: program, timeout: 20_000 },
    );
    execFileSync(join(dir, "check"), { timeout: 5_000 });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 30_000);
