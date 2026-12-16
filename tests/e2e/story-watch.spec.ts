import { test, expect, type Page } from "@playwright/test";
import { installVoiceHarness } from "./helpers/voiceHarness";
import { installWatchHarness } from "./helpers/watchHarness";
const stage = (p: Page) => p.locator(".journey-stage");
async function ready(p: Page) {
  await expect(p.locator(".story-page")).toHaveAttribute(
    "data-watch-status",
    "ready",
  );
  await expect(
    p.getByRole("button", { name: "Next slide", exact: true }),
  ).toBeEnabled();
}
async function connect(p: Page) {
  await expect(p.getByRole("complementary", { name: "Presenter controls" })).toHaveCount(0);
  await p
    .getByRole("button", { name: "Connect bracelet", exact: true })
    .click();
  await expect(
    p.getByRole("button", { name: "Bracelet connected", exact: true }),
  ).toBeVisible();
  await ready(p);
}
async function next(p: Page) {
  await ready(p);
  await p.evaluate(() => (window as any).__watch.next());
}
async function goto(p: Page, id: string) {
  for (let i = 0; i < 30; i++) {
    const current = await stage(p).getAttribute("data-slide");
    if (current === id) return;
    if (current === "sos")
      await expect(stage(p)).not.toHaveAttribute("data-slide", "sos", {
        timeout: 6000,
      });
    else await next(p);
  }
  throw Error("Could not reach " + id);
}
test.beforeEach(async ({ page }) => {
  await installVoiceHarness(page);
  await installWatchHarness(page);
  await page.goto("/#/story");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
});
test("blinks reach the paired watch without changing the slide revision", async ({
  page,
}) => {
  const eye = page.locator(".voice-watch .soft-sprout-eye").first();
  await eye.evaluate((element: HTMLElement) => {
    element.style.animation = "none";
    element.style.transform = "scaleY(1)";
  });
  await connect(page);
  const pose = () =>
    page.evaluate(() => {
      const bytes: Uint8Array = (window as any).__watch.last;
      const view = new DataView(bytes.buffer);
      return { revision: view.getUint32(6, true), blink: !!(bytes[15] & 16) };
    });
  const { revision } = await pose();
  await eye.evaluate((element: HTMLElement) => {
    element.style.transform = "scaleY(.15)";
  });
  await expect.poll(pose).toEqual({ revision, blink: true });
  await eye.evaluate((element: HTMLElement) => {
    element.style.transform = "scaleY(1)";
  });
  await expect.poll(pose).toEqual({ revision, blink: false });
  await ready(page);
  await expect(stage(page)).toHaveAttribute("data-slide", "promise");
});
test("watch taps, Space and automatic guidance all share the same scenario; reset changes both sessions", async ({
  page,
}) => {
  await connect(page);
  await expect(page.locator(".watch-mirror")).toBeVisible();
  await next(page);
  await expect(stage(page)).toHaveAttribute("data-slide", "approach");
  await ready(page);
  const event = await page.evaluate(() => {
    const w = window as any;
    const value = w.__watch.next();
    w.__watch.duplicate(value);
    return [...new Uint8Array(value.buffer)];
  });
  await expect(stage(page)).toHaveAttribute("data-slide", "innovation");
  await ready(page);
  await page.evaluate(
    (event) =>
      (window as any).__watch.duplicate(
        new DataView(new Uint8Array(event).buffer),
      ),
    event,
  );
  await page.waitForTimeout(100);
  await expect(stage(page)).toHaveAttribute("data-slide", "innovation");
  await page.keyboard.press("Space");
  await expect(stage(page)).toHaveAttribute("data-slide", "walk");
  await ready(page);
  await page.keyboard.press("p");
  const before = await page.evaluate(() =>
    (window as any).__watch.last.slice(2, 6),
  );
  await page
    .getByRole("button", { name: "Reset Presentation", exact: true })
    .click();
  await expect(stage(page)).toHaveAttribute("data-slide", "promise");
  await page.keyboard.press("p");
  await ready(page);
  const after = await page.evaluate(() => [
    ...(window as any).__watch.last.slice(2, 6),
  ]);
  expect(after).not.toEqual(Object.values(before));
  await goto(page, "gate");
  await ready(page);
  // The blue gate (home photo) is mirrored on the physical watch.
  expect(await page.evaluate(() => (window as any).__watch.last[13])).toBeGreaterThan(0);
  await page.screenshot({
    path: "../review/watch-paired-gate.png",
    fullPage: true,
    animations: "disabled",
  });
  await next(page);
  await expect(stage(page)).toHaveAttribute("data-slide", "call");
  await ready(page);
  expect(await page.evaluate(() => (window as any).__watch.last[13])).toBe(0);
  await goto(page, "closing");
  await page.keyboard.press("p");
  await page
    .getByRole("button", { name: "Reset Presentation", exact: true })
    .click();
  await expect(stage(page)).toHaveAttribute("data-slide", "promise");
  await page.keyboard.press("p");
  await ready(page);
  expect(await page.evaluate(() => (window as any).__watch.last[13])).toBe(0);
});
test("missing acknowledgment, disconnect and stale watch events never advance unseen scenes", async ({
  page,
}) => {
  await connect(page);
  await page.evaluate(() => ((window as any).__dropWatchAck = true));
  await page.keyboard.press("Space");
  await expect(stage(page)).toHaveAttribute("data-slide", "approach");
  await expect(
    page.getByRole("button", { name: "Next slide", exact: true }),
  ).toBeDisabled();
  await page.keyboard.press("Space");
  await expect(stage(page)).toHaveAttribute("data-slide", "approach");
  await page.evaluate(() => {
    (window as any).__dropWatchAck = false;
    (window as any).__watch.ack();
  });
  await ready(page);
  await page.evaluate(() => (window as any).__watch.next({ session: 12345 }));
  await page.waitForTimeout(100);
  await expect(stage(page)).toHaveAttribute("data-slide", "approach");
  await page.evaluate(() => (window as any).__watch.lose());
  await expect(page.locator(".story-page")).toHaveAttribute(
    "data-watch-status",
    "lost",
  );
  await page.keyboard.press("Space");
  await expect(stage(page)).toHaveAttribute("data-slide", "approach");
});
test("physical SOS interrupts synchronization and cannot be reset away", async ({
  page,
}) => {
  await connect(page);
  await page.evaluate(() => (window as any).__watch.sos());
  await expect(
    page.getByRole("heading", { name: "Support comes first." }),
  ).toBeVisible();
  await page.keyboard.press("p");
  await expect(
    page.getByRole("button", { name: "Reset Presentation", exact: true }),
  ).toBeDisabled();
  expect(await page.evaluate(() => (window as any).__watch.last[15] & 2)).toBe(
    2,
  );
});

