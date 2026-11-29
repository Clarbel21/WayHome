import { useEffect, useRef, useState } from "react";
import { Play } from "lucide-react";
import { callableFamily, navigable, useStore } from "../store";
import { nearestDemoPoliceStation } from "../zone/demoPolice";
import { useZone } from "../zone/store";
import { simulatePoliceNotification } from "./EmergencyAssistance";
import {
  storyCaptions,
  usePresenterSession,
  type StoryBeat,
} from "./presenterSession";
import { useWatchUi } from "./watchUi";

const beats = Object.keys(storyCaptions) as StoryBeat[];

function resetDemo() {
  const ui = useWatchUi.getState();
  ui.closeGame();
  ui.closeMemories();
  useStore.getState().reset({ preserveContent: true });
}

export function PresenterStory({ onStart }: { onStart: () => void }) {
  const view = usePresenterSession((s) => s.view);
  const show = usePresenterSession((s) => s.show);
  const s = useStore();
  const zone = useZone();
  const ownedSos = useRef<{ id: string; revision: number } | null>(null);
  const hold = useRef<number | null>(null);
  const [holding, setHolding] = useState(false);
  const [error, setError] = useState("");
  const nextButton = useRef<HTMLButtonElement>(null);
  const startButton = useRef<HTMLButtonElement>(null);
  const step = view ? beats.indexOf(view) : -1;
  const next = beats[step + 1];
  const incidentOpen =
    s.mode === "EMERGENCY_SIMULATED" ||
    (!!s.incident && s.incident.stage !== "resolved");
  const canStart =
    !incidentOpen &&
    s.queuedCheckIn === null &&
    s.landmarks.filter(navigable).length >= 3 &&
    callableFamily(s).some((contact) => contact.id === "sam");

  useEffect(
    () => () => {
      if (hold.current !== null) window.clearTimeout(hold.current);
      show(null);
    },
    [show],
  );

  function exit() {
    if (hold.current !== null) window.clearTimeout(hold.current);
    hold.current = null;
    ownedSos.current = null;
    setHolding(false);
    setError("");
    // Leave an open SOS available to the caregiver's normal verification flow.
    if (!incidentOpen && view !== "reset") resetDemo();
    show(null);
    window.requestAnimationFrame(() => startButton.current?.focus());
  }

  function start() {
    onStart();
    resetDemo();
    show("home");
    window.requestAnimationFrame(() => nextButton.current?.focus());
  }

  function advance() {
    if (!next || holding) return;
    setError("");
    const current = useStore.getState();
    const incident = current.incident;
    const ownsIncident =
      incident &&
      incident.stage !== "resolved" &&
      incident.id === ownedSos.current?.id &&
      incident.revision === ownedSos.current.revision;
    if (incidentOpen && !ownsIncident) {
      setError(
        "A separate SOS needs caregiver review. Exit story to continue.",
      );
      return;
    }
    switch (next) {
      case "outside":
        zone.wanderOut();
        break;
      case "guidance":
        zone.acceptGuide();
        current.chooseAssistance("home");
        break;
      case "first":
      case "second":
        current.nextLandmark();
        break;
      case "missed":
        current.chooseAssistance("unrecognized");
        break;
      case "resumed":
        current.seeItNow();
        break;
      case "arrived": {
        const remaining =
          current.landmarks.filter(navigable).length - current.guideIndex;
        for (
          let i = 0;
          i < remaining && useStore.getState().mode === "GUIDED_RETURN";
          i++
        )
          useStore.getState().nextLandmark();
        if (
          useStore.getState().position !== 6 ||
          useStore.getState().mode !== "NORMAL"
        ) {
          setError("Guidance is paused. Check the watch before continuing.");
          return;
        }
        break;
      }
      case "ringing":
        current.callContact("sam");
        break;
      case "answered":
        current.answerFamilyCall();
        break;
      case "sos":
        setHolding(true);
        hold.current = window.setTimeout(() => {
          hold.current = null;
          setHolding(false);
          const latest = useStore.getState();
          if (latest.incident && latest.incident.stage !== "resolved") {
            setError(
              "A separate SOS needs caregiver review. Exit story to continue.",
            );
            return;
          }
          latest.event("SOS");
          ownedSos.current = useStore.getState().incident;
          show("sos");
          window.requestAnimationFrame(() => nextButton.current?.focus());
        }, 3000);
        return;
      case "police": {
        const alert = current.alerts.find(
          (a) => a.emergency && !a.emergency.resolvedAt,
        );
        if (!ownsIncident || alert?.emergency?.kind !== "sos") {
          setError(
            "The story SOS is no longer available. Exit story to continue.",
          );
          return;
        }
        const station = nearestDemoPoliceStation(
          alert.emergency.routePosition ?? current.position,
        );
        simulatePoliceNotification(
          `Caregiver simulated calling ${station.name} after an SOS`,
          {
            alertId: alert.id,
            station: station.name,
          },
        );
        const updated = useStore.getState().incident;
        if (updated?.demoPoliceCalledAt === undefined) {
          setError("The demo police call is no longer available.");
          return;
        }
        ownedSos.current = updated;
        break;
      }
      case "reset":
        if (ownsIncident) {
          current.resetEmergency(
            "Presenter verified the fictional story ending.",
          );
          if (
            !useStore
              .getState()
              .verifyIncident(incident.id, incident.revision, true)
          ) {
            setError("The SOS needs caregiver review before reset.");
            return;
          }
        }
        resetDemo();
        break;
    }
    show(next);
  }

  if (!view)
    return (
      <button
        type="button"
        className="demo-chip presenter-start"
        ref={startButton}
        onClick={start}
        disabled={!canStart}
        title={
          !canStart
            ? "Finish the current safety check and make sure the demo has three approved landmarks and Sam in the call list."
            : undefined
        }
      >
        <Play size={15} aria-hidden="true" /> Play the story
      </button>
    );

  return (
    <section className="presenter-controls" aria-label="Presenter story">
      <span className="demo-stage-label">
        Story · {step + 1} of {beats.length}
      </span>
      {error && <p role="alert">{error}</p>}
      {next && (
        <button
          className="demo-chip presenter-start"
          type="button"
          ref={nextButton}
          disabled={holding || (view === "outside" && !zone.active)}
          onClick={advance}
        >
          {holding ? "Holding SOS…" : "Next"}
        </button>
      )}
      <button className="demo-chip" type="button" onClick={exit}>
        Exit story
      </button>
    </section>
  );
}
