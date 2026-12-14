import { expect, type Page } from "@playwright/test";
export async function reviewPhotos(page: Page) {
  await page
    .getByRole("button", { name: "Presenter settings", exact: true })
    .click();
  for (const name of ["Community garden", "Neighborhood bakery", "Home"])
    await page
      .getByLabel(`Approve ${name} for navigation`, { exact: true })
      .check();
  await page
    .getByRole("button", { name: "Close presenter settings", exact: true })
    .click();
}
export async function goToSlide(page: Page, id: string) {
  for (let i = 0; i < 35; i++) {
    const current = await page
      .locator(".journey-stage")
      .getAttribute("data-slide");
    if (current === id) return;
    if (current === "sos") await page.clock.runFor(3050);
    else await page.getByRole("button", { name: "Next slide", exact: true }).click();
  }
  await expect(page.locator(".journey-stage")).toHaveAttribute(
    "data-slide",
    id,
  );
}
