// Explicit live acceptance check. Uses a new disposable demo room and two
// independent browser contexts; never reads provider credentials.
import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
const base = process.env.WAYHOME_LIVE_URL;
if (!base?.startsWith("https://"))
  throw new Error("Set WAYHOME_LIVE_URL to the published HTTPS app.");
const output = "test-results/cloud-live";
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
const desktop = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  }),
  mobile = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
const page = await desktop.newPage(),
  phone = await mobile.newPage();
const errors = [];
for (const p of [page, phone]) p.on("pageerror", (e) => errors.push(e.message));
async function browserRequest(target, url, options = {}) {
  return target.evaluate(
    async ({ url, options }) => {
      const response = await fetch(url, {
        ...options,
        signal: AbortSignal.timeout(15000),
        cache: "no-store",
      });
      const data = await response.json();
      return { status: response.status, ok: response.ok, data };
    },
    { url, options },
  );
}
let room, otherRoom;
try {
  await page.goto(base);
  await page
    .getByRole("button", { name: "Connect phone", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Create phone session", exact: true })
    .click();
  const link = page.getByRole("link", { name: "Open phone view", exact: true });
  await link.waitFor({ timeout: 25000 });
  const phoneUrl = await link.getAttribute("href");
  room = await page.evaluate(() =>
    JSON.parse(sessionStorage.getItem("wayhome-demo-connection-v1") || "null"),
  );
  await phone.goto(phoneUrl);
  await phone.getByRole("button", { name: "Connect & enable sound" }).click();
  await phone
    .getByText("Connected", { exact: true })
    .waitFor({ timeout: 35000 });
  await page
    .getByText("Caregiver phone connected", { exact: true })
    .waitFor({ timeout: 15000 });
  console.log("Paired independent cloud devices.");
  const cloud = (
    await browserRequest(
      page,
      `${room.service}/api/sessions/${room.id}/stream`,
      {
        headers: { Authorization: `Bearer ${room.token}` },
      },
    )
  ).data;
  otherRoom = (
    await browserRequest(page, `${room.service}/api/sessions`, {
      method: "POST",
    })
  ).data;
  const guest = await phone.evaluate(
    (host) => JSON.parse(sessionStorage.getItem(`wayhome-cloud-auth-${host}`)),
    new URL(cloud.url).host,
  );
  const supabaseHeaders = {
    apikey: cloud.publishableKey,
    Authorization: `Bearer ${guest.access_token}`,
  };
  const rows = await browserRequest(
    phone,
    `${cloud.url}/rest/v1/wayhome_room_snapshots?select=id`,
    { headers: supabaseHeaders },
  );
  if (!rows.ok || rows.data.length !== 1 || rows.data[0].id !== room.id)
    throw new Error("Room isolation check failed.");
  const anonymous = await browserRequest(
    phone,
    `${cloud.url}/rest/v1/wayhome_room_snapshots?select=id`,
    { headers: { apikey: cloud.publishableKey } },
  );
  if (![401, 403].includes(anonymous.status))
    throw new Error("Unauthenticated room reads were not denied.");
  const directWrite = await browserRequest(
    phone,
    `${cloud.url}/rest/v1/rpc/wayhome_room_action`,
    {
      method: "POST",
      headers: { ...supabaseHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({
        p_id: room.id,
        p_hash: "test",
        p_action: "get",
        p_payload: {},
      }),
    },
  );
  if (![403, 404].includes(directWrite.status))
    throw new Error("A guest can invoke a server-only command function.");
  console.log("Live room isolation and command authorization passed.");

  await page.screenshot({ path: `${output}/pairing.png` });
  await page.getByRole("button", { name: "Close phone connection" }).click();
  for (let i = 0; i < 9; i++)
    await page.getByRole("button", { name: "Next slide", exact: true }).click();
  await phone
    .getByRole("region", { name: "Incoming call" })
    .waitFor({ timeout: 20000 });
  if (
    (await page.locator(".journey-stage").getAttribute("data-slide")) !== "call"
  )
    throw new Error("Presentation did not wait for the phone.");
  await phone.screenshot({ path: `${output}/ringing.png` });
  await phone.getByRole("button", { name: "Answer", exact: true }).click();
  await phone
    .getByRole("region", { name: "Call connected" })
    .waitFor({ timeout: 15000 });
  await page.waitForFunction(
    () =>
      document.querySelector(".journey-stage")?.getAttribute("data-slide") ===
      "call",
    null,
    { timeout: 20000 },
  );
  const incident = await page.evaluate(
    () => JSON.parse(localStorage.getItem("wayhome-v1")).state.incident?.stage,
  );
  if (incident && incident !== "resolved")
    throw new Error("The staged call unexpectedly created an SOS.");
  await phone.reload();
  await phone.getByRole("button", { name: "Connect & enable sound" }).click();
  await phone
    .getByRole("region", { name: "Call connected" })
    .waitFor({ timeout: 20000 });
  await phone.getByRole("button", { name: "End call", exact: true }).click();
  await phone.getByText("Call ended.", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Next slide", exact: true }).click();
  await page.waitForFunction(() => document.querySelector(".journey-stage")?.getAttribute("data-slide") === "police");
  await page.evaluate(async () => {
    // The presenter side button is the user-facing SOS control in production.
    const button = document.querySelector(".story-side-sos");
    if (!button) throw new Error("SOS control missing");
  });
  await page.locator(".story-side-sos").focus();
  await page.keyboard.down("Space");
  await page.waitForTimeout(3100);
  await page.keyboard.up("Space");
  await phone.getByRole("region", { name: "Active SOS" }).waitFor();
  await phone.getByRole("button", { name: "Inbox", exact: true }).click();
  await phone.getByText("You answered the call", { exact: true }).waitFor();
  await page
    .getByRole("button", { name: "Phone connected", exact: true })
    .click();
  await page.getByRole("button", { name: "End session", exact: true }).click();
  await phone
    .getByText("Session ended", { exact: true })
    .waitFor({ timeout: 15000 });
  if (errors.length) throw new Error(`Browser errors: ${errors.join("; ")}`);
  const result = {
    url: base,
    passed: true,
    verifiedAt: new Date().toISOString(),
    checks: [
      "separate-browser pairing",
      "real Supabase realtime",
      "room isolation",
      "unauthenticated read denial",
      "server-only command authorization",
      "phone answer enables the police scene",
      "staged call separate from SOS; independent SOS retained",
      "refresh recovery",
      "hangup",
      "updates",
      "explicit session end",
    ],
    pageErrors: errors,
  };
  await writeFile(`${output}/result.json`, JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result));
} catch (e) {
  await page
    .screenshot({ path: `${output}/failure-desktop.png` })
    .catch(() => {});
  await phone
    .screenshot({ path: `${output}/failure-phone.png` })
    .catch(() => {});
  throw e;
} finally {
  if (otherRoom?.id)
    await browserRequest(page, `${base}/api/sessions/${otherRoom.id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${otherRoom.presenterToken}` },
    }).catch(() => {});
  if (room)
    await browserRequest(page, `${room.service}/api/sessions/${room.id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${room.token}` },
    }).catch(() => {});
  await browser.close();
}
