import { test, expect, type Page } from "@playwright/test";
import { installVoiceHarness } from "./helpers/voiceHarness";
const stage = (p: Page) => p.locator(".journey-stage");
const watch = (p: Page) => p.locator(".voice-watch");
const said = (p: Page) => p.locator(".voice-watch .sr-only");
test.beforeEach(async ({ page }) => {
  await installVoiceHarness(page);
  await page.goto("/#/story");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(stage(page)).toHaveAttribute("data-slide", "promise");
});
async function to(p: Page, id: string) {
  for (let i = 0; i < 15; i++) {
    if ((await stage(p).getAttribute("data-slide")) === id) return;
    await p.keyboard.press("Space");
  }
  await expect(stage(p)).toHaveAttribute("data-slide", id);
}
test("the four scenes of the stage script play in order with Momo's lines and the Guide Home route", async ({
  page,
}) => {
  await to(page, "walk");
  await expect(
    page.getByRole("heading", { name: "The usual walk." }),
  ).toBeVisible();
  await expect(said(page)).toHaveText("");
  await to(page, "notice");
  await expect(watch(page)).toHaveAttribute("data-phase", "check-in");
  await expect(said(page)).toHaveText("Are you okay?");
  await to(page, "offer");
  await expect(said(page)).toHaveText(
    "It's almost dinner time. Would you like help getting home?",
  );
  await to(page, "gate");
  await expect(said(page)).toHaveText("Walk to the blue gate, then turn left.");
  await expect(page.locator(".voice-watch-photo")).toHaveClass(/is-present/);
  await to(page, "call");
  await expect(
    page.getByRole("heading", { name: "A health emergency." }),
  ).toBeVisible();
  await expect(page.locator(".voice-watch-photo")).not.toHaveClass(
    /is-present/,
  );
  const call = page.locator(".journey-call-card");
  await expect(call).toContainText("Calling Sam…");
  await expect(call).toContainText("On a call with Sam", { timeout: 7000 });
  await expect(page.locator(".voice-watch-call")).toContainText("Sam");
  await to(page, "police");
  await expect(call).toContainText("Sam is calling the police");
  await expect(said(page)).toHaveText(
    "Sam is calling the police for you. Stay by the blue gate. Help is coming.",
  );
  await expect(page.locator(".voice-watch-call img")).toBeVisible();
  await to(page, "home");
  await expect(said(page)).toHaveText("");
  await to(page, "closing");
  const core = await page.evaluate(async () => {
    const { useStore } = await import("/src/store.ts");
    const s = useStore.getState();
    return {
      incident: s.incident,
      mode: s.mode,
      alerts: s.alerts.map((a) => a.title),
    };
  });
  expect(core.incident).toBeNull();
  expect(core.mode).toBe("NORMAL");
  expect(core.alerts.some((t) => t.includes("Mum may be lost"))).toBe(true);
  expect(core.alerts.some((t) => t.includes("Police called"))).toBe(true);
});
test("presenter notes carry the actors' lines for each cue", async ({
  page,
}) => {
  await to(page, "offer");
  await page.keyboard.press("p");
  await expect(page.locator(".journey-actor")).toContainText(
    "After Momo, she says: “Yes, please. Take me home, Momo.”",
  );
});
test("a real SOS hold during the script blocks Next until the caregiver resolves it", async ({
  page,
}) => {
  await page.clock.install();
  await to(page, "gate");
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
});