test("old firmware is rejected explicitly", async ({ page }) => {
  await installWatchHarness(page, { old: true });
  await page.reload();
  await page.keyboard.press("p");
  await page
    .getByRole("button", { name: "Connect presentation bracelet", exact: true })
    .click();
  await expect(
    page.getByText(
      "This bracelet needs the presentation firmware update before it can synchronize.",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(page.locator(".watch-mirror")).toHaveCount(0);
});
test("a missing SD pack is rejected before activating a synchronized display", async ({
  page,
}) => {
  await installWatchHarness(page, { missing: true });
  await page.reload();
  await page
    .getByRole("button", { name: "Connect bracelet", exact: true })
    .click();
  await expect(
    page.getByText(
      "The bracelet needs the matching SD card files. Install the bracelet files and restart it.",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(page.locator(".watch-mirror")).toHaveCount(0);
});

test("pairing preserves an SOS already active on the watch", async ({
  page,
}) => {
  await installWatchHarness(page, { activeSos: true });
  await page.reload();
  await page.keyboard.press("p");
  await page
    .getByRole("button", { name: "Connect presentation bracelet", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Reset Presentation", exact: true }),
  ).toBeDisabled();
  await expect
    .poll(() => page.evaluate(() => (window as any).__watch.last?.[15] & 2))
    .toBe(2);
  await page.keyboard.press("p");
  await expect(
    page.getByRole("heading", { name: "Support comes first." }),
  ).toBeVisible();
});
test("a watch with a speaker says Momo's lines while the laptop stays quiet", async ({
  page,
}) => {
  await page.evaluate(() => ((window as any).__watchVoice = true));
  await connect(page);
  await goto(page, "notice");
  await expect
    .poll(() => page.evaluate(() => (window as any).__voiceAudio?.muted))
    .toBe(true);
  const clips = await page.evaluate(() =>
    ((window as any).__watchFrames as number[][]).map((f) => f[10]),
  );
  expect(clips.some((c) => c > 0)).toBe(true);
});
test("without a watch speaker the laptop keeps speaking", async ({ page }) => {
  await connect(page);
  await goto(page, "notice");
  await expect
    .poll(() => page.evaluate(() => (window as any).__voiceAudio?.muted))
    .toBe(false);
});
test("a watch with the call card shows the call, then the police call over the blue gate photo", async ({
  page,
}) => {
  await page.evaluate(() => {
    (window as any).__watchVoice = true;
    (window as any).__watchCall = true;
  });
  await connect(page);
  const last = () => page.evaluate(() => (window as any).__watch.last as number[]);
  await goto(page, "call");
  await expect.poll(async () => (await last())[12] >> 6).toBe(1);
  await goto(page, "police");
  await expect.poll(async () => (await last())[12] >> 6).toBe(3);
  expect((await last())[13]).toBeGreaterThan(0);
  await expect(page.getByRole("button", { name: "Bracelet connected", exact: true })).toBeVisible();
  await goto(page, "arrive");
  await expect.poll(async () => (await last())[12] >> 6).toBe(0);
});
test("older firmware without the call card never receives call bits", async ({ page }) => {
  await connect(page);
  await goto(page, "call");
  const frames = await page.evaluate(() =>
    ((window as any).__watchFrames as number[][]).map((f) => f[12]),
  );
  expect(frames.every((slide) => slide < 64)).toBe(true);
});
