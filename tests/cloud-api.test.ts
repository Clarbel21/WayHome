import { createServer } from "node:http";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createCloudHandler } from "../server/cloud-session.mjs";
let server: ReturnType<typeof createServer>, base: string, db: any;
const credential = "a".repeat(43),
  id = "b".repeat(24);
beforeEach(async () => {
  db = {
    rpc: vi.fn().mockResolvedValue({ data: { id, revision: 1 }, error: null }),
    auth: {
      getUser: vi.fn().mockResolvedValue({
        data: { user: { id: "11111111-1111-4111-8111-111111111111" } },
        error: null,
      }),
    },
  };
  server = createServer(
    createCloudHandler({
      url: "https://wayhome.supabase.co",
      secretKey: "server-only-test",
      publishableKey: "public-test",
      client: db,
      allowedOrigins: ["https://clarbel21.github.io"],
    }),
  );
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  base = `http://127.0.0.1:${(server.address() as any).port}`;
});
afterEach(() => server.close());
const request = (path: string, method = "GET", body?: any, extra = {}) =>
  fetch(base + path, {
    method,
    headers: {
      Authorization: `Bearer ${credential}`,
      "Content-Type": "application/json",
      ...extra,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
it("creation exposes only the new room capabilities and public snapshot, never the service secret", async () => {
  const res = await request("/api/sessions", "POST");
  const data = await res.json();
  expect(res.status).toBe(201);
  expect(data.presenterToken).toHaveLength(43);
  expect(data.phoneToken).toHaveLength(43);
  expect(JSON.stringify(data)).not.toContain("server-only-test");
  const args = db.rpc.mock.calls[0][1];
  expect(args.p_presenter_hash).toHaveLength(64);
  expect(args.p_presenter_hash).not.toBe(data.presenterToken);
  expect(args.p_rate_key).toHaveLength(64);
});
it("browser transport configuration contains only public Supabase credentials", async () => {
  const res = await request(`/api/sessions/${id}/stream`);
  const data = await res.json();
  expect(data.transport).toBe("supabase");
  expect(data.publishableKey).toBe("public-test");
  expect(JSON.stringify(data)).not.toContain("server-only-test");
});
it("a join binds membership to a verified guest identity rather than a client-provided user ID", async () => {
  await request(
    `/api/sessions/${id}/join`,
    "POST",
    { connectionId: "c".repeat(24), userId: "forged" },
    { "X-Supabase-Access-Token": "guest-access" },
  );
  expect(db.auth.getUser).toHaveBeenCalledWith("guest-access");
  expect(db.rpc.mock.calls[0][1].p_payload.userId).toBe(
    "11111111-1111-4111-8111-111111111111",
  );
  db.auth.getUser.mockResolvedValue({ data: { user: null }, error: {} });
  expect(
    (
      await request(
        `/api/sessions/${id}/join`,
        "POST",
        { connectionId: "c".repeat(24) },
        { "X-Supabase-Access-Token": "invalid" },
      )
    ).status,
  ).toBe(401);
});
it("invalid origins, oversized payloads and malformed calls fail before database writes", async () => {
  expect(
    (
      await request(
        "/api/sessions",
        "POST",
        {},
        { Origin: "https://untrusted.example" },
      )
    ).status,
  ).toBe(403);
  expect(
    (
      await request(`/api/sessions/${id}/call`, "POST", {
        action: "resolve",
        callId: "x",
      })
    ).status,
  ).toBe(400);
  expect(
    (await request(`/api/sessions/${id}/sync`, "POST", { a: "x".repeat(9000) }))
      .status,
  ).toBe(413);
  expect(db.rpc).not.toHaveBeenCalled();
});
it("database role/expiry conflicts retain their intended HTTP status", async () => {
  db.rpc.mockResolvedValue({
    data: { status: 410, error: "Expired demo" },
    error: null,
  });
  const res = await request(`/api/sessions/${id}`);
  expect(res.status).toBe(410);
  expect((await res.json()).error).toBe("Expired demo");
});

it("the published Pages frontend gets scoped CORS without bypassing room authentication", async () => {
  const headers = { Origin: "https://clarbel21.github.io" };
  const preflight = await request(
    `/api/sessions/${id}/join`,
    "OPTIONS",
    undefined,
    headers,
  );
  expect(preflight.status).toBe(204);
  expect(preflight.headers.get("Access-Control-Allow-Origin")).toBe(
    headers.Origin,
  );
  expect(preflight.headers.get("Access-Control-Allow-Headers")).toContain(
    "X-Supabase-Access-Token",
  );
  expect(db.rpc).not.toHaveBeenCalled();
  const get = await request(
    `/api/sessions/${id}/stream`,
    "GET",
    undefined,
    headers,
  );
  expect(get.status).toBe(200);
  expect(get.headers.get("Access-Control-Allow-Origin")).toBe(headers.Origin);
  const forbidden = await request(
    `/api/sessions/${id}/join`,
    "POST",
    { connectionId: "c".repeat(24) },
    headers,
  );
  expect(forbidden.status).toBe(401);
  const other = await request(
    `/api/sessions/${id}/join`,
    "OPTIONS",
    undefined,
    { Origin: "https://untrusted.example" },
  );
  expect(other.status).toBe(403);
  expect(other.headers.get("Access-Control-Allow-Origin")).toBeNull();
});
