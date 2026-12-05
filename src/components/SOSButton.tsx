import { useEffect, useRef, useState } from "react";
import { useStore } from "../store";
import { useT } from "../i18n";
import { useCaregiverPopups } from "../services/caregiverPopup";
export function SOSButton({
  label = "SOS",
  className = "",
  onShortPress,
}: {
  label?: string;
  className?: string;
  onShortPress?: () => void;
}) {
  const event = useStore((s) => s.event);
  const t = useT();
  const [holding, setHolding] = useState(false);
  const started = useRef<number | null>(null);
  const sent = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancel = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    started.current = null;
    setHolding(false);
  };
  useEffect(() => {
    const hidden = () => {
      if (document.hidden) cancel();
    };
    window.addEventListener("blur", cancel);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      if (timer.current) clearTimeout(timer.current);
      window.removeEventListener("blur", cancel);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, []);
  const hold = () => {
    if (timer.current) return;
    setHolding(true);
    started.current = performance.now();
    sent.current = false;
    timer.current = setTimeout(() => {
      if (!sent.current) {
        sent.current = true;
        event("SOS");
        useCaregiverPopups
          .getState()
          .notify("SOS sent from the watch", "Urgent help requested", true);
      }
      cancel();
    }, 3000);
  };
  const release = () => {
    const short =
      started.current !== null &&
      !sent.current &&
      performance.now() - started.current < 3000;
    if (
      started.current !== null &&
      !sent.current &&
      performance.now() - started.current >= 3000
    ) {
      sent.current = true;
      event("SOS");
      useCaregiverPopups
        .getState()
        .notify("SOS sent from the watch", "Urgent help requested", true);
    }
    cancel();
    if (short) onShortPress?.();
  };
  return (
    <button
      className={`sos-hold ${holding ? "holding" : ""} ${className}`}
      aria-label={`${label} ${holding ? t("sosKeep") : t("sosHold")}`}
      data-caregiver-skip-notification="true"
      onPointerDown={(e) => {
        if (e.button !== 0 || !e.isPrimary) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        hold();
      }}
      onPointerUp={release}
      onPointerCancel={cancel}
      onLostPointerCapture={cancel}
      onKeyDown={(e) => {
        if ((e.key === " " || e.key === "Enter") && !e.repeat) {
          e.preventDefault();
          hold();
        }
      }}
      onKeyUp={(e) => {
        if (e.key === " " || e.key === "Enter") release();
      }}
      onBlur={cancel}
    >
      <i className="sos-fill" aria-hidden="true" />
      SOS <span>{holding ? t("sosKeep") : t("sosHold")}</span>
    </button>
  );
}
