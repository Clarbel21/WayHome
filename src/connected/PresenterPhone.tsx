import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Smartphone,
  X,
  Copy,
  ExternalLink,
  RefreshCw,
  Unplug,
  Wifi,
} from "lucide-react";
import QRCode from "qrcode";
import { useStore } from "../store";
import {
  usePresentation,
  presentationSlides,
  presentationInterrupted,
  scriptCallKey,
} from "../presentation/presentationFlow";
import { useTheatre } from "../presentation/theatre";
import {
  connect,
  disconnect,
  createSession,
  endSession,
  phoneLink,
  publish,
  savedConnection,
  serviceUrl,
  suspendConnection,
  useConnection,
} from "./session";
import type { Projection } from "./types";
import "./connected.css";
let retryCallId: string | null = null;
let retryCallKey: string | null = null;
export function incidentKey() {
  const i = useStore.getState().incident;
  return i ? `${i.id}:${i.revision}` : null;
}
export function projection(): Projection {
  const flow = usePresentation.getState(),
    theatre = useTheatre.getState(),
    core = useStore.getState();
  const slides = presentationSlides(),
    slide = slides[flow.index] || slides[0];
  const staged = slide.id === "call" && !presentationInterrupted();
  const key = incidentKey(),
    active = !!core.incident && core.incident.stage !== "resolved";
  const owned =
    theatre.incident &&
    `${theatre.incident.id}:${theatre.incident.revision}` === key;
  const remote = useConnection.getState().snapshot?.call;
  const callKey = staged ? scriptCallKey() : key;
  const callId =
    (retryCallKey === callKey && retryCallId) ||
    (remote?.incidentKey === callKey ? remote.id : `${callKey}:${flow.run}`);
  return {
    slide: {
      id: slide.id,
      title: slide.title.join(" "),
      index: flow.index,
      total: slides.length,
    },
    incident: { key, active },
    call:
      staged && callKey
        ? { id: callId, incidentKey: callKey, kind: "script" }
        : active && owned && theatre.call !== "none" && key
          ? { id: callId, incidentKey: key }
          : null,
  };
}
export function usePresenterPhone() {
  useEffect(() => {
    let disposed = false,
      busy = false,
      timer: ReturnType<typeof setTimeout> | undefined;
    let previous = "",
      previousSession = "";
    const current = useConnection.getState().credentials;
    const restored =
      savedConnection("presenter") ||
      (current?.role === "presenter" ? current : null);
    if (restored) connect(restored);
    else if (current?.role === "phone") disconnect();
    async function flush() {
      if (disposed || busy) return;
      const state = useConnection.getState(),
        c = state.credentials;
      if (c?.role !== "presenter" || state.status !== "online") return;
      if (c.id !== previousSession) {
        previous = "";
        previousSession = c.id;
        retryCallId = null;
      }
      const data = projection(),
        json = JSON.stringify(data);
      if (json === previous) return;
      busy = true;
      try {
        await publish(c, data);
        previous = json;
      } catch {
        /* The stream reports connectivity; keep the projection queued. */
      } finally {
        busy = false;
        if (!disposed) schedule(500);
      }
    }
    function schedule(ms = 30) {
      clearTimeout(timer);
      timer = setTimeout(() => void flush(), ms);
    }
    const unsub = [
      usePresentation.subscribe(() => schedule()),
      useTheatre.subscribe(() => schedule()),
      useStore.subscribe(() => schedule()),
      useConnection.subscribe((state) => {
        const call = state.snapshot?.call;
        if (
          presentationSlides()[usePresentation.getState().index]?.id ===
            "call" &&
          call?.kind === "script" &&
          call.incidentKey === scriptCallKey() &&
          !presentationInterrupted()
        ) {
          const status =
            call.status === "ringing"
              ? "ringing"
              : call.status === "answered"
                ? "connected"
                : "none";
          if (useTheatre.getState().call !== status)
            useTheatre.setState({ call: status });
        }
        schedule();
      }),
    ];
    schedule();
    return () => {
      disposed = true;
      clearTimeout(timer);
      unsub.forEach((f) => f());
      suspendConnection();
    };
  }, []);
}
export function PresenterPhoneButton({
  onOpenChange,
}: {
  onOpenChange: (open: boolean) => void;
}) {
  const state = useConnection(),
    [open, setOpen] = useState(false),
    [service, setService] = useState(() => serviceUrl()),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [qr, setQr] = useState(""),
    [copied, setCopied] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null),
    trigger = useRef<HTMLButtonElement>(null);
  const url =
    state.credentials?.role === "presenter" && state.credentials.phoneToken
      ? phoneLink(state.credentials)
      : "";
  function changeOpen(value: boolean) {
    setOpen(value);
    onOpenChange(value);
  }
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else if (dialog.current?.open) {
      dialog.current.close();
      trigger.current?.focus();
    }
  }, [open]);
  useEffect(() => {
    let active = true;
    setQr("");
    if (url)
      void QRCode.toDataURL(url, {
        width: 280,
        margin: 3,
        errorCorrectionLevel: "M",
        color: { dark: "#183e35", light: "#ffffff" },
      })
        .then((data) => {
          if (active) setQr(data);
        })
        .catch(() => {
          if (active)
            setError("QR code unavailable. Use the copy link button.");
        });
    return () => {
      active = false;
    };
  }, [url]);
  const active = state.credentials?.role === "presenter";
  const connected =
    active && state.status === "online" && state.snapshot?.phoneOnline;
  const expired = state.status === "ended";
  const loopback =
    url && ["localhost", "127.0.0.1"].includes(new URL(url).hostname);
  return (
    <>
      <button
        ref={trigger}
        className="phone-connect-button"
        aria-label={
          connected
            ? "Phone connected"
            : active
              ? "Phone session"
              : "Connect phone"
        }
        onClick={() => changeOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <Smartphone size={16} aria-hidden="true" />
        <span>
          {connected
            ? "Phone connected"
            : active
              ? "Phone session"
              : "Connect phone"}
        </span>
        <i data-online={!!connected} />
      </button>
      {createPortal(
        <dialog
          ref={dialog}
          className="pair-dialog"
          aria-labelledby="pair-title"
          onCancel={() => changeOpen(false)}
          onClick={(e) => {
            if (e.target === dialog.current) changeOpen(false);
          }}
        >
          <div className="pair-heading">
            <span className="cp-eyebrow">PRESENT TOGETHER</span>
            <button
              className="cp-icon"
              aria-label="Close phone connection"
              onClick={() => changeOpen(false)}
            >
              <X size={20} />
            </button>
          </div>
          <h2 id="pair-title">
            A little closer.
            <br />
            <em>On your phone.</em>
          </h2>
          <p className="cp-muted">
            Connect a caregiver phone to this presentation. Calls and responses
            update both screens live.
          </p>
          {!active ? (
            <>
              <div className="pair-explainer">
                <Smartphone size={25} />
                <p>
                  Scan the QR code, join the demo, then enable sound. Keep the
                  phone app open during the presentation.
                </p>
              </div>
              <details className="pair-service">
                <summary>Connection service</summary>
                <label htmlFor="session-service">Cloud service URL</label>
                <input
                  id="session-service"
                  type="url"
                  value={service}
                  onChange={(e) => setService(e.target.value)}
                />
                <p>
                  Use your deployed WayHome service. Local development connects
                  through the Vite proxy.
                </p>
              </details>
              <button
                className="cp-primary"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setError("");
                  try {
                    await createSession(service);
                  } catch {
                    setError(
                      "Could not start the session. Check the service URL and internet connection, then try again.",
                    );
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {busy ? "Starting session…" : "Create phone session"}
              </button>
            </>
          ) : (
            <>
              {qr && !expired && (
                <img
                  className="pair-qr"
                  src={qr}
                  width="280"
                  height="280"
                  alt="Scan to join this presentation on your phone"
                />
              )}
              <p className="pair-status" role="status">
                <Wifi size={16} />
                {expired
                  ? "Session ended"
                  : connected
                    ? "Caregiver phone connected"
                    : state.status === "online"
                      ? "Ready to scan · waiting for phone"
                      : "Reconnecting to the service…"}
              </p>
              <div className="pair-actions">
                <button
                  className="cp-secondary"
                  disabled={!url || expired}
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(url);
                      setCopied(true);
                    } catch {
                      setError(
                        "Copy is unavailable. Open the phone view and copy its address.",
                      );
                    }
                  }}
                >
                  <Copy size={16} />
                  {copied ? "Link copied" : "Copy phone link"}
                </button>
                <a
                  className="cp-secondary"
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <ExternalLink size={16} />
                  Open phone view
                </a>
              </div>
              {loopback && (
                <p className="cp-warning">
                  This address opens only on this computer. For a real phone,
                  open the LAN preview address first, or deploy the cloud
                  service.
                </p>
              )}
              <p className="cp-muted pair-note">
                Anyone with this link can join this demo. Sessions expire after
                four hours. Only the presentation and simulated call events are
                shared.
              </p>
              {(state.snapshot?.call?.status === "declined" ||
                (state.snapshot?.call?.status === "ended" &&
                  !state.snapshot.call.answeredAt)) && (
                <button
                  className="cp-secondary"
                  onClick={() => {
                    retryCallKey = state.snapshot?.call?.incidentKey ?? null;
                    retryCallId = `${retryCallKey}:${Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("")}`;
                    usePresentation.setState({
                      message: "Retrying the simulated call…",
                    });
                  }}
                >
                  <RefreshCw size={16} />
                  Retry simulated call
                </button>
              )}
              <button
                className="cp-end"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setError("");
                  try {
                    await endSession();
                    retryCallId = null;
                  } catch {
                    setError(
                      "Could not end the session. Reconnect and try again; the phone link is still active.",
                    );
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <Unplug size={16} />
                {busy ? "Ending…" : "End session"}
              </button>
            </>
          )}
          {(error || state.error) && (
            <p className="cp-warning" role="status">
              {error || state.error}
            </p>
          )}
          <p className="pair-footnote">
            Educational simulation · no real calls or emergency dispatch
          </p>
        </dialog>,
        document.body,
      )}
    </>
  );
}
