/** Package the compiled application and matching SD media for a local handoff. */
import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  copyFileSync,
  rmSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import os from "node:os";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const kit = path.join(root, "public/story/watch-kit");
const binary = process.argv[2];
if (!binary)
  throw new Error(
    "Usage: npm run watch:package -- /path/to/wayhome-watch.ino.bin",
  );
const bytes = readFileSync(binary);
if (bytes[0] !== 0xe9 || bytes.length > 6291456)
  throw new Error(
    "Expected an ESP32 application image within the 6 MB app partition (firmware/wayhome-watch/partitions.csv).",
  );
if (
  /[\\/]Users[\\/]/i.test(bytes.toString("latin1")) ||
  bytes.includes(Buffer.from(".wayhome-local"))
)
  throw new Error(
    "Recompile with file-prefix-map before sharing a binary with private build paths.",
  );
const pack = JSON.parse(
  readFileSync(path.join(root, "src/presentation/watch-assets.json")),
);
const sdPack = JSON.parse(
  readFileSync(path.join(kit, "wayhome/presentation/manifest.json")),
);
if (JSON.stringify(pack) !== JSON.stringify(sdPack))
  throw new Error("Website/SD manifest mismatch.");
const header = readFileSync(
  path.join(root, "firmware/wayhome-watch/presentation_assets.h"),
  "utf8",
);
if (!header.includes(`PRESENTATION_PACK = ${pack.packId}UL`))
  throw new Error("Firmware/media pack mismatch.");
const temp = mkdtempSync(path.join(os.tmpdir(), "wayhome-watch-kit-"));
const hash = (data) => createHash("sha256").update(data).digest("hex");
const zip = (destination, cwd, entries) => {
  rmSync(destination, { force: true });
  if (process.platform === "win32")
    execFileSync("tar.exe", ["-a", "-cf", destination, ...entries], { cwd });
  else execFileSync("zip", ["-qr", destination, ...entries], { cwd });
};
try {
  const firmware = path.join(temp, "firmware");
  const sketch = path.join(firmware, "source/wayhome-watch");
  mkdirSync(sketch, { recursive: true });
  const sources = {};
  for (const name of readdirSync(
    path.join(root, "firmware/wayhome-watch"),
  ).sort()) {
    if (!/\.(ino|cpp|h|md)$/.test(name)) continue;
    const source = readFileSync(
      path.join(root, "firmware/wayhome-watch", name),
    );
    copyFileSync(
      path.join(root, "firmware/wayhome-watch", name),
      path.join(sketch, name),
    );
    sources[name] = hash(source);
  }
  mkdirSync(path.join(firmware, "source/lvgl-config"));
  copyFileSync(
    path.join(root, "firmware/lvgl-config/lv_conf.h"),
    path.join(firmware, "source/lvgl-config/lv_conf.h"),
  );
  writeFileSync(path.join(firmware, "firmware.bin"), bytes);
  const install = readFileSync(
    path.join(root, "firmware/wayhome-watch/PRESENTATION.md"),
  );
  writeFileSync(path.join(firmware, "INSTALL.md"), install);
  const manifest = {
    version: 1,
    packId: pack.packId,
    board: "Waveshare ESP32-S3-Touch-AMOLED-2.06",
    settings:
      "esp32:esp32:esp32s3:FlashSize=16M,PartitionScheme=custom,PSRAM=opi,CDCOnBoot=cdc",
    esp32Core: "3.3.11",
    nimble: "2.5.2",
    flashAddress: "0x10000",
    application: {
      file: "firmware.bin",
      bytes: bytes.length,
      sha256: hash(bytes),
    },
    sd: {
      file: "sd-card.zip",
      sha256: hash(readFileSync(path.join(kit, "sd-card.zip"))),
    },
    sources,
    verification:
      "Compiled; host protocol, browser BLE simulation and app checks. Physical installation and hardware validation remain required.",
  };
  writeFileSync(
    path.join(firmware, "manifest.json"),
    JSON.stringify(manifest, null, 2) + "\n",
  );
  zip(path.join(kit, "firmware.zip"), firmware, [
    "firmware.bin",
    "INSTALL.md",
    "manifest.json",
    "source",
  ]);
  const combined = path.join(temp, "WayHome-watch-install");
  mkdirSync(combined);
  for (const name of ["firmware.zip", "sd-card.zip", "setup.txt"])
    copyFileSync(path.join(kit, name), path.join(combined, name));
  writeFileSync(path.join(combined, "START-HERE.md"), install);
  writeFileSync(
    path.join(combined, "checksums.sha256"),
    ["firmware.zip", "sd-card.zip", "setup.txt", "START-HERE.md"]
      .map(
        (name) => `${hash(readFileSync(path.join(combined, name)))}  ${name}`,
      )
      .join("\n") + "\n",
  );
  zip(path.join(kit, "WayHome-watch-install.zip"), temp, [
    "WayHome-watch-install",
  ]);
  console.log(
    JSON.stringify({
      packId: pack.packId,
      applicationBytes: bytes.length,
      applicationSha256: hash(bytes),
      kit: "public/story/watch-kit/WayHome-watch-install.zip",
    }),
  );
} finally {
  rmSync(temp, { recursive: true, force: true });
}
