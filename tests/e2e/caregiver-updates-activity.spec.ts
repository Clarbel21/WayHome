import { test, expect, type Page } from "@playwright/test";
import { installFakeSpeech, sayToMomo } from "./helpers/fakeSpeech";

// Every wearer action reaches the caregiver's Updates once, with game rounds
// grouped. The logger lives in src/activity/ and installs from src/main.tsx.

const watch = (page: Page) => page.locator(".watch-area .watch").first();
const phone = (page: Page) => page.locator(".care-phone.cpui").first();

async function fresh(page: Page) {
  await page.goto("/#/together");
  await page.evaluate(() => {
    localStorage.removeItem("wayhome-v1");
    sessionStorage.clear();
  });
  await page.reload();
  await watch(page).waitFor();
  await phone(page).getByRole("button", { name: "Updates", exact: true }).click();
}

test("the four main tiles each add one Updates line", async ({ page }) => {
  await fresh(page);
  await watch(page).getByRole("button", { name: "Call family", exact: true }).click();
  await expect(phone(page).getByText("Opened Call", { exact: true })).toBeVisible();
  await expect(
    phone(page).locator(".cph-updates li").filter({ hasText: "Opened Call" }),
  ).toHaveCount(1);

  await fresh(page);
  await watch(page).getByRole("button", { name: "Let's talk", exact: true }).click();
  await expect(
    phone(page).getByText("Started a Talk chat", { exact: true }),
  ).toBeVisible();

  await fresh(page);
  await watch(page).getByRole("button", { name: "Game", exact: true }).click();
  await expect(phone(page).getByText("Opened Game", { exact: true })).toBeVisible();
});

test("a whole game session becomes one grouped Updates line", async ({ page }) => {
  await fresh(page);
  await watch(page).getByRole("button", { name: "Game", exact: true }).click();
  await watch(page).getByRole("button", { name: "Happy places", exact: true }).click();
  for (let round = 0; round < 4; round++) {
    await watch(page).locator(".wos-game-choice").first().click();
    await watch(page).locator(".wos-game-next").click();
  }
  await watch(page).locator(".wos-game-done .wos-game-back").click();

  const grouped = phone(page)
    .locator(".cph-updates li")
    .filter({ hasText: /^Played Happy places: \d of 4 right/ });
  await expect(grouped).toHaveCount(1);
  await expect(grouped).toContainText(/right/);
  await expect(
    phone(page).locator(".cph-updates li").filter({ hasText: /Round \d of 4/ }),
  ).toHaveCount(0);
});

test("a Talk utterance reaches Updates and check-in help is recorded", async ({
  page,
}) => {
  await installFakeSpeech(page);
  await fresh(page);
  await watch(page).getByRole("button", { name: "Let's talk", exact: true }).click();
  await sayToMomo(page, "Where am I?");
  await expect(
    phone(page).getByText('Talk: “Where am I?”', { exact: true }),
  ).toBeVisible();

  await page.goto("/#/demo");
  await page
    .getByRole("button", { name: "Start feeling check-in", exact: true })
    .click();
  await page.goto("/#/together");
  await phone(page)
    .getByRole("button", { name: "Updates", exact: true })
    .click();
  await watch(page).getByRole("button", { name: "Help me", exact: true }).click();
  await expect(
    phone(page).getByText("Asked for help after the check-in", { exact: true }),
  ).toBeVisible();
});

test("Updates groups by time and marks urgent lines", async ({ page }) => {
  await fresh(page);
  await page
    .locator(".stage-toolbar")
    .getByRole("button", { name: "SOS", exact: true })
    .click();
  await expect(
    phone(page).getByRole("heading", { name: "Just now", exact: true }),
  ).toBeVisible();
  const sos = phone(page)
    .locator(".cph-updates li.urgent")
    .filter({ hasText: "Simulated SOS" });
  await expect(sos).toBeVisible();
  await expect(sos.getByText("Urgent", { exact: true })).toBeVisible();
});
