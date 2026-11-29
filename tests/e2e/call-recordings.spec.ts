import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

test.use({
  launchOptions: {
    executablePath: process.env.CHROMIUM_PATH,
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
    ],
  },
});

const phone = (page: Page) => page.locator(".care-phone").first();
const watch = (page: Page) => page.locator(".watch-area .watch").first();
const jamie = (page: Page) =>
  phone(page).locator(".cph-fm-row").filter({ hasText: "Jamie" }).first();

async function openRecorder(page: Page) {
  await phone(page)
    .getByRole("button", { name: "Care tools", exact: true })
    .click();
  await phone(page)
    .getByRole("button", { name: /Family & memories/ })
    .click();
  await expect(
    phone(page).getByRole("button", { name: "Record a message" }),
  ).toHaveCount(3);
  await jamie(page)
    .getByRole("button", { name: "Record a message", exact: true })
    .click();
}

async function answerCall(page: Page, name: string) {
  await phone(page).getByRole("button", { name: "Today", exact: true }).click();
  await watch(page)
    .getByRole("button", { name: "Call family", exact: true })
    .click();
  await watch(page)
    .getByRole("button", { name: `Call family: ${name}`, exact: true })
    .click();
  const dismiss = phone(page)
    .getByRole("button", { name: "Dismiss notification" })
    .first();
  while (await dismiss.isVisible()) await dismiss.click();
  await phone(page)
    .getByRole("region", { name: "Incoming call" })
    .getByRole("button", { name: "Answer", exact: true })
    .click();
  await expect(
    watch(page).getByText(`${name} replied · Demo`, { exact: true }),
  ).toBeVisible();
}

test("record, export, replace and delete a family call message", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const played: string[] = [];
    Object.defineProperty(window, "callAudioPlayed", { value: played });
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      played.push(this.src);
      return play.call(this);
    };
  });
  await page.goto("/#/together");
  await openRecorder(page);
  const row = jamie(page);
  await row.getByRole("button", { name: "Start recording" }).click();
  const stop = row.getByRole("button", { name: "Stop recording" });
  await expect(stop).toBeVisible();
  // The real Chromium fake microphone needs time to provide audio samples.
  await page.waitForTimeout(750);
  await stop.click();
  const preview = row.getByLabel("Play recorded message");
  await expect(preview).toBeVisible();
  await preview.evaluate(async (audio: HTMLAudioElement) => {
    await audio.play();
    audio.pause();
  });

  const downloadPromise = page.waitForEvent("download");
  await row.getByRole("button", { name: "Download for the watch" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("jamie.wav");
  const wav = await readFile(await download.path());
  expect(wav.toString("ascii", 0, 4)).toBe("RIFF");
  expect(wav.toString("ascii", 8, 12)).toBe("WAVE");
  expect(wav.readUInt16LE(20)).toBe(1);
  expect(wav.readUInt16LE(22)).toBe(1);
  expect(wav.readUInt32LE(24)).toBe(16_000);
  expect(wav.readUInt16LE(34)).toBe(16);
  expect(wav.toString("ascii", 36, 40)).toBe("data");
  expect(wav.readUInt32LE(40)).toBe(wav.length - 44);
  expect(wav.length).toBeGreaterThan(44);
  expect(wav.length - 44).toBeLessThanOrEqual(15 * 16_000 * 2);

  await page.reload();
  await page.clock.install();
  await openRecorder(page);
  await expect(preview).toBeVisible();
  await row.getByRole("button", { name: "Re-record" }).click();
  await expect(stop).toBeVisible();
  await page.waitForTimeout(750);
  await page.clock.fastForward(15_100);
  await expect(row.getByRole("button", { name: "Re-record" })).toBeEnabled();
  await expect(preview).toBeVisible();

  const played = () =>
    page.evaluate(() => Reflect.get(window, "callAudioPlayed") as string[]);
  await answerCall(page, "Jamie");
  await expect.poll(played).toEqual([expect.stringMatching(/^blob:/)]);
  await watch(page)
    .getByRole("button", { name: "I'm ready", exact: true })
    .click();
  await watch(page)
    .getByRole("button", { name: "Maybe later", exact: true })
    .click();

  await openRecorder(page);
  await row.getByRole("button", { name: "Delete recording" }).click();
  await expect(
    row.getByRole("button", { name: "Start recording" }),
  ).toBeEnabled();
  await page.reload();
  await openRecorder(page);
  await expect(preview).toHaveCount(0);
  await answerCall(page, "Jamie");
  await expect
    .poll(played)
    .toEqual([expect.stringMatching(/\/audio\/call-jamie\.mp3$/)]);
});
