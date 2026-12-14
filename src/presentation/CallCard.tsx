import { useEffect, useState } from "react";
import { Phone, Siren } from "lucide-react";
import { useStore } from "../store";
import { BLUE_GATE_PHOTO } from "./scriptStory";

export type CallState = "ringing" | "connected" | "police";
export const callTitle = (state: CallState, time = "") =>
  state === "ringing"
    ? "Calling Sam…"
    : state === "connected"
      ? `On a call with Sam${time ? ` · ${time}` : ""}`
      : "Sam is calling the police";

/** Seconds since the call was answered, as m:ss. */
export function useCallTimer(state: CallState | "none") {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    setSeconds(0);
    if (state !== "connected") return;
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [state]);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** The staged phone call on the website. Nothing is dialled. */
export function CallCard({ state }: { state: CallState }) {
  const time = useCallTimer(state);
  const gate = useStore((s) => s.landmarks.find((l) => l.id === BLUE_GATE_PHOTO));
  return (
    <div className={`journey-call-card is-${state}`} role="status">
      <span className="journey-call-icon" aria-hidden="true">
        {state === "police" ? <Siren size={20} /> : <Phone size={20} />}
      </span>
      <span>
        <strong>{callTitle(state, time)}</strong>
        <small>
          {state === "police"
            ? "Location photo sent: blue gate, Oak Street"
            : "Mum, from her bracelet"}
          {" · simulated call"}
        </small>
      </span>
      {state === "police" && gate && (
        <img className="journey-call-photo" src={gate.photo} alt="Location sent: the blue gate" />
      )}
    </div>
  );
}
