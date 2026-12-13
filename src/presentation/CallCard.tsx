import { useEffect, useState } from "react";
import { Phone, Siren } from "lucide-react";

/** The staged phone call on the call and ambulance slides. Nothing is dialled. */
export function CallCard({
  state,
}: {
  state: "ringing" | "connected" | "ambulance";
}) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    setSeconds(0);
    if (state !== "connected") return;
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [state]);
  const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  return (
    <div className={`journey-call-card is-${state}`} role="status">
      <span className="journey-call-icon" aria-hidden="true">
        {state === "ambulance" ? <Siren size={20} /> : <Phone size={20} />}
      </span>
      <span>
        <strong>
          {state === "ringing"
            ? "Calling Sam…"
            : state === "connected"
              ? `On a call with Sam · ${time}`
              : "Sam is calling an ambulance"}
        </strong>
        <small>
          {state === "ambulance"
            ? "Mum is by the blue gate on Oak Street"
            : "Mum, from her watch"}
          {" · simulated call"}
        </small>
      </span>
    </div>
  );
}
