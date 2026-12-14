import { validateProjection, currentCall } from "./session-validation.mjs";
import { createServer } from "node:http";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { resolve, extname, sep } from "node:path";
import { fileURLToPath } from "node:url";

const token = () => randomBytes(32).toString("base64url");
const id = () => randomBytes(12).toString("hex");
const fail = (status, message) => Object.assign(new Error(message), { status });
const short = (s, max = 160) =>
  typeof s === "string" && s.length > 0 && s.length <= max;
const equal = (a, b) =>
  typeof a === "string" &&
  /^[A-Za-z0-9_-]{43}$/.test(a) &&
  a.length === b.length &&
  timingSafeEqual(Buffer.from(a), Buffer.from(b));

export function createSessionService({
  ttlMs = 4 * 60 * 60 * 1000,
  staticDir = resolve("dist"),
  allowedOrigins = [],
  maxSessions = 200,
} = {}) {
  const sessions = new Map(),
    limits = new Map(),
    streams = new Set();
  function snapshot(s) {
    return {
      id: s.id,
      revision: s.revision,
      expiresAt: s.expiresAt,
      ended: s.ended,
      presenterOnline: [...s.clients].some((c) => c.role === "presenter"),
      phoneOnline: [...s.clients].some((c) => c.role === "phone"),
      slide: s.slide,
      incident: s.incident,
      call: s.call,
      activity: s.activity,
    };
  }
  function send(s) {
    s.revision++;
    const data = JSON.stringify(snapshot(s)) + "\n";
    for (const c of s.clients) if (!c.res.write(data)) c.res.destroy();
  }
  function log(s, text) {
    s.activity = [{ id: id(), text, at: Date.now() }, ...s.activity].slice(
      0,
      20,
    );
  }
  function end(s, text = "Demo session ended") {
    if (s.ended) return;
    s.ended = true;
    if (s.call) s.call = { ...s.call, status: "ended" };
    log(s, text);
    send(s);
    for (const c of [...s.clients]) c.res.end();
  }
  function throttle(key, count, windowMs) {
    const now = Date.now();
    let entry = limits.get(key);
    if (!entry || now > entry.until) {
      entry = { count: 0, until: now + windowMs };
      limits.set(key, entry);
    }
    if (++entry.count > count)
      throw fail(429, "Too many requests. Try again shortly.");
  }
  async function body(req) {
    if (!req.headers["content-type"]?.startsWith("application/json"))
      throw fail(415, "Use application/json.");
    let raw = "";
    for await (const part of req) {
      raw += part;
      if (Buffer.byteLength(raw) > 8192) throw fail(413, "Update too large.");
    }
    try {
      return JSON.parse(raw);
    } catch {
      throw fail(400, "Invalid JSON.");
    }
  }
  function json(res, status, data) {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(data));
  }
  const server = createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    const origin = req.headers.origin;
    const ownOrigins = [
      `http://${req.headers.host}`,
      `https://${req.headers.host}`,
    ];
    const localOrigin =
      origin &&
      /^http:\/\/(localhost|127\.0\.0\.1):(5173|5176|4173)$/.test(origin);
    const permitted =
      !origin ||
      ownOrigins.includes(origin) ||
      allowedOrigins.includes(origin) ||
      localOrigin;
    if (!permitted)
      return json(res, 403, {
        error: "This website is not allowed to connect.",
      });
    if (origin) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
    }
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Authorization, Content-Type",
    );
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }
    try {
      const url = new URL(req.url, "http://localhost");
      if (url.pathname === "/api/health" && req.method === "GET")
        return json(res, 200, { ok: true, protocol: 1 });
      if (url.pathname === "/api/sessions" && req.method === "POST") {
        // Direct peer address only: untrusted forwarded IPs cannot bypass limits.
        throttle(`create:${req.socket.remoteAddress}`, 20, 3600000);
        if (sessions.size >= maxSessions)
          throw fail(503, "Demo service is busy. Please try again later.");
        const s = {
          id: id(),
          presenterToken: token(),
          phoneToken: token(),
          revision: 0,
          expiresAt: Date.now() + ttlMs,
          ended: false,
          clients: new Set(),
          slide: {
            id: "promise",
            title: "Ready when you are.",
            index: 0,
            total: 16,
          },
          incident: { key: null, active: false },
          call: null,
          activity: [],
          hostSequence: 0,
        };
        sessions.set(s.id, s);
        log(s, "Demo session created");
        return json(res, 201, {
          id: s.id,
          presenterToken: s.presenterToken,
          phoneToken: s.phoneToken,
          snapshot: snapshot(s),
        });
      }
      const match = url.pathname.match(
        /^\/api\/sessions\/([a-f0-9]{24})(?:\/(stream|sync|call))?$/,
      );
      if (match) {
        const s = sessions.get(match[1]);
        if (!s || s.expiresAt <= Date.now())
          throw fail(410, "This demo session has expired. Scan a new QR code.");
        const credential = req.headers.authorization?.replace(/^Bearer /, "");
        const role = equal(credential, s.presenterToken)
          ? "presenter"
          : equal(credential, s.phoneToken)
            ? "phone"
            : null;
        if (!role)
          throw fail(
            401,
            "This session link is invalid. Scan the QR code again.",
          );
        const action = match[2];
        if (s.ended && action !== undefined)
          throw fail(410, "This demo session has ended.");
        if (req.method === "GET" && !action) return json(res, 200, snapshot(s));
        if (req.method === "GET" && action === "stream") {
          if (s.clients.size >= 8)
            throw fail(
              429,
              "Too many connected screens. Close an unused screen.",
            );
          res.writeHead(200, {
            "Content-Type": "application/x-ndjson",
            "X-Accel-Buffering": "no",
            Connection: "keep-alive",
          });
          const client = { role, res };
          s.clients.add(client);
          streams.add(res);
          send(s);
          res.on("close", () => {
            streams.delete(res);
            s.clients.delete(client);
            if (!s.ended) send(s);
          });
          return;
        }
        throttle(`actions:${s.id}:${role}`, 240, 60000);
        if (req.method === "DELETE" && !action && role === "presenter") {
          end(s);
          return json(res, 200, snapshot(s));
        }
        if (
          req.method === "POST" &&
          action === "sync" &&
          role === "presenter"
        ) {
          const b = await body(req);
          if (!b || typeof b !== "object")
            throw fail(400, "Invalid request body.");
          if (!Number.isSafeInteger(b.sequence) || b.sequence <= 0)
            throw fail(400, "Invalid update sequence.");
          // Retries are idempotent; older in-flight writes cannot rewind the room.
          if (b.sequence <= s.hostSequence) return json(res, 200, snapshot(s));
          const p = validateProjection(b);
          s.hostSequence = b.sequence;
          const changedSlide = s.slide.id !== p.slide.id;
          s.slide = p.slide;
          if (
            p.incident.active &&
            (!s.incident.active || s.incident.key !== p.incident.key)
          )
            log(s, "Simulated SOS requested · caregiver review required");
          else if (s.incident.active && !p.incident.active)
            log(s, "Presenter recorded explicit caregiver resolution");
          s.incident = p.incident;
          if (p.call && (!s.call || s.call.id !== p.call.id)) {
            s.call = { ...p.call, status: "ringing", answeredAt: null };
            log(s, "Incoming simulated call");
          } else if (!p.call && s.call && s.call.status !== "ended") {
            s.call = { ...s.call, status: "ended" };
            log(s, "Simulated call ended");
          }
          if (changedSlide) log(s, `Presentation: ${p.slide.title}`);
          send(s);
          return json(res, 200, snapshot(s));
        }
        if (req.method === "POST" && action === "call" && role === "phone") {
          const b = await body(req);
          if (!b || typeof b !== "object")
            throw fail(400, "Invalid request body.");
          if (
            !["answer", "decline", "hangup"].includes(b.action) ||
            !short(b.callId)
          )
            throw fail(400, "Invalid call action.");
          if (!s.call || b.callId !== s.call.id || !currentCall(s))
            throw fail(409, "This call is no longer current.");
          if (![...s.clients].some((c) => c.role === "presenter"))
            throw fail(409, "The presenter is offline. Wait for reconnection.");
          const target = {
            answer: "answered",
            decline: "declined",
            hangup: "ended",
          }[b.action];
          if (s.call.status === target) return json(res, 200, snapshot(s));
          if (
            (b.action === "hangup" && s.call.status !== "answered") ||
            (b.action !== "hangup" && s.call.status !== "ringing")
          )
            throw fail(409, "This call has already changed.");
          s.call = {
            ...s.call,
            status: target,
            answeredAt: b.action === "answer" ? Date.now() : s.call.answeredAt,
          };
          log(
            s,
            {
              answer: "Caregiver answered",
              decline: "Call declined",
              hangup: "Call ended",
            }[b.action] +
              (s.incident.active ? " · SOS remains active" : " · stage script"),
          );
          send(s);
          return json(res, 200, snapshot(s));
        }
        throw fail(403, "This screen cannot perform that action.");
      }
      if (url.pathname.startsWith("/api/"))
        throw fail(404, "Endpoint not found.");
      if (req.method !== "GET" && req.method !== "HEAD")
        throw fail(405, "Method not allowed.");
      const path = resolve(
        staticDir,
        "." +
          decodeURIComponent(
            url.pathname === "/" ? "/index.html" : url.pathname,
          ),
      );
      if (!path.startsWith(resolve(staticDir) + sep))
        throw fail(403, "Invalid file path.");
      const info = await stat(path).catch(() => null);
      if (!info?.isFile()) throw fail(404, "Page not found.");
      const types = {
        ".html": "text/html",
        ".js": "text/javascript",
        ".css": "text/css",
        ".json": "application/json",
        ".webmanifest": "application/manifest+json",
        ".svg": "image/svg+xml",
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".mp3": "audio/mpeg",
        ".zip": "application/zip",
      };
      res.setHeader(
        "Content-Type",
        types[extname(path)] ?? "application/octet-stream",
      );
      if (url.pathname.startsWith("/assets/"))
        res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      res.end(req.method === "HEAD" ? undefined : await readFile(path));
    } catch (error) {
      if (!res.headersSent)
        json(res, error.status ?? 500, {
          error: error.status
            ? error.message
            : "The demo service is unavailable. Try reconnecting.",
        });
      else res.end();
    }
  });
  server.requestTimeout = 15000;
  server.headersTimeout = 10000;
  const heartbeat = setInterval(() => {
    for (const [key, s] of sessions) {
      if (s.expiresAt <= Date.now()) {
        end(s, "Demo session expired");
        sessions.delete(key);
      } else
        for (const c of s.clients)
          if (!c.res.write(JSON.stringify({ heartbeat: Date.now() }) + "\n"))
            c.res.destroy();
    }
    for (const [key, entry] of limits)
      if (Date.now() > entry.until) limits.delete(key);
  }, 8000);
  heartbeat.unref();
  return {
    server,
    sessions,
    close: () => {
      clearInterval(heartbeat);
      for (const res of streams) res.destroy();
      server.close();
    },
  };
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const app = createSessionService({
    allowedOrigins: (process.env.ALLOWED_ORIGINS ?? "")
      .split(",")
      .filter(Boolean),
  });
  app.server.listen(Number(process.env.PORT ?? 8787), "0.0.0.0", () =>
    console.log("WayHome session service ready."),
  );
  for (const signal of ["SIGTERM", "SIGINT"])
    process.on(signal, () => {
      app.close();
    });
}
