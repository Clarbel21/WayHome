import { test, expect, type Page } from "@playwright/test";
import { installVoiceHarness, sayToSprout } from "./helpers/voiceHarness";
const watch = (page: Page) => page.locator(".voice-watch");
const side = (page: Page) => page.locator(".story-side-sos");
async function checkIn(page: Page) {
  await page.evaluate(async () => {
    const { useStore } = await import("/src/store.ts");
    useStore.getState().event("CHECK");
  });
  await expect(watch(page)).toHaveAttribute("data-phase", "check-in");
}
async function holdSOS(page: Page) {
  await side(page).focus();
  await page.keyboard.down("Space");
  await page.clock.runFor(3100);
  await page.keyboard.up("Space");
  await expect(watch(page)).toHaveAttribute("data-urgent", "true");
}
async function picture(page: Page) {
  await page.clock.runFor(7100);
  await expect(watch(page)).toHaveAttribute("data-phase", "landmark");
  await expect(page.locator(".voice-watch-photo")).toHaveClass(/is-present/);
}
async function openControls(page: Page) {
  await page
    .getByRole("button", { name: "Presenter settings", exact: true })
    .click();
}

test.beforeEach(async ({ page }) => {
  await installVoiceHarness(page);
  await page.goto("/#/story");
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem(
      "wayhome-voice-preferences-v1",
      JSON.stringify({
        state: {
          inputMode: "live",
          voiceEnabled: true,
          routeIds: ["garden", "bakery", "home"],
        },
        version: 0,
      }),
    );
  });
  await page.reload();
});

test("idle is only a modestly zoomed-out Sprout; the display has no touch targets or visible words", async ({
  page,
}) => {
  await expect(page.locator(".voice-watch-portrait img")).toHaveJSProperty(
    "naturalWidth",
    1199,
  );
  await expect(watch(page).getByRole("button")).toHaveCount(0);
  await expect(page.locator(".story-device button")).toHaveCount(1);
  expect(await watch(page).innerText()).toBe("");
  const portrait = await page
    .locator(".voice-watch-portrait .soft-sprout")
    .boundingBox();
  const aperture = await page.locator(".story-screen-aperture").boundingBox();
  expect(portrait!.width / aperture!.width).toBeLessThan(1.08);
  expect(portrait!.width / aperture!.width).toBeGreaterThan(1);
  await page.locator(".story-screen-aperture").click();
  await expect(watch(page)).toHaveAttribute("data-phase", "idle");
  await side(page).click();
  await expect(watch(page)).toHaveAttribute("data-phase", "chat");
});

test("a short press starts voice, the face follows speaking/listening, and saying lost sends SOS", async ({
  page,
}) => {
  await page.evaluate(() => {
    (window as any).__holdSpeech = true;
  });
  await side(page).click();
  await expect(page.locator(".soft-sprout")).toHaveAttribute(
    "data-expression",
    "speaking",
  );
  await page.evaluate(() => (window as any).__voiceLine.onend());
  await expect(page.locator(".soft-sprout")).toHaveAttribute(
    "data-expression",
    "listening",
  );
  await sayToSprout(page, "I'm lost");
  await expect(watch(page)).toHaveAttribute("data-urgent", "true");
  await expect(page.locator(".soft-sprout")).toHaveAttribute(
    "data-worried",
    "true",
  );
});

test("the spoken check-in accepts okay without resolving safety, and a negative answer sends SOS", async ({
  page,
}) => {
  await checkIn(page);
  await sayToSprout(page, "I'm okay");
  await expect(watch(page)).toHaveAttribute("data-phase", "idle");
  await checkIn(page);
  await sayToSprout(page, "I'm not okay");
  await expect(watch(page)).toHaveAttribute("data-urgent", "true");
  const s = await page.evaluate(async () => {
    const { useStore } = await import("/src/store.ts");
    return useStore.getState();
  });
  expect(s.incident.stage).toBe("active");
  expect(s.checkInHistory[0].response).toBe("help");
});

