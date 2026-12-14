import { beforeAll, afterAll, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
let db: PGlite;
const room = "a".repeat(24),
  other = "b".repeat(24),
  host = "host-hash",
  phone = "phone-hash",
  uid = "11111111-1111-4111-8111-111111111111",
  otherUid = "22222222-2222-4222-8222-222222222222";
const connection = "c".repeat(24);
async function action(
  role: string,
  operation: string,
  payload: unknown = {},
  id = room,
) {
  const r = await db.query<{ state: any }>(
    "select public.wayhome_room_action($1,$2,$3,$4::jsonb) as state",
    [id, role, operation, JSON.stringify(payload)],
  );
  return r.rows[0].state;
}
const projection = (sequence = 1, key = "incident:1", callId = "call-1") => ({
  sequence,
  slide: { id: "sos", title: "Family alerted.", index: 8, total: 16 },
  incident: { key, active: true },
  call: { id: callId, incidentKey: key },
});
beforeAll(async () => {
  vi.unstubAllGlobals();
  db = new PGlite();
  await db.exec(
    `create role anon; create role authenticated; create role service_role; create schema auth; create table auth.users(id uuid primary key); insert into auth.users values('${uid}'),('${otherUid}'); create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$; grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;`,
  );
  await db.exec(
    await readFile(
      new URL(
        "../supabase/migrations/202612120001_wayhome_sessions.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  await db.exec(
    await readFile(
      new URL(
        "../supabase/migrations/202612140001_stage_script_calls.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  for (const id of [room, other])
    await db.query("select public.wayhome_create_room($1,$2,$3,$4)", [
      id,
      host,
      phone,
      id,
    ]);
}, 30000);
afterAll(async () => await db.close());
it("anonymous and unrelated authenticated clients cannot read room snapshots or call privileged functions", async () => {
  await db.exec("set role anon");
  await expect(
    db.query("select * from public.wayhome_room_snapshots"),
  ).rejects.toThrow();
  await expect(
    db.query("select public.wayhome_room_action('x','x','get')"),
  ).rejects.toThrow();
  await db.exec("reset role");
  await db.exec(
    `set request.jwt.claim.sub='${otherUid}'; set role authenticated`,
  );
  expect(
    (await db.query("select * from public.wayhome_room_snapshots")).rows,
  ).toEqual([]);
  await db.exec("reset role");
});
it("membership grants read access to exactly one room and permits no client writes", async () => {
  await action(host, "join", { userId: uid, connectionId: connection });
  await db.exec(`set request.jwt.claim.sub='${uid}';set role authenticated`);
  const result = await db.query<{ id: string }>(
    "select id from public.wayhome_room_snapshots",
  );
  expect(result.rows.map((r) => r.id)).toEqual([room]);
  await expect(
    db.query("update public.wayhome_room_snapshots set state='{}'::jsonb"),
  ).rejects.toThrow();
  await expect(
    db.query("select * from wayhome_private.rooms"),
  ).rejects.toThrow();
  await db.exec("reset role");
});
it("role enforcement and atomic answers preserve the active incident and reject stale calls", async () => {
  expect((await action(phone, "sync", projection())).status).toBe(403);
  await action(host, "sync", projection());
  const answer = await action(phone, "call", {
    action: "answer",
    callId: "call-1",
  });
  expect(answer.call.status).toBe("answered");
  expect(answer.incident.active).toBe(true);
  const again = await action(phone, "call", {
    action: "answer",
    callId: "call-1",
  });
  expect(again.revision).toBe(answer.revision);
  expect(
    (await action(phone, "call", { action: "decline", callId: "call-1" }))
      .status,
  ).toBe(409);
  await action(host, "sync", projection(2, "incident:2", "call-2"));
  expect(
    (await action(phone, "call", { action: "answer", callId: "call-1" }))
      .status,
  ).toBe(409);
  const stale = await action(host, "sync", projection(1));
  expect(stale.incident.key).toBe("incident:2");
});
it("presence leases expire, old leaves do not disconnect a refreshed screen, and offline answers fail", async () => {
  const next = "d".repeat(24);
  await action(host, "join", { userId: uid, connectionId: next });
  await action(host, "leave", { userId: uid, connectionId: connection });
  expect((await action(host, "get")).presenterOnline).toBe(true);
  await db.exec(
    `update wayhome_private.presence set seen_at=now()-interval '40 seconds' where room_id='${room}'`,
  );
  expect((await action(host, "get")).presenterOnline).toBe(false);
  expect(
    (await action(phone, "call", { action: "answer", callId: "call-2" }))
      .status,
  ).toBe(409);
});
it("ending a room revokes commands while allowing a final safe snapshot, expiry revokes reads", async () => {
  expect((await action(phone, "end")).status).toBe(403);
  const ended = await action(host, "end");
  expect(ended.ended).toBe(true);
  expect(ended.incident.active).toBe(true);
  expect(
    (await action(phone, "call", { action: "answer", callId: "call-2" }))
      .status,
  ).toBe(410);
  await db.exec(
    `update wayhome_private.rooms set expires_at=now()-interval '1 second' where id='${room}'`,
  );
  expect((await action(host, "get")).status).toBe(410);
  await db.exec(`set request.jwt.claim.sub='${uid}'; set role authenticated`);
  expect(
    (await db.query("select * from public.wayhome_room_snapshots")).rows,
  ).toEqual([]);
  await db.exec("reset role");
});

it("persisted stage calls are separate from SOS and invalidated by a new incident or scene", async () => {
  const stage = {
    sequence: 1,
    slide: { id: "call", title: "A health emergency.", index: 9, total: 14 },
    incident: { key: null, active: false },
    call: { id: "script-1", incidentKey: "script:1", kind: "script" },
  };
  await action(host, "join", { userId: uid, connectionId: connection }, other);
  await action(host, "sync", stage, other);
  const answer = await action(
    phone,
    "call",
    { action: "answer", callId: "script-1" },
    other,
  );
  expect(answer.call.status).toBe("answered");
  expect(answer.incident.active).toBe(false);
  await action(
    host,
    "sync",
    {
      ...stage,
      sequence: 2,
      slide: { ...stage.slide, id: "police" },
      call: null,
    },
    other,
  );
  expect(
    (
      await action(
        phone,
        "call",
        { action: "hangup", callId: "script-1" },
        other,
      )
    ).status,
  ).toBe(409);
  await action(
    host,
    "sync",
    { ...stage, sequence: 3, call: { ...stage.call, id: "script-2" } },
    other,
  );
  await action(
    host,
    "sync",
    {
      ...stage,
      sequence: 4,
      incident: { key: "sos:1", active: true },
      call: null,
    },
    other,
  );
  expect(
    (
      await action(
        phone,
        "call",
        { action: "answer", callId: "script-2" },
        other,
      )
    ).status,
  ).toBe(409);
  expect((await action(host, "get", {}, other)).incident.active).toBe(true);
});
