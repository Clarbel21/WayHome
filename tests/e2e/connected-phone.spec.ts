import { test, expect, type Page, type Browser } from "@playwright/test";
import { installVoiceHarness } from "./helpers/voiceHarness";
import { goToSlide } from "./helpers/presentation";
async function pair(page: Page, browser: Browser) {
  await installVoiceHarness(page);
  await page.goto("/#/story");
  await page
    .getByRole("button", { name: "Connect phone", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Create phone session", exact: true })
    .click();
  const link = page.getByRole("link", { name: "Open phone view", exact: true });
  await expect(link).toBeVisible();
  const url = await link.getAttribute("href");
  // Separate browser context: no shared storage/cookies or same-tab simulation.
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  await context.addInitScript(() => {
    (window as any).__phoneVibrations = [];
    Object.defineProperty(navigator, "vibrate", {
      configurable: true,
      value: (pattern: unknown) => {
        (window as any).__phoneVibrations.push(pattern);
        return true;
      },
    });
  });
  const phone = await context.newPage();
  await phone.goto(url!);
  await phone.getByRole("button", { name: "Connect & enable sound" }).click();
  await expect(phone.getByText("Connected", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Caregiver phone connected", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Close phone connection" }).click();
  await phone.screenshot({ path: "test-results/design-phone-home.png" });
  return { phone, context };
}
async function ring(page: Page, phone: Page) {
  await goToSlide(page, "call");
  await expect(
    phone.getByRole("region", { name: "Incoming call" }),
  ).toBeVisible();
  await expect(phone.getByRole("region", { name: "Active SOS" })).toHaveCount(
    0,
  );
  await expect(
    page.getByText("Waiting for the caregiver to answer on their phone.", {
      exact: true,
    }),
  ).toBeVisible();
}
test("QR pairing across isolated devices, live answer, refresh, hangup and explicit session end", async ({
  page,
  browser,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { phone, context } = await pair(page, browser);
  try {
    await page
      .getByRole("button", { name: "Phone connected", exact: true })
      .click();
    await page.screenshot({ path: "test-results/connected-pair-desktop.png" });
    await page.getByRole("button", { name: "Close phone connection" }).click();
    await ring(page, phone);
    await phone.setViewportSize({ width: 320, height: 740 });
    expect(
      await phone.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await phone.setViewportSize({ width: 390, height: 844 });
    await expect
      .poll(async () =>
        phone
          .getByRole("button", { name: "Answer", exact: true })
          .evaluate(
            (el) => el.getBoundingClientRect().bottom <= innerHeight - 12,
          ),
      )
      .toBe(true);
    await phone.screenshot({
      path: "test-results/connected-phone-ringing.png",
      fullPage: false,
    });
    await expect(page.locator(".journey-stage")).toHaveAttribute(
      "data-slide",
      "call",
    );
    await phone.getByRole("button", { name: "Answer", exact: true }).click();
    await expect(
      phone.getByRole("region", { name: "Call connected" }),
    ).toBeVisible();
    await expect(page.locator(".journey-stage")).toHaveAttribute(
      "data-slide",
      "call",
    );
    const stage = await page.evaluate(async () => {
      const { useStore } = await import("/src/store.ts");
      return useStore.getState().incident?.stage;
    });
    expect(stage).toBeUndefined();
    await expect(page.getByText(/On a call with Sam/)).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Next slide", exact: true }),
    ).toBeEnabled();
    await phone.screenshot({
      path: "test-results/connected-phone-answered.png",
      fullPage: false,
    });
    await phone.reload();
    await phone.getByRole("button", { name: "Connect & enable sound" }).click();
    await expect(
      phone.getByRole("region", { name: "Call connected" }),
    ).toBeVisible();
    await phone.getByRole("button", { name: "End call", exact: true }).click();
    await expect(phone.getByText("Call ended.", { exact: true })).toBeVisible();
    await expect(phone.getByRole("region", { name: "Active SOS" })).toHaveCount(
      0,
    );
    await phone.getByRole("button", { name: "Inbox", exact: true }).click();
    await expect(
      phone.getByText("You answered the call", {
        exact: true,
      }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Next slide", exact: true }).click();
    await expect(page.locator(".journey-stage")).toHaveAttribute(
      "data-slide",
      "police",
    );
    // The police step: she is out of range; the phone shows her and the
    // nearest police station and offers to call (simulated).
    const help = phone.getByRole("region", { name: "Help for the wearer" });
    await expect(help).toBeVisible();
    await expect(
      help.getByRole("heading", { name: "Mum needs your help" }),
    ).toBeVisible();
    await expect(help.getByText("Oak Street Police Station")).toBeVisible();
    await expect(
      help.getByRole("img", { name: /Map showing Mum near Blue gate.*Oak Street Police Station/ }),
    ).toBeVisible();
    await help
      .getByRole("button", { name: "Yes, call them for me" })
      .click();
    await expect(help.getByText("Calling Oak Street Police Station…")).toBeVisible();
    await expect(
      help.getByRole("heading", { name: "Help is on the way" }),
    ).toBeVisible({ timeout: 8000 });
    await help.getByRole("button", { name: "Done" }).click();
    await expect(help).toHaveCount(0);
    await phone.getByRole("button", { name: "Inbox", exact: true }).click();
    await expect(
      phone.getByRole("heading", { name: "Mum needs your help", exact: true }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Phone connected", exact: true })
      .click();
    await page
      .getByRole("button", { name: "End session", exact: true })
      .click();
    await expect(
      phone.getByText("Session ended", { exact: true }),
    ).toBeVisible();
  } finally {
    await context.close();
  }
});
test("decline stays at the staged call, retry rings again, offline reconnect restores the current state", async ({
  page,
  browser,
}) => {
  const { phone, context } = await pair(page, browser);
  try {
    await ring(page, phone);
    await phone.getByRole("button", { name: "Decline", exact: true }).click();
    await expect(
      phone.getByText("Call declined.", { exact: true }),
    ).toBeVisible();
    await expect(page.locator(".journey-stage")).toHaveAttribute(
      "data-slide",
      "call",
    );
    await page
      .getByRole("button", { name: "Phone connected", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Retry simulated call", exact: true })
      .click();
    await expect(
      phone.getByRole("region", { name: "Incoming call" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Close phone connection" }).click();
    await context.setOffline(true);
    await phone.reload().catch(() => {});
    await context.setOffline(false);
    await phone.reload();
    await phone.getByRole("button", { name: "Connect & enable sound" }).click();
    await expect(
      phone.getByRole("region", { name: "Incoming call" }),
    ).toBeVisible();
    await phone.getByRole("button", { name: "Answer", exact: true }).click();
    await expect(page.locator(".journey-stage")).toHaveAttribute(
      "data-slide",
      "call",
    );
  } finally {
    await context.close();
  }
});
test("mobile welcome, install help, and incomplete links remain accessible without horizontal overflow", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/#/phone");
  await expect(
    page.getByRole("heading", { name: "A little closer. Wherever you are." }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Add to Home Screen", exact: true })
    .click();
  await expect(page.getByText(/On iPhone, open the browser/)).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.goto("/#/phone?session=invalid&key=bad");
  await page.getByRole("button", { name: "Connect & enable sound" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "pairing link is incomplete",
  );
});

test("presenter refresh restores pairing and preserves unresolved SOS without replaying the call", async ({
  page,
  browser,
}) => {
  const { phone, context } = await pair(page, browser);
  try {
    await ring(page, phone);
    await page.evaluate(async () => {
      const { useStore } = await import("/src/store.ts");
      useStore.getState().event("SOS");
    });
    await expect(
      phone.getByRole("region", { name: "Active SOS" }),
    ).toBeVisible();
    await page.reload();
    await expect(
      page.getByRole("button", { name: "Phone connected", exact: true }),
    ).toBeVisible();
    await expect(phone.getByText("Call ended.", { exact: true })).toBeVisible();
    await expect(
      phone.getByRole("region", { name: "Active SOS" }),
    ).toBeVisible();
    const incident = await page.evaluate(async () => {
      const { useStore } = await import("/src/store.ts");
      return useStore.getState().incident?.stage;
    });
    expect(incident).toBe("active");
    await expect(
      page.getByRole("heading", { name: "Support comes first." }),
    ).toBeVisible();
  } finally {
    await context.close();
  }
});

test("home-area messages are quiet, vibrate once, and never hide a newer SOS", async ({
  page,
  browser,
}) => {
  const { phone, context } = await pair(page, browser);
  try {
    await expect(
      phone.getByRole("region", { name: "Mum's location" }),
    ).toBeVisible();
    await expect(
      phone.getByRole("heading", { name: "Your circle.", exact: true }),
    ).toBeVisible();
    await phone.getByRole("button", { name: "Expand location map" }).click();
    await expect(
      phone.getByRole("dialog", { name: "Mum’s location" }),
    ).toBeVisible();
    await phone.getByRole("button", { name: "Close location map" }).click();
    await goToSlide(page, "notice");
    const notice = phone.getByRole("status", {
      name: "Home area notification",
      exact: true,
    });
    await expect(notice).toBeVisible();
    await expect(notice).toContainText("Mum may be lost");
    await expect(notice).toHaveCSS("opacity", "1");
    expect(
      await phone.evaluate(
        () =>
          (window as any).__phoneVibrations.filter(
            (v: any) => JSON.stringify(v) === "[160,90,160]",
          ).length,
      ),
    ).toBe(1);
    await phone.screenshot({ path: "test-results/design-phone-zone.png" });
    await phone.getByRole("button", { name: "Dismiss notification" }).click();
    await expect(
      phone.getByText("Outside the home area", { exact: true }),
    ).toBeVisible();
    await phone.getByRole("button", { name: "Inbox", exact: true }).click();
    await expect(
      phone.getByRole("heading", {
        name: "Mum may be lost",
        exact: true,
      }),
    ).toBeVisible();
    await phone.getByRole("button", { name: "Settings", exact: true }).click();
    await goToSlide(page, "call");
    await expect(
      phone.getByRole("dialog", { name: /A familiar voice/ }),
    ).toBeVisible();
    await expect(
      phone.getByRole("region", { name: "Incoming call" }),
    ).toBeVisible();
    await phone.getByRole("button", { name: "Decline", exact: true }).click();
    await page.evaluate(async () => {
      const { useStore } = await import("/src/store.ts");
      useStore.getState().event("SOS");
    });
    await expect(
      phone.getByRole("region", { name: "Active SOS", exact: true }),
    ).toBeVisible();
    await phone.getByRole("button", { name: "Inbox", exact: true }).click();
    await expect(
      phone.getByRole("region", { name: "Active SOS", exact: true }),
    ).toBeVisible();
    await phone.getByRole("button", { name: "Home", exact: true }).click();
    await expect(
      phone.getByRole("region", { name: "Mum's location" }),
    ).toBeVisible();
    expect(
      (await phone.locator(".cg-location").boundingBox())!.height,
    ).toBeGreaterThan(300);
    await expect(
      phone.getByRole("region", { name: "Active SOS", exact: true }),
    ).toBeVisible();
    await phone.screenshot({ path: "test-results/design-phone-sos.png" });
    expect(
      await page.evaluate(async () => {
        const { useStore } = await import("/src/store.ts");
        return useStore.getState().incident?.stage;
      }),
    ).toBe("active");
  } finally {
    await context.close();
  }
});
