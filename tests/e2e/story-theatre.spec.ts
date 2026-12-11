import { test, expect } from "@playwright/test";
import { installVoiceHarness } from "./helpers/voiceHarness";
import { goToSlide, reviewPhotos } from "./helpers/presentation";
test.beforeEach(async ({ page }) => {
  await installVoiceHarness(page);
  await page.goto("/#/story");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.locator(".journey-stage")).toHaveAttribute(
    "data-slide",
    "promise",
  );
  await page.clock.install();
});
test("three scenarios, beep then voice, timed caregiver response and three exact photo/arrival pairs", async ({
  page,
}) => {
  await reviewPhotos(page);
  await goToSlide(page, "company-ready");
  await expect(
    page.getByRole("heading", { name: "Casual Chatting." }),
  ).toBeVisible();
  await page.keyboard.press("Space");
  await expect(page.locator(".voice-watch .sr-only")).toContainText(
    "lovely to hear",
  );
  await page.keyboard.press("Space");
  await expect(page.locator(".voice-watch .sr-only")).toContainText(
    "in your familiar area",
  );
  await goToSlide(page, "walk");
  await expect(
    page.getByRole("heading", { name: "Leaving the Zone." }),
  ).toBeVisible();
  await page.clock.runFor(900);
  await expect(page.locator(".voice-watch .sr-only")).toContainText(
    "beyond your familiar area",
  );
  await page.clock.runFor(60000);
  await expect(page.locator(".journey-stage")).toHaveAttribute(
    "data-slide",
    "walk",
  );
  await goToSlide(page, "question");
  await expect(page.locator(".voice-watch .sr-only")).toContainText(
    "a change in your heartbeat",
  );
  await expect(page.locator(".voice-watch")).toHaveAttribute(
    "data-urgent",
    "false",
  );
  await page.keyboard.press("Space");
  await expect(page.locator(".journey-stage")).toHaveAttribute(
    "data-slide",
    "sos",
  );
  await expect(page.locator(".journey-call")).toContainText(
    "Simulated caregiver call requested",
  );
  await page.clock.runFor(2900);
  await expect(page.locator(".journey-stage")).toHaveAttribute(
    "data-slide",
    "sos",
  );
  await page.clock.runFor(200);
  await expect(page.locator(".journey-stage")).toHaveAttribute(
    "data-slide",
    "place-story-garden",
  );
  await expect(page.locator(".journey-call")).toContainText(
    "Simulated caregiver support connected",
  );
  await page.screenshot({
    path: "../review/concise-caregiver-desktop.png",
    fullPage: true,
    animations: "disabled",
  });
  const directions = {
    garden: "Go straight to the garden gate.",
    bakery: "Turn left toward the bakery.",
    home: "Go straight to the blue gate.",
  };
  for (const name of ["garden", "bakery", "home"] as const) {
    if (name !== "garden") await page.keyboard.press("Space");
    await expect(page.locator(".journey-stage")).toHaveAttribute(
      "data-slide",
      `place-story-${name}`,
    );
    const photo = page.locator(".voice-watch-photo img");
    await expect(photo).toHaveAttribute(
      "src",
      new RegExp(`story/landmarks/${name}-v1.png`),
    );
    await expect(page.locator(".voice-watch-photo")).toHaveClass(/is-present/);
    await page.screenshot({
      path: `../review/concise-${name}-desktop.png`,
      fullPage: true,
      animations: "disabled",
    });
    await page.keyboard.press("Space");
    await expect(page.locator(".voice-watch")).toHaveAttribute(
      "data-phase",
      "direction",
    );
    await expect(page.locator(".voice-watch .sr-only")).toHaveText(directions[name]);
    await expect(page.locator(".voice-watch-photo")).toHaveClass(/is-present/);
    await expect(photo).toHaveAttribute("src", new RegExp(`story/landmarks/${name}-v1.png`));
    await expect(page.getByRole("heading", { name: name === "bakery" ? "Turn left" : "Go straight", exact: true })).toBeVisible();
    await expect(page.getByText("Next confirms she has arrived at this place.")).toBeVisible();
    // The next explicit Space is the acted arrival, not an automatic GPS update.
  }
  await page.keyboard.press("Space");
  await expect(page.locator(".journey-stage")).toHaveAttribute(
    "data-slide",
    "closing",
  );
  await expect(page.locator(".voice-watch")).toHaveAttribute(
    "data-urgent",
    "true",
  );
  const result = await page.evaluate(async () => {
    const { useStore } = await import("/src/store.ts");
    const s = useStore.getState();
    const { useVoiceSession } = await import("/src/presentation/voiceModel.ts");
    return {
      incident: s.incident?.stage,
      position: s.position,
      confirmed: useVoiceSession.getState().confirmed,
      sos: s.alerts.filter((a) => a.emergency?.kind === "sos").length,
      mic: (window as any).__micStarts || 0,
    };
  });
  expect(result).toEqual({
    incident: "active",
    position: 0,
    confirmed: ["story-garden", "story-bakery", "story-home"],
    sos: 1,
    mic: 0,
  });
});
test("a real website hold at its expected cue is adopted exactly once; Space alone is also sufficient", async ({
  page,
}) => {
  await goToSlide(page, "question");
  const side = page.locator(".story-side-sos");
  await side.focus();
  await page.keyboard.down("Space");
  await page.clock.runFor(3100);
  await page.keyboard.up("Space");
  await page.locator("h1").click();
  await page.keyboard.press("Space");
  await expect(page.locator(".journey-stage")).toHaveAttribute(
    "data-slide",
    "sos",
  );
  expect(
    await page.evaluate(async () => {
      const { useStore } = await import("/src/store.ts");
      return useStore
        .getState()
        .alerts.filter((a) => a.emergency?.kind === "sos").length;
    }),
  ).toBe(1);
});
test("a newer SOS cancels the timed handoff and interrupts the current script", async ({
  page,
}) => {
  await goToSlide(page, "sos");
  await page.evaluate(async () => {
    const { useStore } = await import("/src/store.ts");
    useStore.getState().event("SOS");
  });
  await page.clock.runFor(5000);
  await expect(page.locator(".journey-stage")).toHaveAttribute(
    "data-slide",
    "sos",
  );
  await expect(
    page.getByRole("heading", { name: "Support comes first." }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Next slide", exact: true }),
  ).toBeDisabled();
});
test("opening presenter tools suspends the timed handoff; review slides never replay the call", async ({
  page,
}) => {
  await goToSlide(page, "sos");
  await page.keyboard.press("p");
  await page.clock.runFor(5000);
  await expect(page.locator(".journey-stage")).toHaveAttribute(
    "data-slide",
    "sos",
  );
  await page.keyboard.press("p");
  await page.clock.runFor(50);
  await expect(page.locator(".journey-stage")).toHaveAttribute(
    "data-slide",
    "place-story-garden",
  );
  await page.keyboard.press("ArrowLeft");
  await page.clock.runFor(5000);
  await expect(page.locator(".journey-stage")).toHaveAttribute(
    "data-slide",
    "sos",
  );
});
test("presenter settings pause the web watch tap but keep the SOS hold", async ({
  page,
}) => {
  await goToSlide(page, "company-ready");
  await page.keyboard.press("p");
  await expect(
    page.getByRole("complementary", { name: "Presenter controls" }),
  ).toBeVisible();
  const side = page.locator(".story-side-sos");
  await side.press("Space");
  await expect(page.locator(".journey-stage")).toHaveAttribute(
    "data-slide",
    "company-ready",
  );
  await side.focus();
  await page.keyboard.down("Space");
  await page.clock.runFor(3100);
  await page.keyboard.up("Space");
  await expect(
    page.getByRole("heading", { name: "Support comes first." }),
  ).toBeVisible();
});
test("unreviewed photos visibly pause directions and keep SOS active", async ({
  page,
}) => {
  await goToSlide(page, "place-story-garden");
  await expect(page.locator(".voice-watch")).toHaveAttribute(
    "data-phase",
    "waiting",
  );
  await expect(
    page.getByRole("button", { name: "Review route & device", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".voice-watch-photo img")).toHaveCount(0);
  await expect(page.locator(".voice-watch")).toHaveAttribute(
    "data-urgent",
    "true",
  );
});
test("broken generated photos stop guidance without substituting a building", async ({
  page,
}) => {
  await reviewPhotos(page);
  await page.route("**/story/landmarks/garden-v1.png", (r) => r.abort());
  await goToSlide(page, "place-story-garden");
  await expect(page.locator(".voice-watch")).toHaveAttribute(
    "data-phase",
    "waiting",
  );
  await expect(page.locator(".voice-watch-photo img")).toHaveCount(0);
  await page.keyboard.press("Space");
  await expect(page.locator(".voice-watch")).toHaveAttribute(
    "data-phase",
    "waiting",
  );
});
test("withdrawn photo approval blocks a queued recognition", async ({
  page,
}) => {
  await reviewPhotos(page);
  await goToSlide(page, "place-story-garden");
  await expect(page.locator(".voice-watch-photo")).toHaveClass(/is-present/);
  await page.evaluate(async () => {
    const { useStore } = await import("/src/store.ts");
    const s = useStore.getState();
    s.saveLandmark({
      ...s.landmarks.find((l) => l.id === "story-garden")!,
      approved: false,
    });
  });
  await page.keyboard.press("Space");
  await expect(page.locator(".voice-watch")).toHaveAttribute(
    "data-phase",
    "waiting",
  );
  await expect(page.locator(".journey-stage")).toHaveAttribute(
    "data-slide",
    "place-story-garden",
  );
});
