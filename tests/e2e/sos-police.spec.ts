import { expect, test, type Page } from "@playwright/test";

async function holdAgain(page: Page) {
  await page.locator(".watch-area").first()
    .getByRole("button", { name: "SOS Hold for 3 seconds" }).focus();
  await page.keyboard.down("Space");
  await page.clock.fastForward(3050);
  await page.keyboard.up("Space");
}

async function holdSos(page: Page) {
  await page.goto("/#/together");
  const watch = page.locator(".watch-area").first();
  const phone = page.locator(".care-phone").first();
  await watch.getByRole("button", { name: /SOS Hold for 3 seconds/ }).focus();
  await page.keyboard.down("Space");
  await page.waitForTimeout(3400);
  await page.keyboard.up("Space");
  await expect(watch.getByText("Help is coming. · Demo", { exact: true })).toBeVisible();
  return { watch, phone };
}

test("SOS offers the nearest demo station and records a simulated call", async ({ page }) => {
  const { watch, phone } = await holdSos(page);
  await expect(phone.getByText("Call the police?", { exact: true })).toBeVisible();
  await expect(phone.getByText("Garden District Police Station")).toBeVisible();
  await expect(phone.getByText("98 m away · simulated")).toBeVisible();
  await phone.getByRole("button", { name: "Call police", exact: true }).click();
  await expect(phone.getByText("Calling Garden District Police Station · Demo, no real call")).toBeVisible();
  const policeComing = watch.getByText("Police are coming · Demo", {
    exact: true,
  });
  await expect(policeComing).toBeVisible();
  await expect(watch.locator(".wos-body")).toHaveText(
    /^Police are coming · Demo\s*Help is here$/,
  );
  await page.reload();
  await expect(policeComing).toBeVisible();
  await expect(
    watch.getByRole("button", { name: "SOS Hold for 3 seconds" }),
  ).toBeVisible();
  await phone.getByRole("button", { name: "Updates", exact: true }).click();
  await expect(phone.getByText("Simulated police notification · no police were contacted · Garden District Police Station")).toBeVisible();
});

test("Not now keeps the normal SOS card and remembers the decision", async ({ page }) => {
  const { watch, phone } = await holdSos(page);
  await phone.getByRole("button", { name: "Not now", exact: true }).click();
  await page.reload();
  await expect(phone.getByRole("heading", { name: "Simulated SOS" })).toBeVisible();
  await expect(phone.getByRole("button", { name: "Call police", exact: true })).toHaveCount(0);
  await expect(watch.getByText("Help is coming. · Demo", { exact: true })).toBeVisible();
  await phone.getByRole("button", { name: "Updates", exact: true }).click();
  await expect(phone.getByText(/Simulated police notification/)).toHaveCount(0);
});

test("three holds show a persistent countdown and +8 min reaches the demo police step", async ({ page }) => {
  await page.clock.install();
  await page.goto("/#/together");
  const phone = page.locator(".care-phone").first();
  const watch = page.locator(".watch-area").first();
  await holdAgain(page);
  await expect(phone.getByRole("timer")).toHaveCount(0);
  await holdAgain(page);
  await expect(phone.getByRole("timer")).toHaveCount(0);
  await holdAgain(page);
  const countdown = phone.getByRole("timer");
  await expect(countdown).toHaveText(/Police in 4:\d{2} unless you respond · Demo/);
  await page.reload();
  await expect(countdown).toBeVisible();
  await expect(watch.getByText("Help is coming. · Demo", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "+8 min", exact: true }).click();
  await expect(countdown).toHaveCount(0);
  await expect(phone.getByText(/Calling Garden District Police Station · Demo, no real call/)).toBeVisible();
  await expect(watch.getByText("Police are coming · Demo", { exact: true })).toBeVisible();
});

test("acknowledging stops the countdown and False alarm ends the SOS", async ({ page }) => {
  await page.clock.install();
  await page.goto("/#/together");
  const phone = page.locator(".care-phone").first();
  const watch = page.locator(".watch-area").first();
  await holdAgain(page);
  await holdAgain(page);
  await holdAgain(page);
  await expect(phone.getByRole("timer")).toBeVisible();
  await phone.getByRole("button", { name: "Acknowledge SOS alert" }).click();
  await expect(phone.getByRole("timer")).toHaveCount(0);
  await page.clock.fastForward(5 * 60_000);
  await expect(watch.getByText("Help is coming. · Demo", { exact: true })).toBeVisible();
  await phone.getByRole("button", { name: "False alarm", exact: true }).click();
  await expect(watch.getByText("Help is coming. · Demo", { exact: true })).toHaveCount(0);
  await phone.getByRole("button", { name: "Updates", exact: true }).click();
  await expect(phone.getByText("Caregiver marked SOS as a false alarm · Demo", { exact: true })).toBeVisible();
});

test("the deadline runs even when the caregiver phone is not visible", async ({ page }) => {
  await page.clock.install();
  await page.goto("/#/companion");
  const watch = page.locator(".watch-area").first();
  await holdAgain(page);
  await holdAgain(page);
  await holdAgain(page);
  await page.clock.fastForward(5 * 60_000);
  await expect(watch.getByText("Police are coming · Demo", { exact: true })).toBeVisible();
});
