import { createClient } from "@supabase/supabase-js";
import type { SessionCredentials, SessionSnapshot } from "./types";
interface CloudConfiguration {
  url: string;
  publishableKey: string;
  snapshot: SessionSnapshot;
}
export async function streamSupabase(
  c: SessionCredentials,
  config: CloudConfiguration,
  signal: AbortSignal,
  onSnapshot: (s: SessionSnapshot) => void,
  onOnline: () => void,
) {
  const client = createClient(config.url, config.publishableKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      storage: sessionStorage,
      storageKey: `wayhome-cloud-auth-${new URL(config.url).host}`,
    },
  });
  const connectionId = Array.from(
    crypto.getRandomValues(new Uint8Array(12)),
    (n) => n.toString(16).padStart(2, "0"),
  ).join("");
  let userId = "",
    timer: ReturnType<typeof setTimeout> | undefined,
    settle: () => void = () => {},
    rejectStream: (e: Error) => void = () => {};
  let stopped = false;
  const done = new Promise<void>((resolve, reject) => {
    settle = resolve;
    rejectStream = reject;
  });
  // Attach a rejection handler immediately while authentication is in flight.
  void done.catch(() => {});
  async function post(path: string, access?: string, keepalive = false) {
    const res = await fetch(`${c.service}/api/sessions/${c.id}/${path}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${c.token}`,
        "Content-Type": "application/json",
        ...(access ? { "X-Supabase-Access-Token": access } : {}),
      },
      body: JSON.stringify({ userId, connectionId }),
      keepalive,
      cache: "no-store",
      credentials: "omit",
      ...(!keepalive
        ? { signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]) }
        : {}),
    });
    const data = await res.json();
    if (!res.ok)
      throw Object.assign(new Error(data.error || "Could not reconnect."), {
        status: res.status,
      });
    return data as SessionSnapshot;
  }
  let left = false;
  const leave = () => {
    if (userId && !left) {
      left = true;
      void post("leave", undefined, true).catch(() => {});
    }
  };
  const abort = () => {
    stopped = true;
    clearTimeout(timer);
    leave();
    settle();
  };
  signal.addEventListener("abort", abort, { once: true });
  window.addEventListener("pagehide", leave);
  let channel: ReturnType<typeof client.channel> | undefined;
  try {
    let {
      data: { session },
    } = await client.auth.getSession();
    if (!session) {
      const result = await client.auth.signInAnonymously();
      if (result.error)
        throw new Error(
          "Guest session setup is unavailable. Enable anonymous sign-ins in the WayHome Supabase project.",
        );
      session = result.data.session;
    }
    if (!session) throw new Error("Could not authorize this demo screen.");
    userId = session.user.id;
    if (signal.aborted) return;
    onSnapshot(await post("join", session.access_token));
    await client.realtime.setAuth(session.access_token);
    const pulse = async () => {
      if (stopped) return;
      try {
        const snapshot = await post("pulse");
        onSnapshot(snapshot);
        if (snapshot.ended) {
          settle();
          return;
        }
        onOnline();
        timer = setTimeout(() => void pulse(), 8000);
      } catch (e) {
        if (!stopped) rejectStream(e as Error);
      }
    };
    channel = client
      .channel(`wayhome-room-${c.id}-${connectionId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "wayhome_room_snapshots",
          filter: `id=eq.${c.id}`,
        },
        (event) => {
          const snapshot = (event.new as { state: SessionSnapshot }).state;
          if (!stopped && snapshot) {
            onSnapshot(snapshot);
            if (snapshot.ended) settle();
          }
        },
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") void pulse();
        else if (
          status === "CHANNEL_ERROR" ||
          status === "TIMED_OUT" ||
          status === "CLOSED"
        ) {
          if (!stopped)
            rejectStream(
              new Error("Live connection interrupted. Reconnecting…"),
            );
        }
      });
    await done;
  } finally {
    stopped = true;
    clearTimeout(timer);
    leave();
    signal.removeEventListener("abort", abort);
    window.removeEventListener("pagehide", leave);
    if (channel) await client.removeChannel(channel);
    await client.auth.stopAutoRefresh();
  }
}
