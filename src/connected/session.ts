import { create } from "zustand";
import type { SessionCredentials, SessionSnapshot, Projection } from "./types";
const KEY = "wayhome-demo-connection-v1";
interface Connection {
  credentials: SessionCredentials | null;
  snapshot: SessionSnapshot | null;
  status: "idle" | "connecting" | "online" | "reconnecting" | "ended" | "error";
  error: string;
}
export const useConnection = create<Connection>(() => ({
  credentials: null,
  snapshot: null,
  status: "idle",
  error: "",
}));
export function serviceUrl(
  value = import.meta.env.VITE_SESSION_SERVICE_URL || window.location.origin,
) {
  const url = new URL(value);
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== "/"
  )
    throw new Error(
      "Use the service's origin, such as https://demo.example.com.",
    );
  if (
    url.protocol !== "https:" &&
    !(
      url.protocol === "http:" &&
      (url.hostname === "localhost" ||
        url.hostname === "127.0.0.1" ||
        /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(url.hostname))
    )
  )
    throw new Error(
      "The session service needs HTTPS, or a local network address for rehearsal.",
    );
  return url.origin;
}
function remember(c: SessionCredentials | null) {
  try {
    c
      ? sessionStorage.setItem(KEY, JSON.stringify(c))
      : sessionStorage.removeItem(KEY);
  } catch {
    /* An open session still works without storage. */
  }
}
export function savedConnection(role: SessionCredentials["role"]) {
  try {
    const c = JSON.parse(sessionStorage.getItem(KEY) || "null");
    if (
      c?.role === role &&
      /^[a-f0-9]{24}$/.test(c.id) &&
      /^[A-Za-z0-9_-]{43}$/.test(c.token)
    )
      return { ...c, service: serviceUrl(c.service) } as SessionCredentials;
  } catch {
    /* Invalid or unavailable storage. */
  }
  return null;
}
export function phoneLink(c: SessionCredentials) {
  const url = new URL(import.meta.env.BASE_URL, window.location.href);
  url.hash = `/phone?session=${c.id}&key=${c.phoneToken}&service=${encodeURIComponent(c.service)}`;
  return url.href;
}
export function parsePhoneLink() {
  const params = new URLSearchParams(window.location.hash.split("?")[1]);
  if (!params.has("session")) return savedConnection("phone");
  const id = params.get("session") || "",
    token = params.get("key") || "";
  if (!/^[a-f0-9]{24}$/.test(id) || !/^[A-Za-z0-9_-]{43}$/.test(token))
    throw new Error("This pairing link is incomplete. Scan a new QR code.");
  return {
    id,
    token,
    role: "phone",
    service: serviceUrl(params.get("service") || undefined),
  } as SessionCredentials;
}
class ServiceError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
async function request(
  c: SessionCredentials,
  path: string,
  method = "GET",
  body?: unknown,
) {
  const res = await fetch(`${c.service}/api/sessions/${c.id}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${c.token}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(12000),
    credentials: "omit",
    cache: "no-store",
  });
  const value = await res.json();
  if (!res.ok)
    throw new ServiceError(
      value.error || "Could not connect to the demo service.",
      res.status,
    );
  return value as SessionSnapshot;
}
export function applySnapshot(snapshot: SessionSnapshot) {
  const state = useConnection.getState();
  if (
    snapshot.id !== state.credentials?.id ||
    snapshot.revision < (state.snapshot?.revision ?? -1)
  )
    return;
  useConnection.setState({
    snapshot,
    ...(snapshot.ended
      ? {
          status: "ended",
          error:
            "This demo session has ended. Start a new session to reconnect.",
        }
      : {}),
  });
}
let stopStream: (() => void) | null = null;
export function connect(c: SessionCredentials) {
  stopStream?.();
  remember(c);
  useConnection.setState({
    credentials: c,
    snapshot: null,
    status: "connecting",
    error: "",
  });
  const controller = new AbortController();
  let delay: ReturnType<typeof setTimeout> | undefined;
  let readerAbort: AbortController | null = null;
  const wake = () => {
    if (!document.hidden) readerAbort?.abort();
  };
  const offline = () => {
    useConnection.setState({
      status: "reconnecting",
      error: "You’re offline. Reconnect to resume the demo.",
    });
    readerAbort?.abort();
  };
  window.addEventListener("offline", offline);
  window.addEventListener("online", wake);
  document.addEventListener("visibilitychange", wake);
  const run = async () => {
    while (!controller.signal.aborted) {
      readerAbort = new AbortController();
      const abort = () => readerAbort?.abort();
      controller.signal.addEventListener("abort", abort, { once: true });
      let watchdog: ReturnType<typeof setTimeout> | undefined;
      const touch = () => {
        clearTimeout(watchdog);
        watchdog = setTimeout(() => readerAbort?.abort(), 25000);
      };
      try {
        touch();
        const res = await fetch(`${c.service}/api/sessions/${c.id}/stream`, {
          headers: { Authorization: `Bearer ${c.token}` },
          signal: readerAbort.signal,
          cache: "no-store",
          credentials: "omit",
        });
        if (!res.ok) {
          const e = await res.json();
          throw new ServiceError(e.error, res.status);
        }
        if (res.headers.get("content-type")?.includes("application/json")) {
          const config = await res.json();
          if (config.transport !== "supabase")
            throw new Error("Unknown cloud connection.");
          clearTimeout(watchdog);
          const { streamSupabase } = await import("./supabaseTransport");
          await streamSupabase(
            c,
            config,
            readerAbort.signal,
            applySnapshot,
            () => {
              if (!controller.signal.aborted)
                useConnection.setState({ status: "online", error: "" });
            },
          );
          if (useConnection.getState().snapshot?.ended) return;
          throw new Error("Cloud connection closed.");
        }
        const reader = res.body!.getReader(),
          decoder = new TextDecoder();
        let buffer = "";
        while (!controller.signal.aborted) {
          const { value, done } = await reader.read();
          if (controller.signal.aborted) return;
          if (done) break;
          touch();
          buffer += decoder.decode(value, { stream: true });
          let split;
          while ((split = buffer.indexOf("\n")) >= 0) {
            const line = buffer.slice(0, split);
            buffer = buffer.slice(split + 1);
            if (!line.trim()) continue;
            const data = JSON.parse(line);
            if (data.id) {
              applySnapshot(data);
              if (data.ended) return;
              useConnection.setState({ status: "online", error: "" });
            }
          }
        }
      } catch (e) {
        if (controller.signal.aborted) return;
        if (
          (e instanceof ServiceError ||
            (e instanceof Error && "status" in e)) &&
          [401, 403, 410].includes((e as ServiceError).status)
        ) {
          remember(null);
          useConnection.setState({ status: "ended", error: e.message });
          return;
        }
      } finally {
        clearTimeout(watchdog);
        controller.signal.removeEventListener("abort", abort);
        readerAbort?.abort();
      }
      if (controller.signal.aborted) return;
      useConnection.setState({
        status: "reconnecting",
        error: "Connection interrupted. Reconnecting…",
      });
      await new Promise<void>((resolve) => {
        const finish = () => {
          clearTimeout(delay);
          controller.signal.removeEventListener("abort", finish);
          resolve();
        };
        delay = setTimeout(finish, 1500);
        controller.signal.addEventListener("abort", finish, { once: true });
      });
    }
  };
  void run();
  const stop = () => {
    controller.abort();
    clearTimeout(delay);
    window.removeEventListener("offline", offline);
    window.removeEventListener("online", wake);
    document.removeEventListener("visibilitychange", wake);
  };
  stopStream = stop;
  return stop;
}
export async function createSession(service: string) {
  const origin = serviceUrl(service);
  const response = await fetch(`${origin}/api/sessions`, {
    method: "POST",
    signal: AbortSignal.timeout(15000),
    credentials: "omit",
    cache: "no-store",
  });
  const data = await response.json();
  if (!response.ok)
    throw new Error(data.error || "Could not create a session.");
  const c: SessionCredentials = {
    id: data.id,
    token: data.presenterToken,
    phoneToken: data.phoneToken,
    role: "presenter",
    service: origin,
  };
  connect(c);
  applySnapshot(data.snapshot);
  return c;
}
let sequence = Date.now() * 100;
export async function publish(c: SessionCredentials, projection: Projection) {
  const snapshot = await request(c, "/sync", "POST", {
    ...projection,
    sequence: ++sequence,
  });
  applySnapshot(snapshot);
}
export async function callAction(
  action: "answer" | "decline" | "hangup",
  callId: string,
) {
  const c = useConnection.getState().credentials;
  if (!c) throw new Error("Join a demo session first.");
  applySnapshot(await request(c, "/call", "POST", { action, callId }));
}
export async function endSession() {
  const c = useConnection.getState().credentials;
  if (!c) return;
  if (c.role === "presenter") {
    try {
      applySnapshot(await request(c, "", "DELETE"));
    } catch (e) {
      if (!(e instanceof ServiceError && e.status === 410)) throw e;
    }
  }
  disconnect();
}
export function disconnect() {
  stopStream?.();
  stopStream = null;
  remember(null);
  useConnection.setState({
    credentials: null,
    snapshot: null,
    status: "idle",
    error: "",
  });
}
export function remoteCallHold(incidentKey: string | null) {
  const s = useConnection.getState();
  if (s.credentials?.role !== "presenter") return null;
  if (s.status === "ended")
    return "The phone session ended. End the connection or start a new session.";
  if (s.status !== "online" || !s.snapshot?.phoneOnline)
    return "Waiting for the caregiver phone to reconnect. Open Connect phone for options.";
  const call = s.snapshot.call;
  if (!call || call.incidentKey !== incidentKey)
    return "Sending the simulated call to the caregiver phone…";
  if (call.status === "declined")
    return "The caregiver declined. Open Connect phone to retry the simulated call.";
  if (!call.answeredAt)
    return "Waiting for the caregiver to answer on their phone.";
  return null;
}
export function suspendConnection() {
  stopStream?.();
  stopStream = null;
  if (useConnection.getState().credentials)
    useConnection.setState({ status: "reconnecting" });
}
