import { expect, test, type Page } from "@playwright/test";
import { installFakeSpeech, sayToMomo } from "./helpers/fakeSpeech";

const watch = (page: Page) => page.locator(".watch-area .watch").first();
const answerButton = (page: Page, name: string) =>
  watch(page).getByRole("button", { name, exact: true });
const listening = (page: Page) => watch(page).locator(".wos-listening.on");
const offer = (page: Page) =>
  watch(page).getByText("Shall I tell you about the bakery?", { exact: true });

async function openChat(page: Page) {
  await answerButton(page, "Let's talk").click();
  await answerButton(page, "Let's chat").click();
  await expect(listening(page)).toBeVisible();
}

async function expectMemory(page: Page, name: string, line: string) {
  const photo = watch(page).getByRole("img", { name, exact: true });
  await expect(photo).toBeVisible();
  await expect(watch(page).getByText(line, { exact: true })).toBeVisible();
  await expect(answerButton(page, "SOS Hold for 3 seconds")).toBeVisible();
  await expect(watch(page).getByRole("textbox")).toHaveCount(0);
  return photo;
}

async function finishPhoto(page: Page) {
  await page.clock.fastForward(3600);
  await expect(watch(page).locator(".wos-talk-memory-photo")).toHaveCount(0);
  await expect(listening(page)).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await installFakeSpeech(page);
  await page.clock.install();
});

test("Talk uses the latest G4 memory lines and photos for people and places", async ({
  page,
}) => {
  await page.setViewportSize({ width: 880, height: 700 });
  await page.goto("/#/together");
  const phone = page.locator(".care-phone").first();
  await phone.getByRole("button", { name: "Care tools", exact: true }).click();
  await phone.getByRole("button", { name: /Family & memories/ }).click();
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==",
    "base64",
  );
  async function editCard(name: RegExp, line: string) {
    const row = phone.locator(".cph-fm-row").filter({ hasText: name }).first();
    await row.getByRole("button", { name: "Edit", exact: true }).click();
    await row.getByLabel("Memory line").fill(line);
    await row.locator('input[type="file"]').setInputFiles({
      name: "memory.png",
      mimeType: "image/png",
      buffer: png,
    });
    await row.getByRole("button", { name: "Save", exact: true }).click();
    await expect(row).toContainText(line);
  }
  await editCard(/Jamie/, "We bake together.");
  await phone.getByRole("tab", { name: "Places", exact: true }).click();
  await editCard(/bakery/, "Muffins on Fridays.");
  await editCard(/park bench/, "We watched the ducks.");
  await openChat(page);

  await sayToMomo(page, "Tell me about Jamie.");
  const jamie = await expectMemory(page, "Jamie", "We bake together.");
  await expect(jamie).toHaveAttribute("src", /^blob:/);
  await expect
    .poll(() =>
      watch(page)
        .locator(".wos-body")
        .evaluate((body) => body.scrollHeight - body.clientHeight),
    )
    .toBeLessThanOrEqual(2);
  await finishPhoto(page);

  await sayToMomo(page, "tell me about Sam");
  await expectMemory(page, "Sam", "I fish with my son.");
  await finishPhoto(page);
  await sayToMomo(page, "tell me about Mei");
  await expectMemory(page, "Mei", "My sister makes wonderful dumplings.");
  await finishPhoto(page);

  await sayToMomo(page, "tell me about the bakery");
  const bakery = await expectMemory(page, "bakery", "Muffins on Fridays.");
  await expect(bakery).toHaveAttribute("src", /^blob:/);
  await finishPhoto(page);

  await sayToMomo(page, "show me a happy place");
  const bench = await expectMemory(page, "park bench", "We watched the ducks.");
  await expect(bench).toHaveAttribute("src", /^blob:/);
  await finishPhoto(page);
});

test("the bakery offer accepts spoken and tapped answers, then resumes quiet timing", async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (window.location.origin === "null") return;
    localStorage.setItem(
      "wayhome-v1",
      JSON.stringify({ state: { settings: { voice: true } }, version: 1 }),
    );
    const spoken: string[] = [];
    Object.defineProperty(window, "talkMemorySpoken", { value: spoken });
    Object.defineProperty(window, "speechSynthesis", {
      value: {
        speaking: false,
        cancel() {},
        speak(utterance: SpeechSynthesisUtterance) {
          spoken.push(utterance.text);
          queueMicrotask(() =>
            utterance.onend?.call(
              utterance,
              new Event("end") as SpeechSynthesisEvent,
            ),
          );
        },
      },
    });
  });
  await page.goto("/#/together");
  await openChat(page);
  const ask = async () => {
    await sayToMomo(page, "Tell me about the moon.");
    await expect(offer(page)).toBeVisible();
    await expect(answerButton(page, "Yes")).toBeVisible();
    await expect(answerButton(page, "No")).toBeVisible();
    await expect(answerButton(page, "SOS Hold for 3 seconds")).toBeVisible();
  };
  const bakery = () => expectMemory(page, "bakery", "I love their muffins.");
  await ask();
  await sayToMomo(page, "yes please");
  await bakery();
  await expect
    .poll(() => page.evaluate(() => Reflect.get(window, "talkMemorySpoken")))
    .toContain("I love their muffins.");
  await finishPhoto(page);

  await ask();
  await answerButton(page, "No").click();
  await expect(offer(page)).toHaveCount(0);
  await expect(listening(page)).toBeVisible();
  await ask();
  await sayToMomo(page, "No thanks.");
  await expect(offer(page)).toHaveCount(0);
  await expect(listening(page)).toBeVisible();

  await ask();
  await answerButton(page, "Yes").click();
  await bakery();
  await finishPhoto(page);
  await page.clock.fastForward(7100);
  await expect(watch(page).getByText("Are you still there?")).toBeVisible();
  await page.clock.fastForward(7100);
  await expect(answerButton(page, "Let's talk")).toBeVisible();
});

test("SOS preempts a memory photo and stops the Talk session", async ({
  page,
}) => {
  await page.goto("/#/together");
  await openChat(page);
  await sayToMomo(page, "tell me about the bakery");
  await expectMemory(page, "bakery", "I love their muffins.");
  await answerButton(page, "SOS Hold for 3 seconds").focus();
  await page.keyboard.down("Space");
  await page.clock.fastForward(3100);
  await page.keyboard.up("Space");
  await expect(
    watch(page).getByText("Help is coming. · Demo", { exact: true }),
  ).toBeVisible();
  await expect(watch(page).locator(".wos-talk-memory-photo")).toHaveCount(0);
  await page.clock.fastForward(4500);
  await expect(watch(page).locator(".wos-talk")).toHaveCount(0);
});
