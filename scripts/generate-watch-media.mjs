/** Export exact browser watch visuals to RGB565 SD assets; no firmware-flash step. */
import { chromium } from "@playwright/test";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { execFileSync } from "node:child_process";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const kit = path.join(root, "public/story/watch-kit");
const output = path.join(kit, "wayhome/presentation");
mkdirSync(output, { recursive: true });
const width = 410,
  height = 502;
const crc32 = (bytes) => {
  let c = 0xffffffff;
  for (const b of bytes) {
    c ^= b;
    for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
};
const browser = await chromium.launch({
  executablePath:
    process.env.CHROMIUM_PATH ||
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
});
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const files = [],
  photos = [];
function save(name, data, meta) {
  writeFileSync(path.join(output, name), data);
  files.push({ name, bytes: data.length, crc: crc32(data), ...meta });
}
function bounds(base, frames) {
  let x1 = width,
    y1 = height,
    x2 = 0,
    y2 = 0;
  for (const frame of frames)
    for (let i = 0; i < width * height; i++)
      if (
        base[i * 2] !== frame[i * 2] ||
        base[i * 2 + 1] !== frame[i * 2 + 1]
      ) {
        const x = i % width,
          y = Math.floor(i / width);
        x1 = Math.min(x1, x);
        y1 = Math.min(y1, y);
        x2 = Math.max(x2, x);
        y2 = Math.max(y2, y);
      }
  if (x1 > x2) throw Error("Empty patch");
  return {
    x: Math.max(0, x1 - 2),
    y: Math.max(0, y1 - 2),
    width: Math.min(width, x2 + 3) - Math.max(0, x1 - 2),
    height: Math.min(height, y2 + 3) - Math.max(0, y1 - 2),
  };
}
function crop(bytes, r) {
  const b = Buffer.alloc(r.width * r.height * 2);
  for (let y = 0; y < r.height; y++)
    bytes.copy(
      b,
      y * r.width * 2,
      ((r.y + y) * width + r.x) * 2,
      ((r.y + y) * width + r.x + r.width) * 2,
    );
  return b;
}
async function capture() {
  const png = await page
    .locator(".voice-watch")
    .screenshot({ animations: "disabled" });
  const rgba = await page.evaluate(
    async ({ png, width, height }) => {
      const image = new Image();
      image.src = "data:image/png;base64," + png;
      await image.decode();
      const c = document.createElement("canvas");
      c.width = width;
      c.height = height;
      const ctx = c.getContext("2d");
      ctx.drawImage(image, 0, 0, width, height);
      return Array.from(ctx.getImageData(0, 0, width, height).data);
    },
    { png: png.toString("base64"), width, height },
  );
  const b = Buffer.alloc(width * height * 2);
  for (let i = 0; i < width * height; i++) {
    const n =
      ((rgba[i * 4] >> 3) << 11) |
      ((rgba[i * 4 + 1] >> 2) << 5) |
      (rgba[i * 4 + 2] >> 3);
    b.writeUInt16LE(n, i * 2);
  }
  return b;
}
async function pose(worried, shape, blink = false) {
  await page.evaluate(
    async ({ worried, shape, blink }) => {
      const { mouthPose, posePath } =
        await import("/src/presentation/lipSync.ts");
      document
        .querySelector(".soft-sprout")
        .setAttribute("data-worried", String(worried));
      document
        .querySelector(".soft-sprout-mouth path")
        .setAttribute("d", posePath(mouthPose(shape, worried)));
      document
        .querySelectorAll(".soft-sprout-eye")
        .forEach(
          (e) => (e.style.transform = blink ? "scaleY(.08)" : "scaleY(1)"),
        );
      document.querySelector(".voice-watch-aura").style.display = worried
        ? "block"
        : "none";
    },
    { worried, shape, blink },
  );
}
try {
  await page.goto(
    process.env.WATCH_EXPORT_URL || "http://127.0.0.1:5175/#/story",
  );
  await page.locator(".soft-sprout img").waitFor();
  await page.waitForFunction(
    () => document.querySelector(".soft-sprout img").naturalWidth > 0,
  );
  await page.addStyleTag({
    content:
      ".story-device{width:600px!important}.story-screen-aperture{width:300px!important;height:344px!important;border-radius:0!important;overflow:visible!important}.story-live-ui{transform:none!important}.voice-watch *{animation:none!important;transition:none!important}.voice-watch-aura{opacity:.65!important}",
  });
  await page.evaluate(() => {
    const aura = document.createElement("div");
    aura.className = "voice-watch-aura";
    aura.innerHTML = "<i></i>";
    document.querySelector(".voice-watch").append(aura);
  });
  for (let variant = 0; variant < 2; variant++) {
    await pose(!!variant, "X");
    const base = await capture();
    const prefix = variant ? "w" : "n";
    save(`${prefix}.raw`, base, {
      kind: "base",
      variant,
      pose: 0,
      x: 0,
      y: 0,
      width,
      height,
    });
    const mouths = [];
    for (const shape of "XABCDEFGH") {
      await pose(!!variant, shape);
      mouths.push(await capture());
    }
    const rect = bounds(base, mouths);
    mouths.forEach((data, pose) =>
      save(`${prefix}-m${pose}.raw`, crop(data, rect), {
        kind: "mouth",
        variant,
        pose,
        ...rect,
      }),
    );
    await pose(!!variant, "X", true);
    const closed = await capture(),
      eyes = bounds(base, [closed]);
    [base, closed].forEach((data, pose) =>
      save(`${prefix}-e${pose}.raw`, crop(data, eyes), {
        kind: "eyes",
        variant,
        pose,
        ...eyes,
      }),
    );
  }
  await pose(true, "X");
  const stops = [
    ["story-garden", "story/landmarks/garden-v1.png"],
    ["story-bakery", "story/landmarks/bakery-v1.png"],
    ["story-home", "story/landmarks/home-v1.png"],
    ["story-church", "story/church-landmark-v1.png"],
  ];
  for (let i = 0; i < stops.length; i++) {
    const [id, source] = stops[i];
    await page.evaluate(async (source) => {
      document.querySelector(".voice-watch-portrait").classList.add("is-away");
      const p = document.querySelector(".voice-watch-photo");
      p.classList.add("is-present");
      p.innerHTML = "";
      const image = new Image();
      image.src = "/" + source;
      await image.decode();
      p.append(image);
    }, source);
    const data = await capture(),
      visual = i + 1;
    save(`p${visual}.raw`, data, {
      kind: "photo",
      variant: 0,
      pose: visual,
      x: 0,
      y: 0,
      width,
      height,
    });
    photos.push({
      id,
      source,
      visual,
      sha256: createHash("sha256")
        .update(readFileSync(path.join(root, "public", source)))
        .digest("hex"),
    });
  }
  const packId =
    createHash("sha256")
      .update(JSON.stringify({ files, photos, width, height }))
      .digest()
      .readUInt32LE(0) || 1;
  const manifest = { version: 1, packId, width, height, files, photos };
  writeFileSync(
    path.join(root, "src/presentation/watch-assets.json"),
    JSON.stringify(manifest, null, 2) + "\n",
  );
  writeFileSync(
    path.join(output, "manifest.json"),
    JSON.stringify(manifest, null, 2) + "\n",
  );
  const kinds = { base: 0, mouth: 1, eyes: 2, photo: 3 };
  writeFileSync(
    path.join(root, "firmware/wayhome-watch/presentation_assets.h"),
    `// Generated by scripts/generate-watch-media.mjs. Pixel data stays on SD.\n#pragma once\n#include <stdint.h>\nconstexpr uint32_t PRESENTATION_PACK = ${packId}UL;\nstruct PresentationAsset { const char *name; uint32_t bytes, crc; uint16_t x,y,w,h; uint8_t kind,variant,pose; };\nconstexpr PresentationAsset PRESENTATION_ASSETS[] = {\n${files.map((f) => `  {"${f.name}",${f.bytes}UL,${f.crc}UL,${f.x},${f.y},${f.width},${f.height},${kinds[f.kind]},${f.variant},${f.pose}},`).join("\n")}\n};\nconstexpr unsigned PRESENTATION_ASSET_COUNT = sizeof(PRESENTATION_ASSETS)/sizeof(PRESENTATION_ASSETS[0]);\n`,
  );
  writeFileSync(
    path.join(kit, "setup.txt"),
    `WayHome presentation watch\nMedia pack ${packId}\n\n1. Install the matching presentation firmware using the included firmware/setup guide.\n2. Extract sd-card.zip onto the SD card root. Keep the folder wayhome/presentation intact. Other voice/call folders can stay.\n3. Insert the card and restart the watch.\n4. Open https://clarbel21.github.io/WayHome/ in desktop Chrome/Edge (or the matching local presentation). Press P, then Connect presentation watch. Choose Sprout Watch.\n5. Wait for Synchronized. Tap the watch face or short-press the side key to advance. Website arrows/Space stay available. Hold the watch FACE for three seconds for SOS; the side power-key long hold retains hardware behavior.\n6. Reset Presentation resets both displays. Resolve an active SOS explicitly before resetting. No recognition, arrival or reset silently resolves an incident.\n\nSound comes from the laptop; this mode does not play watch speech. Bluetooth projection does not provide actual GPS, pulse sensing, calls or dispatch.\n`,
  );
  execFileSync(
    "/usr/bin/zip",
    ["-qr", path.join(kit, "sd-card.zip"), "wayhome"],
    { cwd: kit },
  );
  console.log(
    JSON.stringify({
      packId,
      files: files.length,
      bytes: files.reduce((n, f) => n + f.bytes, 0),
      output: "public/story/watch-kit",
    }),
  );
} finally {
  await browser.close();
}
