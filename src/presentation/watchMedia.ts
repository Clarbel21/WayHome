import pack from "./watch-assets.json";
import { crc32, WatchFlag, type WatchFrame } from "./watchProtocol";
export interface MediaFile {
  name: string;
  bytes: number;
  crc: number;
  x: number;
  y: number;
  width: number;
  height: number;
  kind: string;
  variant: number;
  pose: number;
}
export interface PhotoAsset {
  id: string;
  source: string;
  sha256: string;
  visual: number;
}
export const watchPack = pack as {
  version: number;
  packId: number;
  width: number;
  height: number;
  files: MediaFile[];
  photos: PhotoAsset[];
};
export const mediaURL = (name: string) =>
  `${import.meta.env.BASE_URL}story/watch-kit/wayhome/presentation/${name}`;
export class WatchMedia {
  private bytes = new Map<string, Uint8Array>();
  private lastRender: { key: string; pixels: Uint8ClampedArray } | undefined;
  async load() {
    await Promise.all(
      watchPack.files.map(async (f) => {
        const response = await fetch(mediaURL(f.name));
        if (!response.ok) throw new Error("Watch media could not be loaded.");
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (bytes.length !== f.bytes || crc32(bytes) !== f.crc)
          throw new Error(
            "The website and watch media do not match. Rebuild the watch kit.",
          );
        this.bytes.set(f.name, bytes);
      }),
    );
    for (const p of watchPack.photos) {
      const response = await fetch(`${import.meta.env.BASE_URL}${p.source}`);
      if (!response.ok) throw new Error("A presentation photo is missing.");
      const digest = await crypto.subtle.digest(
        "SHA-256",
        await response.arrayBuffer(),
      );
      const hash = [...new Uint8Array(digest)]
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
      if (hash !== p.sha256)
        throw new Error(
          "A presentation photo changed. Rebuild the matching watch media first.",
        );
    }
  }
  render(frame: WatchFrame) {
    const variant = frame.flags & WatchFlag.Worried ? 1 : 0;
    const blink = frame.flags & WatchFlag.Blink ? 1 : 0;
    const key = frame.visual
      ? `photo:${frame.visual}`
      : `face:${variant}:${frame.mouth}:${blink}`;
    if (this.lastRender?.key === key) return this.lastRender.pixels;
    const out = new Uint8Array(watchPack.width * watchPack.height * 2);
    const select = (kind: string, pose: number) =>
      watchPack.files.find(
        (f) => f.kind === kind && f.variant === variant && f.pose === pose,
      );
    const base = frame.visual
      ? watchPack.files.find(
          (f) => f.kind === "photo" && f.pose === frame.visual,
        )
      : select("base", 0);
    if (!base)
      throw new Error("This visual is not in the installed watch pack.");
    out.set(this.bytes.get(base.name)!);
    if (!frame.visual)
      for (const patch of [
        select("mouth", frame.mouth),
        select("eyes", blink),
      ]) {
        if (!patch) continue;
        const data = this.bytes.get(patch.name)!;
        for (let y = 0; y < patch.height; y++)
          out.set(
            data.subarray(y * patch.width * 2, (y + 1) * patch.width * 2),
            ((patch.y + y) * watchPack.width + patch.x) * 2,
          );
      }
    const rgba = new Uint8ClampedArray(watchPack.width * watchPack.height * 4);
    for (let i = 0; i < out.length / 2; i++) {
      const n = out[i * 2] | (out[i * 2 + 1] << 8);
      rgba[i * 4] = (((n >> 11) & 31) * 255) / 31;
      rgba[i * 4 + 1] = (((n >> 5) & 63) * 255) / 63;
      rgba[i * 4 + 2] = ((n & 31) * 255) / 31;
      rgba[i * 4 + 3] = 255;
    }
    this.lastRender = { key, pixels: rgba };
    return rgba;
  }
}
