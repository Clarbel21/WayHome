import { test, expect, type Page } from "@playwright/test";
import { installVoiceHarness } from "./helpers/voiceHarness";
const slide = (p: Page) => p.locator(".journey-stage");
async function forward(p: Page, n: number) {
  for (let i = 0; i < n; i++) await p.keyboard.press("Space");
}
test.beforeEach(async ({ page }) => {
  await installVoiceHarness(page);
  await page.goto("/#/story");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.locator(".journey-stage")).toHaveAttribute(
    "data-slide",
    "promise",
  );
});
test("the audience starts with one clean path, an original live device and no rehearsal menus", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(
    page.getByRole("heading", { name: "A familiar feeling. Anywhere." }),
  ).toBeVisible();
  await expect(page.locator(".story-device button")).toHaveCount(1);
  await expect(page.locator(".voice-watch button")).toHaveCount(0);
  await expect(
    page.getByText("Scene 1 · Companionship", { exact: true }),
  ).toHaveCount(0);
  await expect(page.locator(".journey-presenter")).toHaveCount(0);
  await expect(
    page.locator(
      ".journey-product-points, .journey-observations, .journey-stage-hint",
    ),
  ).toHaveCount(0);
  const box = await page.locator(".story-device").boundingBox();
  expect(Math.abs(box!.x + box!.width / 2 - 720)).toBeLessThan(2);
  const stage = await slide(page).boundingBox();
  expect(stage!.y + stage!.height).toBeLessThanOrEqual(901);
  await page.screenshot({
    path: "../review/concise-opening-desktop.png",
    fullPage: true,
    animations: "disabled",
  });
});
test("Space traverses product slides before the usual walk and nothing auto-advances", async ({
  page,
}) => {
  await page.clock.install();
  await forward(page, 2);
  await expect(slide(page)).toHaveAttribute("data-slide", "innovation");
  await page.clock.runFor(60000);
  await expect(slide(page)).toHaveAttribute("data-slide", "innovation");
  await forward(page, 1);
  await expect(slide(page)).toHaveAttribute("data-slide", "walk");
  await forward(page, 1);
  await expect(page.locator(".voice-watch")).toHaveAttribute(
    "data-phase",
    "check-in",
  );
  expect(await page.evaluate(() => (window as any).__micStarts || 0)).toBe(0);
});
test("the website explains the next script cue without route setup", async ({
  page,
}) => {
  const next = page.getByRole("button", { name: "Next slide", exact: true });
  await next.click();
  await next.click();
  await expect(
    page.getByText("Next starts the usual walk.", { exact: true }),
  ).toBeVisible();
  await next.click();
  await expect(
    page.getByText("Next: the bracelet buzzes and Momo asks “Are you okay?”", {
      exact: true,
    }),
  ).toBeVisible();
  await next.click();
  await next.click();
  await expect(
    page.getByText("Next: Home opens and shows the garden.", { exact: true }),
  ).toBeVisible();
  await next.click();
  await expect(page.locator(".voice-watch-photo")).toHaveClass(/is-present/);
  const arrow = page.getByTestId("watch-direction-arrow");
  await expect(arrow).toHaveAttribute("data-turn", "straight");
  await next.click();
  await expect(arrow).toHaveAttribute("data-turn", "left");
  await expect(
    page.getByText("Next shows the blue gate and the direction.", {
      exact: true,
    }),
  ).toBeVisible();
  await next.click();
  await expect(slide(page)).toHaveAttribute("data-slide", "gate");
  await expect(page.locator(".voice-watch-photo")).toHaveClass(/is-present/);
  await expect(arrow).toHaveAttribute("data-turn", "left");
  await expect(next).toBeEnabled();
});
test("Watch and Necklace preserve the same state and actual attachment observations", async ({
  page,
}) => {
  await forward(page, 5);
  const before = await page.evaluate(async () => {
    const { useStore } = await import("/src/store.ts");
    const s = useStore.getState();
    return {
      mode: s.mode,
      attachment: s.attachment,
      wearInputs: s.wearInputs,
      alerts: s.alerts.length,
    };
  });
  await page.getByRole("button", { name: "Necklace", exact: true }).click();
  await expect(page.locator(".story-necklace-cord")).toBeVisible();
  const after = await page.evaluate(async () => {
    const { useStore } = await import("/src/store.ts");
    const s = useStore.getState();
    return {
      mode: s.mode,
      attachment: s.attachment,
      wearInputs: s.wearInputs,
      alerts: s.alerts.length,
    };
  });
  expect(after).toEqual(before);
});
test("P keeps route setup out of the fixed presentation", async ({ page }) => {
  await page.keyboard.press("p");
  await expect(
    page.getByRole("complementary", { name: "Presenter controls" }),
  ).toBeVisible();
  await expect(
    page.getByText("Review the three photo landmarks", { exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByText("Review the fictional church route", { exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByText("Use three-photo route", { exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Close presenter settings", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Review demo route", exact: true }),
  ).toHaveCount(0);
  await forward(page, 6);
  await expect(slide(page)).toHaveAttribute("data-slide", "garden");
});

test("Back only reviews slides and does not rewind a watch interaction", async ({
  page,
}) => {
  await forward(page, 5);
  const line = await page.locator(".voice-watch .sr-only").textContent();
  expect(line).toBe(
    "It's almost dinner time. Would you like help getting home?",
  );
  await page.keyboard.press("ArrowLeft");
  await expect(slide(page)).toHaveAttribute("data-slide", "notice");
  await forward(page, 1);
  expect(await page.locator(".voice-watch .sr-only").textContent()).toBe(line);
});
test("unexpected SOS takes priority, blocks next and cannot be restarted away", async ({
  page,
}) => {
  await page.clock.install();
  const side = page.locator(".story-side-sos");
  await side.focus();
  await page.keyboard.down("Space");
  await page.clock.runFor(3100);
  await page.keyboard.up("Space");
  await expect(
    page.getByRole("heading", { name: "Support comes first." }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Next slide", exact: true }),
  ).toBeDisabled();
  await page
    .getByRole("button", { name: "Presenter settings", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Reset Presentation", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", {
      name: "Help received — resolve SOS",
      exact: true,
    }),
  ).toBeVisible();
});
test("missing scene media retains a usable live presentation", async ({
  page,
}) => {
  await page.route("**/story/the-walk.png", (r) => r.abort());
  await page.reload();
  await forward(page, 5);
  await expect(
    page.getByText("Scene image unavailable", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Next slide", exact: true }),
  ).toBeEnabled();
});
for (const width of [390, 320])
  test(`the quiet audience and pendant fit at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await page.getByRole("button", { name: "Necklace", exact: true }).click();
    const screen = await page.locator(".story-screen-aperture").boundingBox();
    expect(screen!.x).toBeGreaterThanOrEqual(0);
    expect(screen!.x + screen!.width).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: `../review/concise-necklace-${width}.png`,
      fullPage: true,
      animations: "disabled",
    });
  });

for (const id of ["approach", "innovation", "walk", "notice", "call", "home"]) {
  test(`structured layout ${id} fits the projector`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    for (let i = 0; i < 15; i++) {
      if ((await slide(page).getAttribute("data-slide")) === id) break;
      await page.keyboard.press("Space");
    }
    await expect(slide(page)).toHaveAttribute("data-slide", id);
    await expect(page.locator(".story-photo")).toBeVisible();
    const photo = await page.locator(".story-photo").boundingBox();
    const device = await page.locator(".story-device").boundingBox();
    expect(photo!.x).toBe(0);
    expect(Math.abs(device!.x + device!.width / 2 - 720)).toBeLessThan(2);
    const title = await page.locator("h1").boundingBox();
    expect(title!.x).toBeGreaterThan(720);
    const copy = await page.locator(".journey-copy").boundingBox();
    expect(title!.x).toBeGreaterThan(0);
    expect(copy!.y + copy!.height).toBeLessThan(870);
    await page.screenshot({
      path: `../review/concise-${id}-desktop.png`,
      fullPage: true,
      animations: "disabled",
    });
  });
}

for (const address of ["/", "/#/"]) {
  test(`the published entry ${address} opens the presentation and retains the interactive prototype`, async ({
    page,
  }) => {
    await page.goto(address);
    await expect(page.locator(".journey-stage")).toHaveAttribute(
      "data-slide",
      "promise",
    );
    await expect(
      page.getByRole("heading", { name: "A familiar feeling. Anywhere." }),
    ).toBeVisible();
    await page.keyboard.press("p");
    await page
      .getByRole("link", { name: "Interactive prototype", exact: true })
      .click();
    await expect(page).toHaveURL(/#\/together$/);
    await expect(page.locator(".watch-area .watch").first()).toBeVisible();
  });
}
