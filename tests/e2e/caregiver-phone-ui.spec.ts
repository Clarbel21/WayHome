import { test, expect, type Page } from "@playwright/test";

// Visual contract for the isolated caregiver-phone UI. These checks describe
// the Today reading order, fit and legibility; they deliberately do not depend
// on pixel snapshots so the same assertions hold on every CI platform.

const phone = (page: Page) => page.locator(".care-phone");
const scroll = (page: Page) => page.locator(".phone-scroll");
const sizes = [
  { width: 1440, height: 900 },
  { width: 1280, height: 720 },
];
const NAV_CLEARANCE = 8;

// Geometry-only check: the entire Today column must end above the fixed
// navigation with a visible gap. It does not depend on font metrics.
async function expectClearNavMargin(page: Page, label: string) {
  await scroll(page).evaluate((element) => {
    element.scrollTop = 0;
  });
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const today = document
            .querySelector(".cph-today")
            ?.getBoundingClientRect();
          const nav = document
            .querySelector(".cph-nav")
            ?.getBoundingClientRect();
          if (!today?.height || !nav?.height) return -Infinity;
          return nav.y - (today.y + today.height);
        }),
      { message: `${label}: need at least ${NAV_CLEARANCE}px above the nav` },
    )
    .toBeGreaterThanOrEqual(NAV_CLEARANCE - 0.5);
}

async function resetDemo(page: Page) {
  await page.goto("/#/together");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(phone(page)).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.goto("/#/together");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(phone(page)).toBeVisible();
});

