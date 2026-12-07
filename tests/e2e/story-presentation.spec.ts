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
test("Space traverses product slides before starting companionship and nothing auto-advances", async ({
  page,
}) => {
  await page.clock.install();
  await forward(page, 2);
  await expect(slide(page)).toHaveAttribute("data-slide", "innovation");
  await page.clock.runFor(60000);
  await expect(slide(page)).toHaveAttribute("data-slide", "innovation");
  await forward(page, 1);
  await expect(slide(page)).toHaveAttribute("data-slide", "company-ready");
  await forward(page, 1);
  await expect(page.locator(".voice-watch")).toHaveAttribute(
    "data-phase",
    "chat",
  );
  expect(await page.evaluate(() => (window as any).__micStarts || 0)).toBe(0);
});
test("the website surfaces route review and explains the next three scenario cues", async ({
  page,
}) => {
  const next = page.getByRole("button", { name: "Next slide", exact: true });
  await next.click();
  await next.click();
  await page.getByRole("button", { name: "Review demo route", exact: true }).click();
  await expect(page.getByText("Review the three photo landmarks", { exact: true })).toBeFocused();
  for (const place of ["Community garden", "Neighborhood bakery", "Home"])
    await page.getByLabel(`Approve ${place} for navigation`, { exact: true }).check();
  await page.getByRole("button", { name: "Close presenter settings", exact: true }).click();
  await expect(page.getByRole("button", { name: "Review demo route", exact: true })).toHaveCount(0);
  await next.click();
  await expect(page.getByText("Next starts the conversation.", { exact: true })).toBeVisible();
  await next.click();
  await next.click();
  await expect(page.getByText("Next shows the automatic safe-zone alert.", { exact: true })).toBeVisible();
  await next.click();
  await expect(page.getByText("Next shows the automatic movement check-in.", { exact: true })).toBeVisible();
  await next.click();
  await expect(page.getByText("Next stages the three-second SOS hold.", { exact: true })).toBeVisible();
  await next.click();
  await expect(next).toBeDisabled();
  await expect(slide(page)).toHaveAttribute("data-slide", "place-story-garden");
  await expect(page.getByText("Next confirms she sees this place.", { exact: true })).toBeVisible();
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
test("P opens operator tools while the audience view stays short; route selection locks after starting", async ({
  page,
}) => {
  await page.keyboard.press("p");
  await expect(
    page.getByRole("complementary", { name: "Presenter controls" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Close presenter settings", exact: true })
    .click();
  await forward(page, 1);
  await page.keyboard.press("p");
  await page
    .getByText("Review the fictional church route", { exact: true })
    .click();
  await expect(
    page.getByRole("button", {
      name: "Use existing familiar route",
      exact: true,
    }),
  ).toBeDisabled();
});
test("Back only reviews slides and does not rewind a watch interaction", async ({
  page,
}) => {
  await forward(page, 4);
  const line = await page.locator(".voice-watch .sr-only").textContent();
  await page.keyboard.press("ArrowLeft");
  await expect(slide(page)).toHaveAttribute("data-slide", "company-ready");
  await forward(page, 1);
  expect(await page.locator(".voice-watch .sr-only").textContent()).toBe(line);
});
test("returning from the dashboard starts a fresh deck with working cues", async ({
  page,
}) => {
  await forward(page, 4);
  await expect(slide(page)).toHaveAttribute("data-slide", "hello");
  await page.keyboard.press("p");
  await page.getByRole("link", { name: "Caregiver dashboard" }).click();
  await expect(page).toHaveURL(/#\/caregiver$/);
  await expect(slide(page)).toHaveCount(0);
  await page.goBack();
  await expect(slide(page)).toHaveAttribute("data-slide", "promise");
  await forward(page, 5);
  await expect(slide(page)).toHaveAttribute("data-slide", "conversation");
  await expect(page.locator(".voice-watch")).toHaveAttribute(
    "data-phase",
    "chat",
  );
});
test("returning to the presentation preserves an active SOS", async ({ page }) => {
  await page.clock.install();
  await forward(page, 8);
  await expect(slide(page)).toHaveAttribute("data-slide", "sos");
  await page.keyboard.press("p");
  await page.getByRole("link", { name: "Caregiver dashboard" }).click();
  await expect(page).toHaveURL(/#\/caregiver$/);
  await expect(slide(page)).toHaveCount(0);
  await page.goBack();
  await expect(slide(page)).toHaveAttribute("data-slide", "promise");
  await expect(
    page.getByRole("heading", { name: "Support comes first." }),
  ).toBeVisible();
  const next = page.getByRole("button", { name: "Next slide" });
  await expect(next).toBeDisabled();
  await page.getByRole("button", { name: "Open caregiver review" }).click();
  await expect(
    page.getByRole("button", { name: "Help received — resolve SOS" }),
  ).toBeVisible();
});
test("arrow keys work with a header button focused and Space still activates it", async ({
  page,
}) => {
  const necklace = page.getByRole("button", { name: "Necklace", exact: true });
  await necklace.focus();
  await page.keyboard.press("ArrowRight");
  await expect(slide(page)).toHaveAttribute("data-slide", "approach");
  await page.keyboard.press("ArrowLeft");
  await expect(slide(page)).toHaveAttribute("data-slide", "promise");
  await page.keyboard.press("Space");
  await expect(necklace).toHaveAttribute("aria-pressed", "true");
  await expect(slide(page)).toHaveAttribute("data-slide", "promise");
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

for (const id of [
  "approach",
  "innovation",
  "company-ready",
  "walk",
  "question",
]) {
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
