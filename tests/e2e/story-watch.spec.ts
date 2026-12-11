import { test, expect, type Page } from "@playwright/test";
import { installVoiceHarness } from "./helpers/voiceHarness";
import { installWatchHarness } from "./helpers/watchHarness";
import { reviewPhotos } from "./helpers/presentation";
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
    .getByRole("button", { name: "Connect to Sprout", exact: true })
    .click();
  await expect(
    p.getByRole("button", { name: "Sprout connected", exact: true }),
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
  await reviewPhotos(page);
});
test("leaving the presentation cancels a Bluetooth picker that resolves late", async ({
  page,
}) => {
  await page.evaluate(() => {
    const bluetooth = navigator.bluetooth!;
    const requestDevice = bluetooth.requestDevice.bind(bluetooth);
    const w = window as any;
    w.__gattConnections = 0;
    bluetooth.requestDevice = async (options) => {
      const device = await requestDevice(options);
      const gatt = device.gatt!;
      const connect = gatt.connect.bind(gatt);
      gatt.connect = () => {
        w.__gattConnections++;
        return connect();
      };
      await new Promise<void>((resolve) => {
        w.__finishWatchPicker = resolve;
      });
      bluetooth.requestDevice = requestDevice;
      return device;
    };
  });
  await page.getByRole("button", { name: "Connect to Sprout" }).click();
  await expect
    .poll(() => page.evaluate(() => typeof (window as any).__finishWatchPicker))
    .toBe("function");
  await page.keyboard.press("p");
  await page.getByRole("link", { name: "Caregiver dashboard" }).click();
  await expect(stage(page)).toHaveCount(0);
  const connections = await page.evaluate(async () => {
    const w = window as any;
    w.__finishWatchPicker();
    await new Promise((resolve) => setTimeout(resolve, 0));
    return w.__gattConnections;
  });
  expect(connections).toBe(0);
  await page.goBack();
  await connect(page);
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
  await expect(stage(page)).toHaveAttribute("data-slide", "company-ready");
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
  await goto(page, "place-story-garden");
  await ready(page);
  expect(await page.evaluate(() => (window as any).__watch.last[13])).toBe(1);
  await page.screenshot({
    path: "../review/watch-paired-garden.png",
    fullPage: true,
    animations: "disabled",
  });
  await next(page);
  await expect(stage(page)).toHaveAttribute(
    "data-slide",
    "direction-story-garden",
  );
  await ready(page);
  expect(await page.evaluate(() => (window as any).__watch.last[13])).toBe(1);
  await next(page);
  await expect(stage(page)).toHaveAttribute("data-slide", "place-story-bakery");
  await next(page);
  await expect(stage(page)).toHaveAttribute("data-slide", "direction-story-bakery");
  await ready(page);
  expect(await page.evaluate(() => (window as any).__watch.last[13])).toBe(2);
  await next(page);
  await next(page);
  await next(page);
  await expect(stage(page)).toHaveAttribute("data-slide", "closing");
  await page.keyboard.press("p");
  await expect(
    page.getByRole("button", { name: "Reset Presentation", exact: true }),
  ).toBeDisabled();
  await page
    .getByRole("button", { name: "Help received — resolve SOS", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", {
      name: "Caregiver confirms — resolve SOS",
      exact: true,
    })
    .click();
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
    .getByRole("button", { name: "Connect presentation watch", exact: true })
    .click();
  await expect(
    page.getByText(
      "This watch needs the presentation firmware update before it can synchronize.",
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
    .getByRole("button", { name: "Connect to Sprout", exact: true })
    .click();
  await expect(
    page.getByText(
      "The watch needs the matching SD card files. Install the watch files and restart it.",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(page.locator(".watch-mirror")).toHaveCount(0);
});

test("the timed handoff waits for a late display acknowledgment and then continues once", async ({
  page,
}) => {
  await connect(page);
  await goto(page, "sos");
  await expect(stage(page)).toHaveAttribute("data-slide", "sos");
  await expect(
    page.getByRole("button", { name: "Next slide", exact: true }),
  ).toBeDisabled();
  await page.keyboard.press("p");
  await expect(page.getByRole("complementary", { name: "Presenter controls" })).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => (window as any).__watch.last[15] & 64))
    .toBe(64);
  await expect(page.locator(".story-page")).toHaveAttribute(
    "data-watch-status",
    "ready",
  );
  await page.evaluate(() => ((window as any).__dropWatchAck = true));
  await page.keyboard.press("p");
  await page.waitForTimeout(3200);
  await expect(stage(page)).toHaveAttribute("data-slide", "sos");
  await page.evaluate(() => {
    (window as any).__dropWatchAck = false;
    (window as any).__watch.ack();
  });
  await expect(stage(page)).toHaveAttribute("data-slide", "place-story-garden");
  await ready(page);
});

test("pairing preserves an SOS already active on the watch", async ({
  page,
}) => {
  await installWatchHarness(page, { activeSos: true });
  await page.reload();
  await page.keyboard.press("p");
  await page
    .getByRole("button", { name: "Connect presentation watch", exact: true })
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
