import { test, expect } from "@playwright/test";

test("script mode walks the stage script with Next only", async ({ page }) => {
  await page.goto("/#/script");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("What she saw. What Sam saw.");
  await expect(page.getByText("1 / 9")).toBeVisible();
  const next = page.getByRole("button", { name: "Next" });
  await next.click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("A photo of her son.");
  await next.click();
  await expect(page.getByText("Are you okay?")).toBeVisible();
  await expect(page.getByText("Mum may be lost")).toBeVisible();
  for (let i = 0; i < 6; i++) await page.keyboard.press("ArrowRight");
  await expect(page.getByText("9 / 9")).toBeVisible();
  await expect(page.getByText("Mum is home")).toBeVisible();
  // SOS stays on every watch screen.
  await expect(page.getByLabel("SOS, hold for 3 seconds")).toBeVisible();
  await page.getByRole("button", { name: "Start again" }).click();
  await expect(page.getByText("1 / 9")).toBeVisible();
});
