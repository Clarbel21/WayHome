import { test, expect } from "@playwright/test";
test("production PWA manifest/icons work, offline page is truthful, and session traffic is never cached", async ({
  page,
  context,
  request,
}) => {
  const manifestResponse = await request.get("/manifest.webmanifest");
  expect(manifestResponse.ok()).toBe(true);
  const manifest = await manifestResponse.json();
  expect(manifest.start_url).toBe("./#/phone");
  expect(manifest.scope).toBe("./");
  for (const icon of manifest.icons)
    expect((await request.get(`/${icon.src}`)).status()).toBe(200);
  await page.goto("/#/phone");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.getByRole("button", { name: "Connect & enable sound" }).click();
  const keys = await page.evaluate(async () => {
    const output: string[] = [];
    for (const name of await caches.keys())
      for (const req of await (await caches.open(name)).keys())
        output.push(req.url);
    return output;
  });
  expect(keys.length).toBeGreaterThan(0);
  expect(keys.every((url) => url.endsWith("/offline.html"))).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "A moment to reconnect." }),
  ).toBeVisible();
  await expect(
    page.getByText(/No calls or safety checks can be delivered while offline/),
  ).toBeVisible();
});
test("production serves the cloud session API and static phone app from the same origin", async ({
  page,
  browser,
}) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "Connect phone", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Create phone session", exact: true })
    .click();
  const link = page.getByRole("link", { name: "Open phone view", exact: true });
  await expect(link).toBeVisible();
  const phoneContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
  });
  try {
    const phone = await phoneContext.newPage();
    await phone.goto((await link.getAttribute("href"))!);
    await phone.getByRole("button", { name: "Connect & enable sound" }).click();
    await expect(phone.getByText("Connected", { exact: true })).toBeVisible();
    await expect(
      page.getByText("Caregiver phone connected", { exact: true }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "End session", exact: true })
      .click();
    await expect(
      phone.getByText("Session ended", { exact: true }),
    ).toBeVisible();
  } finally {
    await phoneContext.close();
  }
});

test("PWA installation and QR links retain the GitHub Pages subpath", async ({
  page,
  request,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("http://127.0.0.1:8789/WayHome/#/phone");
  const scope = await page.evaluate(
    async () => (await navigator.serviceWorker.ready).scope,
  );
  expect(scope).toBe("http://127.0.0.1:8789/WayHome/");
  const manifest = await (
    await request.get("http://127.0.0.1:8789/WayHome/manifest.webmanifest")
  ).json();
  for (const icon of manifest.icons)
    expect(
      (await request.get(`http://127.0.0.1:8789/WayHome/${icon.src}`)).ok(),
    ).toBe(true);
  await page.goto("http://127.0.0.1:8789/WayHome/");
  await page
    .getByRole("button", { name: "Connect phone", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Create phone session", exact: true })
    .click();
  await expect(
    page.getByRole("link", { name: "Open phone view", exact: true }),
  ).toHaveAttribute("href", /\/WayHome\/#\/phone\?session=/);
  expect(errors).toEqual([]);
});