test("Today follows the caregiver reading order and clears the nav", async ({
  page,
}) => {
  const blocks = [".cph-hero", ".cph-actions", ".cph-mode", ".cph-summary"];
  for (const size of sizes) {
    await page.setViewportSize(size);
    // Read all cards in one frame; ResizeObserver updates the phone zoom
    // after a viewport change, so independently sampled rectangles can differ.
    await expect
      .poll(
        () =>
          page.evaluate((selectors) => {
            const boxes = selectors.map((selector) =>
              document.querySelector(selector)?.getBoundingClientRect(),
            );
            if (boxes.some((box) => !box || box.width <= 0 || box.height <= 0))
              return -Infinity;
            return Math.min(
              ...boxes
                .slice(1)
                .map((box, i) => box!.y - (boxes[i]!.y + boxes[i]!.height)),
            );
          }, blocks),
        { message: `Today cards must follow reading order at ${size.width}` },
      )
      .toBeGreaterThanOrEqual(-1);
    await expectClearNavMargin(
      page,
      `calm Today at ${size.width}x${size.height}`,
    );

    // The merged device/location row is one line, not two stacked cards.
    await expect(page.locator(".cph-location")).toHaveCount(0);
    await expect(page.locator(".cph-summary-item")).toHaveCount(3);
    const itemTops = await page
      .locator(".cph-summary-item")
      .evaluateAll((items) =>
        items.map((item) => item.getBoundingClientRect().top),
      );
    expect(
      Math.max(...itemTops) - Math.min(...itemTops),
      `summary items must share one row at ${size.width}`,
    ).toBeLessThanOrEqual(1);

    // Both quick actions stay on a single line even with a wider Linux font.
    const actionLines = await page
      .locator(".cph-actions .button span")
      .evaluateAll((labels) =>
        labels.map((label) => {
          const style = getComputedStyle(label);
          const lineHeight =
            parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.2;
          return label.getBoundingClientRect().height / lineHeight;
        }),
      );
    expect(
      actionLines.length,
      `both quick actions must be present at ${size.width}`,
    ).toBe(2);
    for (const lines of actionLines) {
      expect(
        lines,
        `quick action labels must stay on one line at ${size.width}x${size.height}`,
      ).toBeLessThanOrEqual(1.2);
    }

    const truncated = await page
      .locator(
        ".cph-actions .button span, .cph-mode-options button, .cph-summary-item strong, .cph-wearer, .phone-tone-chip",
      )
      .evaluateAll((labels) =>
        labels
          .filter(
            (label) =>
              getComputedStyle(label).display !== "none" &&
              label.scrollWidth > label.clientWidth + 1,
          )
          .map((label) => (label.textContent || "").trim()),
      );
    expect(
      truncated,
      `Today labels must be readable, not ellipsized, at ${size.width}x${size.height}`,
    ).toEqual([]);

    const pageOverflow = await page.evaluate(
      () =>
        document.documentElement.scrollHeight -
        document.documentElement.clientHeight,
    );
    expect(pageOverflow, "the page must not scroll").toBeLessThanOrEqual(2);
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.locator(".cph-mode-head small")).toContainText("🌿 Normal");
  await expect(page.locator(".cph-mode-options button")).toHaveText([
    "🌿 Normal",
    "🏠 Focus",
    "💬 Dialogue",
  ]);
  await expect(page.locator(".cph-hero .cph-wearer")).toHaveText("Alex Chen");
  await expect(page.locator(".cph-hero .cph-hero-title")).toHaveText(
    "No active alerts",
  );
  await expect(
    page.getByRole("button", { name: "Send a check-in", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Find My", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".cph-mode-options button")).toHaveCount(3);
  await expect(scroll(page)).toContainText("Connected");
  await expect(scroll(page).locator(".cph-summary-location")).toHaveAttribute(
    "aria-label",
    /Last known location:/,
  );
  await expect(
    page.getByRole("navigation", { name: "Phone views", exact: true }),
  ).toBeVisible();
});

test("every caregiver phone control is still reachable", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const nav = page.getByRole("navigation", {
    name: "Phone views",
    exact: true,
  });
  const mode = page.locator(".cph-mode");

  const focus = mode.getByRole("button", { name: /^Focus:/ });
  await focus.click();
  await expect(focus).toHaveAttribute("aria-pressed", "true");
  await mode.getByRole("button", { name: /^Normal:/ }).click();
  await expect(mode.getByRole("button", { name: /^Normal:/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  await page
    .getByRole("button", { name: "View notifications", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Little moments. Shared." }),
  ).toBeVisible();

  await nav.getByRole("button", { name: "Care tools", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Your care tools", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".phone-tool-list button")).toHaveCount(9);
  await expect(
    page.getByRole("link", { name: "Open full workspace", exact: true }),
  ).toHaveAttribute("href", "#/caregiver");

  await page
    .locator(".phone-tool-list")
    .getByRole("button", {
      name: /Device & readings/,
    })
    .click();
  await expect(
    page.getByRole("button", { name: "Back to phone overview" }),
  ).toBeVisible();
  await expect(page.locator(".phone-readings")).toBeVisible();
  await page.getByRole("button", { name: "Back to phone overview" }).click();
  await expect(
    page.getByRole("heading", { name: "Your care tools", exact: true }),
  ).toBeVisible();

  await nav.getByRole("button", { name: "Today", exact: true }).click();
  const actions = page.locator(".cph-actions");
  await actions.getByRole("button", { name: "Find My", exact: true }).click();
  const stop = actions.getByRole("button", {
    name: "Found it — stop ringing",
    exact: true,
  });
  await expect(stop).toBeVisible();
  await stop.click();
  await expect(
    actions.getByRole("button", { name: "Find My", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Send a check-in", exact: true }),
  ).toBeEnabled();
});

test("active alerts stand out without making the calm screen alarming", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const hero = page.locator(".cph-hero");
  const background = () =>
    hero.evaluate((element) => getComputedStyle(element).backgroundColor);
  const calm = await background();
  const moments = page.getByRole("toolbar", { name: "Demo moments" });

  await moments
    .getByRole("button", { name: "Wanders off route", exact: true })
    .click();
  await expect(
    page.getByText("Needs attention", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Route deviation")).toBeVisible();
  // The hero cross-fades its background; poll past the transition.
  await expect
    .poll(background, { message: "attention must differ from calm" })
    .not.toBe(calm);

  await moments.getByRole("button", { name: "SOS", exact: true }).click();
  await expect(page.getByText("Urgent", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Acknowledge SOS alert" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Review SOS" })).toBeVisible();
  await expect
    .poll(background, { message: "urgent must differ from calm" })
    .not.toBe(calm);
  await expect(
    page.getByRole("button", { name: "Send a check-in", exact: true }),
  ).toHaveCount(0);
});

test("Today text stays readable and the phone stays on the left", async ({
  page,
}) => {
  for (const size of [
    { width: 1440, height: 900 },
    { width: 1280, height: 720 },
    { width: 880, height: 700 },
  ]) {
    await page.setViewportSize(size);
    const clipped = await page.evaluate(() => {
      const result: { text: string; available: number; needed: number }[] = [];
      document.querySelectorAll<HTMLElement>(".cph-today *").forEach((el) => {
        const style = getComputedStyle(el);
        if (style.display === "none" || style.visibility === "hidden") return;
        if (el.children.length || !(el.textContent || "").trim()) return;
        if (style.overflowX === "visible") return;
        if (el.scrollWidth > el.clientWidth + 2)
          result.push({
            text: (el.textContent || "").trim().slice(0, 40),
            available: el.clientWidth,
            needed: el.scrollWidth,
          });
      });
      return result;
    });
    expect(clipped, `no clipped text at ${size.width}x${size.height}`).toEqual(
      [],
    );
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  const phoneBox = await phone(page).boundingBox();
  const watchBox = await page.locator(".watch").boundingBox();
  expect(phoneBox).not.toBeNull();
  expect(watchBox).not.toBeNull();
  expect(
    phoneBox!.x + phoneBox!.width,
    "caregiver phone must stay left of the watch",
  ).toBeLessThanOrEqual(watchBox!.x);
});

test("every Today state keeps an 8px clear margin above the nav", async ({
  page,
}) => {
  for (const size of sizes) {
    const label = `${size.width}x${size.height}`;

    await page.setViewportSize(size);
    await resetDemo(page);
    await expect(
      page.getByText("No active alerts", { exact: true }),
    ).toBeVisible();
    await expectClearNavMargin(page, `calm Today at ${label}`);

    await page
      .getByRole("button", { name: "Wanders off route", exact: true })
      .click();
    await expect(
      page.getByText("Needs attention", { exact: true }),
    ).toBeVisible();
    await expectClearNavMargin(page, `attention Today at ${label}`);

    await page.getByRole("button", { name: "SOS", exact: true }).click();
    await expect(page.getByText("Urgent", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Acknowledge SOS alert" }),
    ).toBeVisible();
    await expectClearNavMargin(page, `SOS Today at ${label}`);

    const sosMoment = page.getByRole("button", { name: "SOS", exact: true });
    await sosMoment.click();
    await sosMoment.click();
    await expect(phone(page).getByRole("timer")).toBeVisible();
    await expectClearNavMargin(page, `SOS countdown at ${label}`);
    const actions = phone(page).locator(".cph-sos-actions");
    expect(
      await actions.evaluate((row) => {
        const bounds = row.getBoundingClientRect();
        return Array.from(row.querySelectorAll("button")).every((button) => {
          const rect = button.getBoundingClientRect();
          return (
            rect.left >= bounds.left - 0.5 && rect.right <= bounds.right + 0.5
          );
        });
      }),
    ).toBe(true);
  }
});
