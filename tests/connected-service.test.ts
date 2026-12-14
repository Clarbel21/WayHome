import { afterEach, beforeEach, expect, it } from "vitest";
import { createSessionService } from "../server/session-service.mjs";
let app: ReturnType<typeof createSessionService>, base: string;
const controllers: AbortController[] = [];
beforeEach(async () => {
  app = createSessionService({
    allowedOrigins: ["https://slides.example"],
    ttlMs: 60000,
  });
  await new Promise<void>((r, reject) => {
    app.server.once("error", reject);
    app.server.listen(0, "127.0.0.1", r);
  });
  base = `http://127.0.0.1:${(app.server.address() as { port: number }).port}`;
});
afterEach(() => {
  controllers.splice(0).forEach((c) => c.abort());
  app.close();
});
const create = async () =>
  (await fetch(`${base}/api/sessions`, { method: "POST" })).json();
async function send(
  s: any,
  role: "presenter" | "phone",
  path: string,
  data?: unknown,
  method = "POST",
) {
  return fetch(`${base}/api/sessions/${s.id}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${role === "presenter" ? s.presenterToken : s.phoneToken}`,
      "Content-Type": "application/json",
    },
    ...(data ? { body: JSON.stringify(data) } : {}),
  });
}
async function stream(s: any, role: "presenter" | "phone") {
  const controller = new AbortController();
  controllers.push(controller);
  const res = await fetch(`${base}/api/sessions/${s.id}/stream`, {
    headers: {
      Authorization: `Bearer ${role === "presenter" ? s.presenterToken : s.phoneToken}`,
    },
    signal: controller.signal,
  });
  const reader = res.body!.getReader();
  await reader.read();
  return reader;
}
const projection = (sequence = 1, key = "incident:1", callId = "call-1") => ({
  sequence,
  slide: { id: "sos", title: "Family alerted.", index: 8, total: 16 },
  incident: { key, active: true },
  call: { id: callId, incidentKey: key },
});
it("two independent screens receive a real call event and one authoritative answer without resolving SOS", async () => {
  const s = await create();
  await stream(s, "presenter");
  const phone = await stream(s, "phone");
  expect((await send(s, "presenter", "/sync", projection())).status).toBe(200);
  const event = new TextDecoder().decode((await phone.read()).value);
  expect(event).toContain('"status":"ringing"');
  const response = await send(s, "phone", "/call", {
    action: "answer",
    callId: "call-1",
  });
  const state = await response.json();
  expect(state.call.status).toBe("answered");
  expect(state.call.answeredAt).toBeTypeOf("number");
  expect(state.incident.active).toBe(true);
  const again = await (
    await send(s, "phone", "/call", { action: "answer", callId: "call-1" })
  ).json();
  expect(again.revision).toBe(state.revision);
  const competing = await send(s, "phone", "/call", {
    action: "decline",
    callId: "call-1",
  });
  expect(competing.status).toBe(409);
  const echo = await (
    await send(s, "presenter", "/sync", projection(2))
  ).json();
  expect(echo.call.status).toBe("answered");
});
it("role credentials and room isolation prevent arbitrary writes and safety resolution", async () => {
  const s = await create(),
    other = await create();
  expect(
    (
      await fetch(`${base}/api/sessions/${s.id}`, {
        headers: { Authorization: `Bearer ${other.phoneToken}` },
      })
    ).status,
  ).toBe(401);
  expect((await send(s, "phone", "/sync", projection())).status).toBe(403);
  expect((await send(s, "phone", "", undefined, "DELETE")).status).toBe(403);
  expect(
    (await send(s, "phone", "/call", { action: "resolve", callId: "call-1" }))
      .status,
  ).toBe(400);
  const denied = await fetch(`${base}/api/sessions`, {
    method: "POST",
    headers: { Origin: "https://untrusted.example" },
  });
  expect(denied.status).toBe(403);
  const ok = await fetch(`${base}/api/health`, {
    headers: { Origin: "https://slides.example" },
  });
  expect(ok.headers.get("Access-Control-Allow-Origin")).toBe(
    "https://slides.example",
  );
});
it("old updates and old call responses cannot rewind a newer incident", async () => {
  const s = await create();
  await stream(s, "presenter");
  await send(s, "presenter", "/sync", projection(10));
  await send(s, "presenter", "/sync", projection(11, "incident:2", "call-2"));
  const stale = await (
    await send(s, "presenter", "/sync", projection(9))
  ).json();
  expect(stale.incident.key).toBe("incident:2");
  expect(
    (await send(s, "phone", "/call", { action: "answer", callId: "call-1" }))
      .status,
  ).toBe(409);
  const answer = await (
    await send(s, "phone", "/call", { action: "answer", callId: "call-2" })
  ).json();
  expect(answer.incident.active).toBe(true);
});
it("decline, retry, hangup and session end remain explicit and preserve the incident", async () => {
  const s = await create();
  await stream(s, "presenter");
  await send(s, "presenter", "/sync", projection());
  expect(
    (
      await (
        await send(s, "phone", "/call", { action: "decline", callId: "call-1" })
      ).json()
    ).call.status,
  ).toBe("declined");
  await send(s, "presenter", "/sync", projection(2, "incident:1", "retry"));
  await send(s, "phone", "/call", { action: "answer", callId: "retry" });
  const hung = await (
    await send(s, "phone", "/call", { action: "hangup", callId: "retry" })
  ).json();
  expect(hung.call.status).toBe("ended");
  expect(hung.incident.active).toBe(true);
  const ended = await (
    await send(s, "presenter", "", undefined, "DELETE")
  ).json();
  expect(ended.ended).toBe(true);
  expect(ended.incident.active).toBe(true);
  expect(
    (await send(s, "phone", "/call", { action: "answer", callId: "retry" }))
      .status,
  ).toBe(410);
});
it("invalid data, expired sessions and answers while presenter is absent fail visibly", async () => {
  const s = await create();
  expect(
    (
      await send(s, "presenter", "/sync", {
        ...projection(),
        incident: { key: "x", active: true },
      })
    ).status,
  ).toBe(400);
  await send(s, "presenter", "/sync", projection());
  expect(
    (await send(s, "phone", "/call", { action: "answer", callId: "call-1" }))
      .status,
  ).toBe(409);
  expect(
    (
      await send(s, "presenter", "/sync", {
        ...projection(2),
        call: { id: "x".repeat(9000), incidentKey: "incident:1" },
      })
    ).status,
  ).toBe(413);
  app.sessions.get(s.id).expiresAt = Date.now() - 1;
  expect((await send(s, "phone", "", undefined, "GET")).status).toBe(410);
});

