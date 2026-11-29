import { expect, test } from "@playwright/test";

test("the presenter steps through the whole story across the watch and phone", async ({
  page,
}) => {
  await page.clock.install();
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/#/together");
  const watch = page.locator(".watch-area .watch").first();
  const phone = page.locator(".care-phone").first();
  const controls = page.getByRole("region", { name: "Presenter story" });
  const caption = page.locator(".presenter-caption");
  const next = controls.getByRole("button", { name: "Next", exact: true });
  const start = page.getByRole("button", { name: "Play the story" });
  const go = async (text: string) => {
    await next.click();
    await expect(caption).toHaveText(text);
  };

  await start.click();
  await expect(caption).toHaveText("Alex is home. Both devices are calm.");
  const captionFrame = await caption.boundingBox();
  const devicesFrame = await page.locator(".shared-devices").boundingBox();
  expect(captionFrame!.y + captionFrame!.height).toBeLessThanOrEqual(
    devicesFrame!.y,
  );
  await expect(
    watch.getByRole("button", { name: "Help me home" }),
  ).toBeVisible();
  await expect(phone.getByText("All calm", { exact: true })).toBeVisible();
  await go("The safe-zone check asks Alex whether to go home.");
  await page.clock.runFor(45_000);
  await expect(watch.getByText("Step 1 of 4", { exact: true })).toBeVisible();
  await expect(
    watch.getByRole("button", { name: "Yes, go home" }),
  ).toBeVisible();
  await expect(
    phone.getByRole("region", { name: "Escalation ladder", exact: true }),
  ).toBeVisible();

  await go("Alex accepts guidance toward the first familiar landmark.");
  await expect(
    watch.getByRole("img", { name: "Community garden" }),
  ).toBeVisible();
  await page.clock.runFor(1250);
  await go("Alex sees the first landmark and continues.");
  await expect(
    watch.getByRole("img", { name: "Neighborhood bakery" }),
  ).toBeVisible();
  await go("Alex sees the second landmark and continues.");
  await expect(watch.getByRole("img", { name: "Local library" })).toBeVisible();
  await go("Alex taps Not yet. Guidance waits.");
  await expect(watch.getByRole("button", { name: "See it now" })).toBeVisible();
  await expect(
    phone.getByText("Call the police station?", { exact: true }),
  ).toBeVisible();
  await page.clock.runFor(45_000);
  await expect(watch.getByRole("button", { name: "See it now" })).toBeVisible();

  await go("Alex spots the landmark and confirms it.");
  await expect(
    watch.getByRole("img", { name: "Home", exact: true }),
  ).toBeVisible();
  await page.clock.runFor(1250);
  await go("Alex arrives home and the safe-zone check closes.");
  await expect(watch.getByText("Welcome home.", { exact: true })).toBeVisible();
  await expect(phone.getByText("All calm", { exact: true })).toBeVisible();

  await go("Alex opens Call to choose someone familiar.");
  await expect(
    watch.getByRole("button", { name: "Call family: Sam" }),
  ).toBeVisible();
  await go("Alex chooses Sam. The caregiver phone rings.");
  await page.clock.fastForward(30_000);
  await expect(watch.getByText("Ringing…", { exact: true })).toBeVisible();
  await expect(
    phone.getByText("Alex is calling Sam", { exact: true }),
  ).toBeVisible();
  await go("The caregiver answers the simulated call.");
  await expect(
    watch.getByText("Sam replied · Demo", { exact: true }),
  ).toBeVisible();
  await next.click();
  await expect(
    controls.getByRole("button", { name: "Holding SOS…" }),
  ).toBeDisabled();
  await expect(
    watch.getByText("Help is coming. · Demo", { exact: true }),
  ).toHaveCount(0);
  await page.clock.fastForward(3100);
  await expect(caption).toHaveText(
    "A three-second hold sends a simulated SOS.",
  );
  await expect(
    phone.getByRole("heading", { name: "Simulated SOS" }),
  ).toBeVisible();
  await expect(
    watch.getByText("Help is coming. · Demo", { exact: true }),
  ).toBeVisible();
  await expect(
    phone.getByRole("button", { name: "Call police", exact: true }),
  ).toBeVisible();
  await go("The caregiver chooses Call police in the demo.");
  await expect(
    watch.getByText("Police are coming · Demo", { exact: true }),
  ).toBeVisible();
  await expect(
    phone.getByText(/Calling .* · Demo, no real call/),
  ).toBeVisible();
  await go("The simulated SOS is resolved and the demo is reset.");
  await expect(
    watch.getByRole("button", { name: "Help me home" }),
  ).toBeVisible();
  await expect(phone.getByText("All calm", { exact: true })).toBeVisible();
  await controls.getByRole("button", { name: "Exit story" }).click();
  await expect(start).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Walk out of safe zone" }),
  ).toBeEnabled();
});

test("exiting a story leaves a separately triggered SOS for caregiver review", async ({
  page,
}) => {
  await page.clock.install();
  await page.goto("/#/together");
  const watch = page.locator(".watch-area .watch").first();
  const controls = page.getByRole("region", { name: "Presenter story" });
  const start = page.getByRole("button", { name: "Play the story" });
  await start.click();
  await watch.getByRole("button", { name: "SOS Hold for 3 seconds" }).focus();
  await page.keyboard.down("Space");
  await page.clock.fastForward(3100);
  await page.keyboard.up("Space");
  const sos = watch.getByText("Help is coming. · Demo", { exact: true });
  await expect(sos).toBeVisible();
  await controls.getByRole("button", { name: "Next", exact: true }).click();
  await expect(controls.getByRole("alert")).toContainText("separate SOS");
  await controls.getByRole("button", { name: "Exit story" }).click();
  await expect(controls).toHaveCount(0);
  await expect(start).toBeDisabled();
  await expect(sos).toBeVisible();
});
