import { useEffect } from "react";
import { sosPoliceDeadline, useStore } from "../store";

export function SosRuntime() {
  const deadline = useStore((s) => sosPoliceDeadline(s.incident));
  const checkDeadline = useStore((s) => s.checkSosDeadline);
  useEffect(() => {
    if (deadline === null) return;
    const timer = window.setTimeout(checkDeadline, Math.max(0, deadline - Date.now()));
    return () => window.clearTimeout(timer);
  }, [deadline, checkDeadline]);
  return null;
}