it("stage-script calls need no SOS, reject stale scenes and give a newer SOS priority", async () => {
  const s = await create();
  await stream(s, "presenter");
  const stage = {
    sequence: 1,
    slide: { id: "call", title: "A health emergency.", index: 9, total: 14 },
    incident: { key: null, active: false },
    call: { id: "script-1", incidentKey: "script:1", kind: "script" },
  };
  expect((await send(s, "presenter", "/sync", stage)).status).toBe(200);
  const answer = await (
    await send(s, "phone", "/call", { action: "answer", callId: "script-1" })
  ).json();
  expect(answer.call.status).toBe("answered");
  expect(answer.incident).toEqual({ key: null, active: false });
  await send(s, "presenter", "/sync", {
    ...stage,
    sequence: 2,
    slide: { ...stage.slide, id: "police" },
    call: null,
  });
  expect(
    (await send(s, "phone", "/call", { action: "hangup", callId: "script-1" }))
      .status,
  ).toBe(409);
  expect(
    (
      await send(s, "presenter", "/sync", {
        ...stage,
        sequence: 3,
        incident: { key: "sos:1", active: true },
      })
    ).status,
  ).toBe(400);
  await send(s, "presenter", "/sync", {
    ...stage,
    sequence: 4,
    incident: { key: "sos:1", active: true },
    call: null,
  });
  const current = await (await send(s, "phone", "", undefined, "GET")).json();
  expect(current.incident.active).toBe(true);
  expect(
    (await send(s, "phone", "/call", { action: "answer", callId: "script-1" }))
      .status,
  ).toBe(409);
});
