import { test, expect } from "@playwright/test";
test.beforeEach(async ({ page }) => {
  await page.goto("/#/together?disorientation=demo");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
});
test("Scene 2 explains the score and asks the existing inside-zone check-in", async ({
  page,
}) => {
  await page.clock.install();
  const panel = page.getByRole("region", { name: "Disorientation support" });
  await panel.getByText("Presentation controls", { exact: true }).click();
  await panel
    .getByRole("button", { name: "Play Scene 2", exact: true })
    .click();
  await page.clock.runFor(14_100);
  await expect(
    panel.getByRole("heading", { name: "Possible disorientation" }),
  ).toBeVisible();
  await expect(
    panel.getByRole("meter", { name: "Concern index" }),
  ).toHaveAttribute("value", "85");
  await expect(
    page
      .locator(".watch-area")
      .first()
      .getByText("How are you feeling?", { exact: true }),
  ).toBeVisible();
  await page
    .locator(".watch-area")
    .first()
    .getByRole("button", { name: "I'm okay", exact: true })
    .click();
  await expect(panel.getByRole("status").first()).toContainText(
    "Wearer answered: I'm okay",
  );
  await page.reload();
  await expect(panel.getByRole("status").first()).toContainText(
    "Wearer answered: I'm okay",
  );
  await expect(panel.getByRole("meter")).toHaveCount(0);
});
test("ordinary rest does not produce a disorientation alert", async ({
  page,
}) => {
  await page.clock.install();
  const panel = page.getByRole("region", { name: "Disorientation support" });
  await panel.getByText("Presentation controls", { exact: true }).click();
  await panel
    .getByRole("button", { name: "A pause to rest", exact: true })
    .click();
  await page.clock.runFor(16_100);
  await expect(
    panel.getByRole("heading", { name: "Orientation support" }),
  ).toBeVisible();
  const saved = await page.evaluate(async () => {
    const { useStore } = await import("/src/store.ts");
    return useStore.getState();
  });
  expect(saved.mode).toBe("NORMAL");
  expect(
    saved.alerts.some((a: { title: string }) =>
      a.title.includes("Possible disorientation"),
    ),
  ).toBe(false);
});
test("a caregiver tab receives the episode summary and the wearer answer", async ({
  page,
  context,
}) => {
  const caregiver = await context.newPage();
  await caregiver.goto("/#/together");
  const panel = page.getByRole("region", { name: "Disorientation support" });
  await panel.getByText("Presentation controls", { exact: true }).click();
  await panel
    .getByRole("button", { name: "Check-in cue", exact: true })
    .click();
  const remote = caregiver.getByRole("region", {
    name: "Disorientation support",
  });
  await expect(
    remote.getByRole("heading", { name: "Possible disorientation" }),
  ).toBeVisible();
  await page
    .locator(".watch-area")
    .first()
    .getByRole("button", { name: "I'm okay", exact: true })
    .click();
  await expect(remote.getByRole("status")).toContainText(
    "Wearer answered: I'm okay",
  );
});
test("incoming detection cannot replace SOS", async ({ page }) => {
  await page.evaluate(async () => {
    const { useStore } = await import("/src/store.ts");
    const { handleDisorientation } =
      await import("/src/disorientation/index.ts");
    useStore.getState().event("SOS");
    handleDisorientation(1);
  });
  await expect(
    page.getByRole("region", { name: "Disorientation support" }),
  ).toHaveCount(0);
  await expect(
    page
      .locator(".watch-area")
      .first()
      .getByText("Help is coming. · Demo", { exact: true }),
  ).toBeVisible();
});

for (const width of [390, 320]) {
  test(`the detection card fits the phone at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const panel = page.getByRole("region", { name: "Disorientation support" });
    await panel.getByText("Presentation controls", { exact: true }).click();
    await panel
      .getByRole("button", { name: "Check-in cue", exact: true })
      .click();
    await expect(
      panel.getByRole("heading", { name: "Possible disorientation" }),
    ).toBeVisible();
    expect(
      await panel.evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThanOrEqual(2);
    await expect(
      page
        .locator(".watch-area")
        .first()
        .getByRole("button", { name: "SOS Hold for 3 seconds", exact: true }),
    ).toBeVisible();
  });
}
