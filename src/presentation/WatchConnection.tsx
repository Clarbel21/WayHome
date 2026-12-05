import { useLayoutEffect, useRef } from "react";
import { Bluetooth } from "lucide-react";
import { presentationWatch, useWatchLink } from "./watchLink";
import { watchPack } from "./watchMedia";

const headerLabels = {
  idle: "Connect to Sprout",
  pairing: "Pairing…",
  syncing: "Syncing…",
  ready: "Sprout connected",
  lost: "Reconnect Sprout",
  error: "Retry Sprout connection",
} as const;

export function SproutConnectButton({ onDetails }: { onDetails: () => void }) {
  const status = useWatchLink((s) => s.status);

  async function connect() {
    if (status === "ready") {
      onDetails();
      return;
    }
    await presentationWatch.connect();
    if (useWatchLink.getState().status === "error") onDetails();
  }

  return (
    <button
      className="journey-sprout-connect"
      type="button"
      data-status={status}
      disabled={status === "pairing" || status === "syncing"}
      onClick={() => void connect()}
    >
      <Bluetooth size={16} aria-hidden="true" />
      <span aria-live="polite">{headerLabels[status]}</span>
    </button>
  );
}

export function WatchMirror() {
  const pixels = useWatchLink((s) => s.pixels),
    canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    document
      .querySelector(".voice-watch")
      ?.classList.toggle("is-mirrored", !!pixels);
    if (pixels)
      canvas.current
        ?.getContext("2d")
        ?.putImageData(
          new ImageData(
            new Uint8ClampedArray(pixels),
            watchPack.width,
            watchPack.height,
          ),
          0,
          0,
        );
    return () => {
      document.querySelector(".voice-watch")?.classList.remove("is-mirrored");
    };
  }, [pixels]);
  return pixels ? (
    <canvas
      className="watch-mirror"
      ref={canvas}
      width={watchPack.width}
      height={watchPack.height}
      aria-hidden="true"
    />
  ) : null;
}
export function WatchConnection() {
  const status = useWatchLink((s) => s.status),
    message = useWatchLink((s) => s.message);
  const link = { status, message };
  return (
    <section
      className="watch-connection"
      aria-label="Physical presentation watch"
    >
      <div className="watch-connection-title">
        <strong>Presentation watch</strong>
        <span data-status={link.status}>
          {link.status === "ready"
            ? "Synchronized"
            : link.status === "idle"
              ? "Not connected"
              : link.status === "pairing"
                ? "Pairing"
                : link.status === "syncing"
                  ? "Syncing"
                  : "Needs attention"}
        </span>
      </div>
      <p role="status">{link.message}</p>
      <div className="voice-tools-actions">
        <button
          type="button"
          disabled={["pairing", "ready", "syncing"].includes(link.status)}
          onClick={() => void presentationWatch.connect()}
        >
          {link.status === "ready" || link.status === "syncing"
            ? "Watch connected"
            : link.status === "lost"
              ? "Reconnect watch"
              : "Connect presentation watch"}
        </button>
        {presentationWatch.connected && (
          <button
            type="button"
            onClick={() => void presentationWatch.disconnect()}
          >
            Use website only
          </button>
        )}
      </div>
      <details>
        <summary>First-time watch setup</summary>
        <p>
          Install the matching presentation firmware and SD files. Tap the watch
          face or short-press its side key to advance; hold the watch face for
          three seconds for SOS. Sound stays on the laptop.
        </p>
        <p>
          Reset Presentation returns both displays to the opening after any
          active SOS has been explicitly resolved.
        </p>
        <a
          href={`${import.meta.env.BASE_URL}story/watch-kit/WayHome-watch-install.zip`}
          download
        >
          Download complete installation kit
        </a>
        {" · "}
        <a
          href={`${import.meta.env.BASE_URL}story/watch-kit/sd-card.zip`}
          download
        >
          Download SD card files
        </a>
        {" · "}
        <a
          href={`${import.meta.env.BASE_URL}story/watch-kit/setup.txt`}
          download
        >
          Setup instructions
        </a>
      </details>
    </section>
  );
}
