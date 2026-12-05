import { useEffect, useState } from "react";
import { Activity, Heart, MapPin, ShieldQuestion } from "lucide-react";
import { useStore } from "../store";
import {
  installDisorientation,
  reportDemoTrigger,
  startReplay,
  stopReplay,
} from ".";
import { useDisorientation } from "./state";
import { SCORE_RULES } from "./scoring";
import "./panel.css";

export function DisorientationPanel() {
  const d = useDisorientation(),
    s = useStore();
  const [clock, setClock] = useState(Date.now);
  const presenter =
    new URLSearchParams(window.location.hash.split("?")[1]).get(
      "disorientation",
    ) === "demo";
  useEffect(() => {
    installDisorientation();
  }, []);
  useEffect(() => {
    if (!d.assessment) return;
    const timer = setInterval(() => setClock(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, [!!d.assessment]);
  const emergency =
    s.mode === "EMERGENCY_SIMULATED" ||
    !!(s.incident && s.incident.stage !== "resolved");
  if (emergency || (!presenter && !d.episode)) return null;
  const fresh =
    d.lastFrameAt !== null && clock - d.lastFrameAt <= SCORE_RULES.freshMs;
  const assessment = fresh ? d.assessment : null;
  const pulse = d.frame?.pulse;
  const pending = d.highSince !== null && !d.episode && !!assessment?.candidate;
  return (
    <section
      className="disorientation-panel"
      aria-label="Disorientation support"
    >
      <header className="disorientation-heading">
        <ShieldQuestion size={17} aria-hidden="true" />
        <div>
          <h3>
            {d.episode ? "Possible disorientation" : "Orientation support"}
          </h3>
          <span>Demo</span>
        </div>
      </header>
      <p className="disorientation-status" role="status">
        {d.episode?.answer ??
          d.episode?.outcome ??
          (pending
            ? "Pattern persists. Preparing a check-in…"
            : "Watching the pattern, not one reading.")}
      </p>
      {assessment && (
        <>
          <div className="disorientation-score">
            <strong>
              {assessment.score}
              <small> / 100</small>
            </strong>
            <span>
              Concern index
              <br />
              <small>Evidence: {assessment.quality}</small>
            </span>
          </div>
          <meter
            min={0}
            max={100}
            value={assessment.score}
            aria-label="Concern index"
          />
          <div className="disorientation-signals">
            {assessment.contributions.map((c) => {
              const Icon =
                c.key === "route"
                  ? MapPin
                  : c.key === "pulse"
                    ? Heart
                    : Activity;
              return (
                <div key={c.key}>
                  <Icon size={14} aria-hidden="true" />
                  <span>
                    {c.label}
                    <small>{c.usable ? c.provenance : "Unavailable"}</small>
                  </span>
                  <b>{c.usable ? `${c.points}/${c.maximum}` : "—"}</b>
                </div>
              );
            })}
          </div>
          <details className="disorientation-controls">
            <summary>Why this score?</summary>
            <ul className="disorientation-reasons">
              {assessment.reasons.length ? (
                assessment.reasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))
              ) : (
                <li>No contributing concern in these readings.</li>
              )}
            </ul>
            <p className="disorientation-note">
              {pulse &&
                assessment.contributions.find((c) => c.key === "pulse")
                  ?.usable &&
                `Pulse ${pulse.value.bpm} bpm · walking reference ${pulse.value.baselineBpm}. `}
              Prototype rules, not a probability. Inside/outside zone is a
              separate observation.
            </p>
          </details>
        </>
      )}
      {d.episode && (
        <p className="disorientation-note">
          {d.episode.source} ·{" "}
          {d.episode.zone === "outside" ? "Outside" : "Inside"} the simulated
          safe zone. A reply does not confirm safety.
        </p>
      )}
      {!fresh && d.assessment && (
        <p className="disorientation-note">
          Readings expired. No current score available.
        </p>
      )}
      {presenter && (
        <details className="disorientation-controls">
          <summary>Presentation controls</summary>
          <p>
            Scripted readings run through the scoring rules. Start inside the
            safe zone for Scene 2.
          </p>
          <div>
            <button
              type="button"
              disabled={!!d.replay}
              onClick={() => startReplay("ordinary")}
            >
              Ordinary walk
            </button>
            <button
              type="button"
              disabled={!!d.replay}
              onClick={() => startReplay("rest")}
            >
              A pause to rest
            </button>
            <button
              type="button"
              disabled={!!d.replay}
              onClick={() => startReplay("disorientation")}
            >
              Play Scene 2
            </button>
            <button type="button" onClick={reportDemoTrigger}>
              Check-in cue
            </button>
            {d.replay && (
              <button type="button" onClick={stopReplay}>
                Stop readings
              </button>
            )}
          </div>
          {d.replay && <p role="status">{d.replaySecond} / 16 seconds</p>}
          <small>
            Prototype weights, not a probability. No medical detection, real
            location or external messages.
          </small>
        </details>
      )}
    </section>
  );
}
