import { test, expect } from "@playwright/test";
import { installFakeSpeech, sayToMomo } from "./helpers/fakeSpeech";

test.beforeEach(async ({ page }) => {
  await installFakeSpeech(page);
  await page.goto("/#/together");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
});

const wearer = (page: import("@playwright/test").Page) =>
  page.getByRole("region", { name: "A familiar friend.", exact: true });
const caregiver = (page: import("@playwright/test").Page) =>
  page.getByRole("region", { name: "A little closer.", exact: true });

test("home screen offers four large actions plus SOS", async ({ page }) => {
  const w = wearer(page);
  for (const name of ["Help me home", "Call family", "Let's talk"])
    await expect(w.getByRole("button", { name, exact: true })).toBeVisible();
  await expect(
    w.getByRole("button", { name: "Game", exact: true }),
  ).toBeVisible();
  await expect(
    w.getByRole("button", { name: "SOS Hold for 3 seconds", exact: true }),
  ).toBeVisible();
  await w.getByRole("button", { name: "Let's talk", exact: true }).click();
  // Talk listens by itself (no typing): the wearer just asks.
  await sayToMomo(page, "Who is my family?");
  await expect(
    w.getByText("Call Jamie Chen anytime.", { exact: true }),
  ).toBeVisible();
});

test("demo moments drive both devices and SOS disables unsafe moments", async ({
  page,
}) => {
  const bar = page.getByRole("toolbar", { name: "Demo moments" });
  await bar.getByRole("button", { name: "Wanders off route" }).click();
  await expect(
    caregiver(page).getByText("Needs attention", { exact: true }),
  ).toBeVisible();
  await expect(caregiver(page).getByText("Route deviation")).toBeVisible();
  await expect(
    wearer(page).getByText("I'm here with you.", { exact: true }),
  ).toBeVisible();

  await bar.getByRole("button", { name: "Low battery" }).click();
  await expect(
    caregiver(page).getByText(/Battery is low \(12%\)/),
  ).toBeVisible();

  await bar.getByRole("button", { name: "SOS", exact: true }).click();
  await expect(
    wearer(page).getByText("Help is coming. · Demo", { exact: true }),
  ).toBeVisible();
  await expect(bar.getByRole("button", { name: "Walk home" })).toBeDisabled();
  await expect(bar.getByRole("button", { name: "Reset demo" })).toBeDisabled();
  await expect(
    caregiver(page).getByText("Urgent", { exact: true }),
  ).toBeVisible();
  await caregiver(page)
    .getByRole("button", { name: "Acknowledge SOS alert", exact: true })
    .click();
  await expect(
    caregiver(page).getByText(/acknowledgment recorded/i),
  ).toBeVisible();
  await expect(
    wearer(page).getByText("Help is coming. · Demo", { exact: true }),
  ).toBeVisible();
});

test("guided walk shows stop progress and ends on a welcome-home screen", async ({
  page,
}) => {
  const w = wearer(page);
  await w.getByRole("button", { name: "Help me home", exact: true }).click();
  await expect(w.getByRole("img", { name: "Stop 1 of 4" })).toBeVisible();
  for (let i = 0; i < 4; i++)
    await w.getByRole("button", { name: "I see it", exact: true }).click();
  await expect(w.getByText("Welcome home.", { exact: true })).toBeVisible();
  await w.getByRole("button", { name: "Back", exact: true }).click();
  await expect(
    w.getByRole("button", { name: "Help me home", exact: true }),
  ).toBeVisible();
});

test("language switch renders Indonesian and persists, English restores names", async ({
  page,
}) => {
  await page.getByRole("button", { name: "ID", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "id");
  // Region names are translated too, so locate the watch structurally here.
  const w = page.locator(".watch-area").first();
  await expect(
    w.getByRole("button", { name: "Bantu saya pulang", exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    w.getByRole("button", { name: "Bantu saya pulang", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "EN", exact: true }).click();
  await expect(
    w.getByRole("button", { name: "Help me home", exact: true }),
  ).toBeVisible();
});

test("mobile stacks devices and wraps demo moments without horizontal scroll", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await expect(
    page.getByRole("toolbar", { name: "Demo moments" }).getByRole("button", {
      name: "Takes it off",
    }),
  ).toBeVisible();
});

test("landing and guided story link to the live side-by-side stage", async ({
  page,
}) => {
  await page.goto("/#/overview");
  await page
    .getByRole("link", { name: /Explore demo/ })
    .first()
    .click();
  await expect(page).toHaveURL(/#\/together$/);
  await expect(
    page.getByRole("toolbar", { name: "Demo moments" }),
  ).toBeVisible();
  await page.goto("/#/guided");
  await expect(page.locator(".guided-devices .care-phone")).toBeVisible();
  await page
    .getByRole("link", { name: "Open side-by-side stage", exact: true })
    .click();
  await expect(page).toHaveURL(/#\/together$/);
});

test("dashboard banner turns amber with a direct action, demo page offers quick moments", async ({
  page,
}) => {
  await page.goto("/#/demo");
  await page
    .getByRole("toolbar", { name: "Demo moments" })
    .getByRole("button", { name: "Wanders off route" })
    .click();
  await page.goto("/#/caregiver");
  await expect(page.locator(".welcome-banner.tone-attention")).toBeVisible();
  await page.getByRole("link", { name: /Review alerts/ }).click();
  await expect(page).toHaveURL(/#\/caregiver\/alerts$/);
});