test("short, cancelled and right-click holds never send SOS; a full hold does not become a short press", async ({
  page,
}) => {
  await page.clock.install();
  await side(page).click({ button: "right" });
  await expect(watch(page)).toHaveAttribute("data-phase", "idle");
  await side(page).focus();
  await page.keyboard.down("Space");
  await page.clock.runFor(1000);
  await side(page).blur();
  await page.keyboard.up("Space");
  await page.clock.runFor(2200);
  await expect(watch(page)).toHaveAttribute("data-phase", "idle");
  await holdSOS(page);
  const count = await page.evaluate(async () => {
    const { useStore } = await import("/src/store.ts");
    return useStore.getState().alerts.filter((a) => a.emergency?.kind === "sos")
      .length;
  });
  expect(count).toBe(1);
  await expect(watch(page)).toHaveAttribute("data-phase", "calming");
});

test("SOS alternates reassurance and pictures; button and voice confirm exact landmarks while SOS stays active", async ({
  page,
}) => {
  await page.clock.install();
  await holdSOS(page);
  await picture(page);
  await expect(page.locator(".voice-watch-photo img")).toHaveAttribute(
    "alt",
    "Community garden",
  );
  await side(page).click();
  await expect(watch(page)).toHaveAttribute("data-phase", "direction");
  await expect(watch(page)).toHaveAttribute("data-urgent", "true");
  await picture(page);
  await page.clock.runFor(50);
  await sayToSprout(page, "yes");
  await expect(watch(page)).toHaveAttribute("data-phase", "direction");
  const state = await page.evaluate(async () => {
    const { useStore } = await import("/src/store.ts");
    return useStore.getState();
  });
  expect(state.incident.stage).toBe("active");
  expect(state.position).toBe(0);
  expect(
    state.alerts.filter((a) => a.title.startsWith("Voice companion:")).length,
  ).toBe(2);
});

test("saying no pauses directions; pressing again shows the same image", async ({
  page,
}) => {
  await page.clock.install();
  await holdSOS(page);
  await picture(page);
  await page.clock.runFor(50);
  await sayToSprout(page, "no");
  await expect(watch(page)).toHaveAttribute("data-phase", "waiting");
  await side(page).click();
  await expect(watch(page)).toHaveAttribute("data-phase", "landmark");
  await expect(page.locator(".voice-watch-photo img")).toHaveAttribute(
    "alt",
    "Community garden",
  );
});

test("a withdrawn landmark and low location confidence stop the photo/directions immediately", async ({
  page,
}) => {
  await page.clock.install();
  await holdSOS(page);
  await picture(page);
  await page.evaluate(async () => {
    const { useStore } = await import("/src/store.ts");
    const s = useStore.getState();
    s.saveLandmark({ ...s.landmarks[0], approved: false });
  });
  await expect(watch(page)).toHaveAttribute("data-phase", "waiting");
  await side(page).click();
  await expect(watch(page)).toHaveAttribute("data-phase", "waiting");
  await page.evaluate(async () => {
    const { useStore } = await import("/src/store.ts");
    const s = useStore.getState();
    s.saveLandmark({ ...s.landmarks[0], approved: true });
    s.setSignals({ gpsConfidence: 0.2 });
  });
  await side(page).click();
  await expect(watch(page)).toHaveAttribute("data-phase", "waiting");
  await expect(watch(page)).toHaveAttribute("data-urgent", "true");
});

test("a broken photo never substitutes a different building or accepts confirmation", async ({
  page,
}) => {
  await page.route("**/images/garden.svg", (route) => route.abort());
  await page.clock.install();
  await holdSOS(page);
  await page.clock.runFor(7100);
  await expect(watch(page)).toHaveAttribute("data-phase", "waiting");
  await expect(page.locator(".voice-watch-photo img")).toHaveCount(0);
  expect(
    await page.evaluate(async () => {
      const { useVoiceSession } =
        await import("/src/presentation/voiceModel.ts");
      return useVoiceSession.getState().confirmed.length;
    }),
  ).toBe(0);
});

