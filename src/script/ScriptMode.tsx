import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Bluetooth, Mic, Phone, PhoneOff } from "lucide-react";
import { beats, scriptLines, type Beat, type PhoneView, type WatchView } from "./scriptBeats";
import { scriptWatch, useScriptWatch } from "./scriptWatch";
import "./script.css";

const asset = (path: string) => `${import.meta.env.BASE_URL}${path}`;

function SosBar() {
  return (
    <div className="sm-sos" aria-label="SOS, hold for 3 seconds">
      SOS <span>Hold 3 s</span>
    </div>
  );
}

function Momo({ mood, speaking }: { mood: string; speaking: boolean }) {
  return (
    <img
      className={`sm-momo${speaking ? " is-speaking" : ""}`}
      src={asset(`images/momo-${speaking ? "speaking" : mood}.svg`)}
      alt="Momo"
    />
  );
}

function WatchScreen({ view, speaking }: { view: WatchView; speaking: boolean }) {
  switch (view.kind) {
    case "home":
      return (
        <div className="sm-w-home">
          <p className="sm-w-hello">Hi! I'm Momo.</p>
          <div className="sm-tiles">
            {[
              ["🏠", "Home"],
              ["📞", "Call"],
              ["💬", "Talk"],
              ["🎮", "Game"],
            ].map(([icon, label]) => (
              <div key={label} className="sm-tile">
                <span aria-hidden="true">{icon}</span>
                {label}
              </div>
            ))}
          </div>
        </div>
      );
    case "photo":
      return (
        <div className="sm-w-photo">
          <img src={asset(view.photo)} alt="" />
          <p>{view.label}</p>
        </div>
      );
    case "momo":
      return (
        <div className="sm-w-momo">
          <Momo mood={view.listening ? "listening" : view.buzz ? "concerned" : "happy"} speaking={speaking} />
          <p>{view.line}</p>
          {view.listening && !speaking && (
            <span className="sm-listen">
              <Mic size={16} aria-hidden="true" /> Listening
            </span>
          )}
        </div>
      );
    case "route":
      return (
        <div className="sm-w-route">
          <img src={asset(view.photo)} alt="Blue gate" />
          <div className="sm-turn">
            <span className={`sm-arrow ${view.turn}`} aria-hidden="true">
              ←
            </span>
            {view.line}
          </div>
        </div>
      );
    case "call":
      return (
        <div className="sm-w-call">
          <img src={asset(view.photo)} alt="" />
          <p>{view.state === "calling" ? `Calling ${view.name}` : view.name}</p>
          <span>{view.state === "calling" ? "Ringing…" : "On the call"}</span>
        </div>
      );
    case "game":
      return (
        <div className="sm-w-game">
          <p>{view.line}</p>
          <div className="sm-choices">
            {view.options.map((o, i) => (
              <figure key={o.label} className={i === view.picked ? "picked" : ""}>
                <img src={asset(o.photo)} alt="" />
                <figcaption>{o.label}</figcaption>
              </figure>
            ))}
          </div>
        </div>
      );
  }
}

