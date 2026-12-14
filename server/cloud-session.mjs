import { createClient } from "@supabase/supabase-js";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { validateProjection } from "./session-validation.mjs";
const hash = (value) => createHash("sha256").update(value).digest("hex");
const fail = (status, message) => Object.assign(new Error(message), { status });
const hex = () => randomBytes(12).toString("hex");
export function createCloudHandler({
  url,
  secretKey,
  publishableKey,
  client,
  allowedOrigins = [],
} = {}) {
  const db =
    client ||
    (url && secretKey
      ? createClient(url, secretKey, {
          auth: { persistSession: false, autoRefreshToken: false },
        })
      : null);
  async function rpc(name, args) {
    const { data, error } = await db.rpc(name, args);
    if (error)
      throw fail(
        503,
        "The demo database is unavailable. Check the project setup.",
      );
    if (data?.error) throw fail(data.status || 400, data.error);
    return data;
  }
  return async (req, res) => {
    const send = (status, data) => {
      res.statusCode = status;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(data));
    };
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Content-Type-Options", "nosniff");
    try {
      if (!db || !url || !publishableKey)
        throw fail(503, "Cloud connection is not configured yet.");
      const path = new URL(req.url, "https://localhost").pathname;
      if (path === "/api/health" && req.method === "GET")
        return send(200, { ok: true, protocol: 1, transport: "supabase" });
      const origin = req.headers.origin;
      if (
        origin &&
        ![
          `https://${req.headers.host}`,
          `http://${req.headers.host}`,
          ...allowedOrigins,
        ].includes(origin)
      )
        throw fail(403, "Use this website to join the session.");
      if (origin) {
        res.setHeader("Access-Control-Allow-Origin", origin);
        res.setHeader("Vary", "Origin");
      }
      res.setHeader(
        "Access-Control-Allow-Headers",
        "Authorization, Content-Type, X-Supabase-Access-Token",
      );
      res.setHeader(
        "Access-Control-Allow-Methods",
        "GET, POST, DELETE, OPTIONS",
      );
      if (req.method === "OPTIONS") {
        res.statusCode = 204;
        res.end();
        return;
      }
      let body = {};
      if (req.method === "POST") {
        if (
          req.headers["content-type"] &&
          !req.headers["content-type"].startsWith("application/json")
        )
          throw fail(415, "Use application/json.");
        if (req.body !== undefined)
          body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
        else {
          let text = "";
          for await (const chunk of req) {
            text += chunk;
            if (Buffer.byteLength(text) > 8192)
              throw fail(413, "Update too large.");
          }
          body = text ? JSON.parse(text) : {};
        }
        if (
          !body ||
          typeof body !== "object" ||
          Buffer.byteLength(JSON.stringify(body)) > 8192
        )
          throw fail(400, "Invalid request body.");
      }
      if (path === "/api/sessions" && req.method === "POST") {
        const id = hex(),
          presenterToken = randomBytes(32).toString("base64url"),
          phoneToken = randomBytes(32).toString("base64url");
        const ip =
          req.headers["x-forwarded-for"]?.split(",")[0] ||
          req.socket?.remoteAddress ||
          "unknown";
        const snapshot = await rpc("wayhome_create_room", {
          p_id: id,
          p_presenter_hash: hash(presenterToken),
          p_phone_hash: hash(phoneToken),
          p_rate_key: createHmac("sha256", secretKey).update(ip).digest("hex"),
        });
        return send(201, { id, presenterToken, phoneToken, snapshot });
      }
      const match = path.match(
        /^\/api\/sessions\/([a-f0-9]{24})(?:\/(stream|sync|call|join|pulse|leave))?$/,
      );
      if (!match) throw fail(404, "Endpoint not found.");
      const credential = req.headers.authorization?.replace(/^Bearer /, "");
      if (!/^[A-Za-z0-9_-]{43}$/.test(credential || ""))
        throw fail(401, "Invalid session link.");
      const part = match[2];
      let action;
      if (req.method === "GET" && !part) action = "get";
      else if (req.method === "GET" && part === "stream") action = "get";
      else if (req.method === "DELETE" && !part) action = "end";
      else if (
        req.method === "POST" &&
        ["sync", "call", "join", "pulse", "leave"].includes(part)
      )
        action = part;
      else throw fail(405, "Method not allowed.");
      if (action === "sync") {
        if (!Number.isSafeInteger(body.sequence) || body.sequence < 1)
          throw fail(400, "Invalid update sequence.");
        body = { ...validateProjection(body), sequence: body.sequence };
      }
      if (
        action === "call" &&
        (!["answer", "decline", "hangup"].includes(body.action) ||
          typeof body.callId !== "string" ||
          body.callId.length > 160)
      )
        throw fail(400, "Invalid call action.");
      if (["join", "pulse", "leave"].includes(action)) {
        if (!/^[a-f0-9]{24}$/.test(body.connectionId || ""))
          throw fail(400, "Invalid connection.");
        if (action === "join") {
          const access = req.headers["x-supabase-access-token"];
          if (!access)
            throw fail(401, "Join the demo again to authorize this screen.");
          const { data, error } = await db.auth.getUser(access);
          if (error || !data.user)
            throw fail(
              401,
              "The phone session authorization expired. Join again.",
            );
          body = { userId: data.user.id, connectionId: body.connectionId };
        } else if (!/^[a-f0-9-]{36}$/.test(body.userId || ""))
          throw fail(400, "Invalid connection identity.");
      }
      const snapshot = await rpc("wayhome_room_action", {
        p_id: match[1],
        p_hash: hash(credential),
        p_action: action,
        p_payload: body,
      });
      if (part === "stream")
        return send(200, {
          transport: "supabase",
          url,
          publishableKey,
          snapshot,
        });
      return send(200, snapshot);
    } catch (e) {
      send(e.status || (e instanceof SyntaxError ? 400 : 500), {
        error:
          e.status || e instanceof SyntaxError
            ? e.message
            : "Cloud connection unavailable. Try again.",
      });
    }
  };
}