test("the church is separately approved outside the watch before the staged route uses its generated photo", async ({
  page,
}) => {
  await page.clock.install();
  await openControls(page);
  await page
    .getByText("Review the fictional church route", { exact: true })
    .click();
  await page
    .getByRole("button", {
      name: "Add church as an unapproved draft",
      exact: true,
    })
    .click();
  const useRoute = page.getByRole("button", {
    name: "Use reviewed church & home route",
    exact: true,
  });
  await expect(useRoute).toBeDisabled();
  await page
    .getByLabel("Separately approve this landmark for navigation", {
      exact: true,
    })
    .check();
  await page.getByLabel("Approve Home for navigation", { exact: true }).check();
  await useRoute.click();
  await holdSOS(page);
  await picture(page);
  await expect(page.locator(".voice-watch-photo img")).toHaveAttribute(
    "src",
    /church-landmark-v1\.png/,
  );
  await page.locator(".story-screen-aperture").screenshot({
    path: "../review/voice-church-screen.png",
    animations: "disabled",
  });
});

test("missing microphone support is reported outside the watch; the physical SOS hold still works", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "SpeechRecognition", {
      configurable: true,
      value: undefined,
    });
    Object.defineProperty(window, "webkitSpeechRecognition", {
      configurable: true,
      value: undefined,
    });
  });
  await page.reload();
  await side(page).click();
  await openControls(page);
  await expect(page.locator(".voice-runtime-status")).toContainText(
    "unavailable",
  );
  await page.clock.install();
  await holdSOS(page);
  await expect(watch(page).getByRole("button")).toHaveCount(0);
});

test("low-confidence answers do not trigger SOS and microphone denial does not retry in a loop", async ({
  page,
}) => {
  await side(page).click();
  await sayToSprout(page, "I'm lost", 0.1);
  await expect(watch(page)).toHaveAttribute("data-urgent", "false");
  await page.waitForFunction(() => (window as any).__voiceRec?.onerror);
  await page.evaluate(() => {
    const rec = (window as any).__voiceRec;
    rec.onerror({ error: "not-allowed" });
    rec.onend?.();
  });
  const before = await page.evaluate(() => (window as any).__micStarts);
  await page.clock.install();
  await page.clock.runFor(5000);
  expect(await page.evaluate(() => (window as any).__micStarts)).toBe(before);
});

test("refresh preserves SOS without making a new request; caregiver confirmation remains external", async ({
  page,
}) => {
  await page.clock.install();
  await holdSOS(page);
  await page.reload();
  await expect(watch(page)).toHaveAttribute("data-urgent", "true");
  expect(
    await page.evaluate(async () => {
      const { useStore } = await import("/src/store.ts");
      return useStore
        .getState()
        .alerts.filter((a) => a.emergency?.kind === "sos").length;
    }),
  ).toBe(1);
  await page
    .getByRole("button", { name: "Presenter settings", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Help received — resolve SOS", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", {
      name: "Caregiver confirms — resolve SOS",
      exact: true,
    })
    .click();
  await expect(watch(page)).toHaveAttribute("data-urgent", "false");
});

for (const width of [1440, 390, 320]) {
  test(`text-free idle/check-in fit at ${width}px and reduced motion stops the aura and face`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await checkIn(page);
    expect(
      await page
        .locator(".story-screen-aperture")
        .evaluate(
          (el) =>
            el.scrollWidth <= el.clientWidth + 1 &&
            el.scrollHeight <= el.clientHeight + 1,
        ),
    ).toBe(true);
    await expect
      .poll(() =>
        page
          .locator(".voice-watch-aura")
          .evaluate((el) => getComputedStyle(el).animationName),
      )
      .toBe("none");
    await expect
      .poll(() =>
        page
          .locator(".soft-sprout-portrait")
          .evaluate((el) => getComputedStyle(el).animationName),
      )
      .toBe("none");
    await page.screenshot({
      path: `../review/voice-checkin-${width}.png`,
      fullPage: true,
      animations: "disabled",
    });
  });
}