function PhoneScreen({ view, history }: { view: PhoneView; history: string[] }) {
  return (
    <div className="sm-p-screen">
      <div className="sm-p-status">
        <span>4:32</span>
        <span className="sm-p-island" />
        <span>5G</span>
      </div>
      <div className="sm-p-head">
        <strong>WayHome</strong>
        <span>Mum</span>
      </div>
      {view.call ? (
        <div className="sm-p-call">
          <div className="sm-p-avatar">M</div>
          <h3>{view.title}</h3>
          <p>{view.detail}</p>
          {view.chip && <span className="sm-chip">📍 {view.chip}</span>}
          <div className="sm-p-buttons">
            <span className="decline">
              <PhoneOff size={22} aria-hidden="true" />
            </span>
            <span className="accept">
              <Phone size={22} aria-hidden="true" />
            </span>
          </div>
        </div>
      ) : (
        <>
          <div className={`sm-p-card ${view.tone}`}>
            <h3>{view.title}</h3>
            <p>{view.detail}</p>
            {view.chip && <span className="sm-chip">📍 {view.chip}</span>}
          </div>
          {history.length > 0 && (
            <div className="sm-p-feed">
              <h4>Updates</h4>
              <ul>
                {history.map((item, i) => (
                  <li key={`${item}-${i}`}>{item}</li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** Earlier phone titles, newest first, without repeats. */
function phoneHistory(index: number) {
  const seen = new Set<string>([beats[index].phone.title]);
  const out: string[] = [];
  for (let i = index - 1; i >= 0 && out.length < 3; i--) {
    const t = beats[i].phone.title;
    if (!seen.has(t)) {
      seen.add(t);
      out.push(t);
    }
  }
  return out;
}

export function ScriptMode() {
  const [index, setIndex] = useState(0);
  const [speaking, setSpeaking] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const watchStatus = useScriptWatch();
  const beat = beats[index];

  const stopVoice = () => {
    audio.current?.pause();
    audio.current = null;
    clearTimeout(timer.current);
    setSpeaking(false);
  };

  const speak = useCallback((b: Beat) => {
    stopVoice();
    void scriptWatch.show(b);
    if (!b.voice) return;
    setSpeaking(true);
    if (scriptWatch.ready) {
      // The watch speaks. Keep Momo's face animated for roughly the line.
      const words = scriptLines[b.voice]?.split(" ").length ?? 4;
      timer.current = setTimeout(() => setSpeaking(false), 600 + words * 380);
      return;
    }
    const clip = new Audio(asset(`script/voice/${b.voice}.mp3`));
    audio.current = clip;
    clip.onended = clip.onerror = () => setSpeaking(false);
    void clip.play().catch(() => setSpeaking(false));
  }, []);

  const go = useCallback(
    (to: number, withVoice: boolean) => {
      const next = Math.max(0, Math.min(beats.length - 1, to));
      if (next === index) return;
      setIndex(next);
      if (withVoice) speak(beats[next]);
      else {
        stopVoice();
        void scriptWatch.show({ ...beats[next], voice: undefined });
      }
    },
    [index, speak],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, select")) return;
      if ([" ", "ArrowRight", "PageDown", "Enter"].includes(e.key)) {
        if (target?.closest("button") && e.key !== "ArrowRight" && e.key !== "PageDown") return;
        e.preventDefault();
        go(index + 1, true);
      } else if (["ArrowLeft", "PageUp"].includes(e.key)) {
        e.preventDefault();
        go(index - 1, false);
      } else if (e.key === "Home") {
        e.preventDefault();
        go(0, false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, index]);

  useEffect(() => () => stopVoice(), []);

  const last = index === beats.length - 1;
  const connected = watchStatus.status === "ready";

  return (
    <main className="sm-page" data-beat={beat.id}>
      <header className="sm-top">
        <span className="sm-brand">
          WayHome<span>.</span>
        </span>
        <button
          type="button"
          className={`sm-connect ${watchStatus.status}`}
          onClick={() => (connected ? scriptWatch.disconnect() : void scriptWatch.connect())}
          title={watchStatus.message || "Connect the real watch so it speaks"}
        >
          <Bluetooth size={16} aria-hidden="true" />
          {connected ? "Watch on" : watchStatus.status === "pairing" ? "Pairing…" : "Watch"}
        </button>
      </header>

      <section className="sm-copy" aria-live="polite">
        <p className="sm-eyebrow">{beat.eyebrow}</p>
        <h1>{beat.title}</h1>
      </section>

      <section className="sm-devices">
        <figure className="sm-phone" aria-label={`Sam's phone: ${beat.phone.title}`}>
          <PhoneScreen view={beat.phone} history={phoneHistory(index)} />
          <figcaption>Sam's phone</figcaption>
        </figure>
        <figure
          className={`sm-watch${beat.watch.kind === "momo" && beat.watch.buzz ? " buzz" : ""}`}
          key={beat.id}
          aria-label="Her watch"
        >
          <div className="sm-watch-case">
            <div className="sm-watch-screen">
              <div className="sm-w-time">4:32 PM</div>
              <div className="sm-w-body">
                <WatchScreen view={beat.watch} speaking={speaking} />
              </div>
              <SosBar />
            </div>
          </div>
          <figcaption>Her watch</figcaption>
        </figure>
      </section>

      <footer className="sm-nav">
        <span className="sm-note">Prototype · simulated sensing and calls</span>
        <div className="sm-controls">
          <button type="button" className="sm-back" onClick={() => go(index - 1, false)} disabled={index === 0} aria-label="Back">
            <ArrowLeft size={18} aria-hidden="true" />
          </button>
          <span className="sm-count">
            {index + 1} / {beats.length}
          </span>
          <button
            type="button"
            className="sm-next"
            onClick={() => (last ? go(0, false) : go(index + 1, true))}
          >
            {last ? "Start again" : "Next"} <ArrowRight size={18} aria-hidden="true" />
          </button>
        </div>
      </footer>
    </main>
  );
}

export default ScriptMode;
