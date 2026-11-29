import { test, expect, type BrowserContext, type Page } from "@playwright/test";

// Caregiver-phone first-run setup: five calm screens, seen once, reopenable
// from Care tools. Watch changes are limited to names already in the store.

const watchOf = (page: Page) => page.locator(".watch-area .watch").first();
const phoneOf = (page: Page) => page.locator(".care-phone").first();

async function openFirstRun(page: Page, context: BrowserContext) {
  await page.goto("/#/companion");
  await context.clearCookies();
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  await page.reload();
  await expect(phoneOf(page).locator(".cph-setup")).toBeVisible();
}

async function expectSetupShape(page: Page) {
  const phone = phoneOf(page);
  await expect(phone.locator(".cph-setup-dots span")).toHaveCount(5);
  await expect(phone.locator(".cph-setup-card h4")).toHaveCount(1);
  await expect(phone.getByRole("button", { name: "Skip", exact: true })).toBeVisible();
  // The phone is a scaled screenshot: compare in its 274px design space.
  const zoom = Number(
    await phone.evaluate((el) =>
      getComputedStyle(el).getPropertyValue("--phone-zoom").trim(),
    ),
  ) || 1;
  for (const height of await phone
    .locator(".cph-setup-actions button")
    .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height)))
    expect(height / zoom).toBeGreaterThanOrEqual(44);
  const pageOverflow = await page.evaluate(
    () => document.documentElement.scrollHeight - window.innerHeight,
  );
  expect(pageOverflow).toBeLessThanOrEqual(2);
}

test("first run sets names and family, then the watch uses them", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openFirstRun(page, context);
  const phone = phoneOf(page);

  await expectSetupShape(page);
  await phone.getByRole("textbox", { name: "Wearer's name" }).fill("Amina Rahman");
  await phone.getByRole("button", { name: /^Next/ }).click();

  await expectSetupShape(page);
  await expect(phone.getByRole("textbox", { name: "Companion name" })).toHaveValue(
    "Momo",
  );
  await phone.getByRole("button", { name: /^Next/ }).click();

  await expectSetupShape(page);
  const sam = phone.getByRole("button", { name: /Sam/ });
  await expect(sam).toHaveAttribute("aria-pressed", "true");
  await sam.click();
  await expect(sam).toHaveAttribute("aria-pressed", "false");
  await phone.getByRole("button", { name: /^Next/ }).click();

  await expectSetupShape(page);
  await expect(phone.locator(".cph-setup-home")).toContainText("Home");
  await phone.locator(".cph-setup-zone input[type=range]").fill("500");
  await expect(phone.locator(".cph-setup-zone .zone-radius")).toContainText(
    "500 m",
  );
  await phone.getByRole("button", { name: /^Next/ }).click();

  await expectSetupShape(page);
  await expect(phone.locator(".cph-setup-done")).toContainText("All set");
  await phone.getByRole("button", { name: /^All set/ }).click();
  await expect(phone.locator(".cph-hero")).toBeVisible();
  await expect(phone.locator(".cph-setup")).toHaveCount(0);

  await page.reload();
  await expect(phone.locator(".cph-setup")).toHaveCount(0);
  await expect(watchOf(page).locator(".wos-hello")).toContainText(
    "Hi Amina! I'm Momo.",
  );

  await watchOf(page)
    .getByRole("button", { name: "Call family", exact: true })
    .click();
  const faces = watchOf(page).locator(".wos-call-face");
  await expect(faces).toHaveCount(2);
  await expect(faces.nth(0)).toContainText("Jamie");
  await expect(faces.nth(1)).toContainText("Mei");
  for (const height of await faces.evaluateAll((els) =>
    els.map((el) => el.getBoundingClientRect().height),
  ))
    expect(height).toBeGreaterThanOrEqual(44);
});

test("Care tools can reopen setup and Skip never rewrites saved values", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 880, height: 700 });
  await openFirstRun(page, context);
  const phone = phoneOf(page);

  await phone.getByRole("textbox", { name: "Wearer's name" }).fill("Amina");
  await phone.getByRole("button", { name: /^Next/ }).click();
  await phone.getByRole("textbox", { name: "Companion name" }).fill("Momo");
  await phone.getByRole("button", { name: /^Next/ }).click();
  await phone.getByRole("button", { name: /^Next/ }).click();
  await phone.getByRole("button", { name: /^Next/ }).click();
  await phone.getByRole("button", { name: /^All set/ }).click();

  await phone.getByRole("button", { name: "Care tools", exact: true }).click();
  await phone
    .locator(".phone-tool-list")
    .getByRole("button", { name: /Setup & family/ })
    .click();
  await expect(phone.locator(".cph-setup")).toBeVisible();
  await expect(phone.getByRole("textbox", { name: "Wearer's name" })).toHaveValue(
    "Amina",
  );

  for (let i = 0; i < 5; i++) {
    await expectSetupShape(page);
    await phone.getByRole("button", { name: "Skip", exact: true }).click();
  }
  await expect(phone.locator(".cph-setup")).toHaveCount(0);
  await expect(phone.getByRole("heading", { name: "Your care tools" })).toBeVisible();
  await expect(watchOf(page).locator(".wos-hello")).toContainText("Amina");
});
