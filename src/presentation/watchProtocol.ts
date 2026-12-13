export const PRESENTATION_UUID = "5a9c1f2e-4a0a-4c31-9a48-d1b7f30e6c21";
export const WATCH_SERVICE = "5a9c1f2e-4a01-4c31-9a48-d1b7f30e6c21";
export const WATCH_SOS = "5a9c1f2e-4a03-4c31-9a48-d1b7f30e6c21";
export const SHAPES = "XABCDEFGH";
export const enum WatchFlag {
  Worried = 1,
  Urgent = 2,
  Blocked = 4,
  Reduced = 8,
  Blink = 16,
  Owned = 32,
  Paused = 64,
  Clear = 128,
}
export interface WatchFrame {
  session: number;
  revision: number;
  slide: number;
  visual: number;
  mouth: number;
  flags: number;
  packId: number;
  /** Recorded line the watch should speak: catalog index + 1, 0 = silence. */
  clip?: number;
  /** Changes for every new playback (0–255). */
  voiceToken?: number;
  /** Staged call card: 0 none, 1 ringing, 2 connected, 3 police (top bits of byte 12). */
  call?: number;
}
/** Capability (type 128) pose bit: this firmware speaks the recorded lines. */
export const WATCH_VOICE_CAPABLE = 32;
/** Capability pose bit: this firmware shows the staged call card. */
export const WATCH_CALL_CAPABLE = 16;
export interface WatchEvent {
  type: number;
  session: number;
  revision: number;
  sequence: number;
  visual: number;
  status: number;
  packId: number;
  slide: number;
  pose: number;
}
export function encodeFrame(f: WatchFrame, command = 1) {
  const out = new Uint8Array(20),
    v = new DataView(out.buffer);
  out[0] = 1;
  out[1] = command;
  v.setUint32(2, f.session, true);
  v.setUint32(6, f.revision, true);
  out[10] = f.clip ?? 0;
  out[11] = f.voiceToken ?? 0;
  out[12] = (f.slide & 63) | ((f.call ?? 0) << 6);
  out[13] = f.visual;
  out[14] = f.mouth;
  out[15] = f.flags;
  v.setUint32(16, f.packId, true);
  return out;
}
export function decodeWatchEvent(v: DataView): WatchEvent | null {
  if (
    v.byteLength !== 20 ||
    v.getUint8(0) !== 1 ||
    ![128, 129, 130].includes(v.getUint8(1))
  )
    return null;
  return {
    type: v.getUint8(1),
    session: v.getUint32(2, true),
    revision: v.getUint32(6, true),
    sequence: v.getUint16(10, true),
    visual: v.getUint8(12),
    status: v.getUint8(13),
    packId: v.getUint32(14, true),
    slide: v.getUint8(18),
    pose: v.getUint8(19),
  };
}
export function crc32(bytes: Uint8Array) {
  let c = 0xffffffff;
  for (const b of bytes) {
    c ^= b;
    for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}
export function newerSequence(next: number, previous: number) {
  const delta = (next - previous) & 65535;
  return delta > 0 && delta < 32768;
}
