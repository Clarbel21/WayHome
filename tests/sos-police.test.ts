import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { applyDeviceEvent } from "../src/services/device";
import { SOS_SAFETY, sosPoliceDeadline, useStore } from "../src/store";
import { nearestDemoPoliceStation } from "../src/zone/demoPolice";

const state = useStore.getState;
const hold = () => state().event("SOS");
const latestAlert = () => state().alerts.find((a) => a.emergency)?.id ?? "";
const policeAlerts = () => state().alerts.filter((a) => a.emergency?.kind === "police");

beforeEach(() => useStore.setState(useStore.getInitialState()));
afterEach(() => vi.useRealTimers());

test("a device SOS preserves the route point used to find the demo station", () => {
  useStore.setState({ ...useStore.getInitialState(), position: 3 });
  applyDeviceEvent({ type: "sos" });
  applyDeviceEvent({ type: "gps", progress: 6 });

  const state = useStore.getState();
  const alarm = state.alerts.find((alert) => alert.emergency?.kind === "sos");
  expect(state.mode).toBe("EMERGENCY_SIMULATED");
  expect(state.position).toBe(6);
  expect(alarm?.emergency?.routePosition).toBe(3);
  expect(nearestDemoPoliceStation(alarm!.emergency!.routePosition!).name).toBe(
    "Library District Police Station",
  );
});

test("one SOS hold stays an alert even after the demo clock jumps", () => {
  hold();
  expect(state().mode).toBe("EMERGENCY_SIMULATED");
  expect(sosPoliceDeadline(state().incident)).toBeNull();
  state().advanceSosClock(8);
  hold();
  hold();
  expect(policeAlerts()).toHaveLength(0);
});

test("three holds in the first five minutes call demo police once at the deadline", () => {
  vi.useFakeTimers();
  useStore.setState({ position: 3 });
  const first = Date.now();
  hold();
  vi.advanceTimersByTime(60_000);
  applyDeviceEvent({ type: "sos" });
  hold();
  expect(sosPoliceDeadline(state().incident)).toBe(first + SOS_SAFETY.waitMs);
  vi.advanceTimersByTime(SOS_SAFETY.waitMs - 60_001);
  state().checkSosDeadline();
  expect(policeAlerts()).toHaveLength(0);
  vi.advanceTimersByTime(1);
  state().checkSosDeadline();
  state().checkSosDeadline();
  expect(state().incident?.demoPoliceCalledAt).toBe(first + SOS_SAFETY.waitMs);
  expect(policeAlerts()).toHaveLength(1);
  expect(policeAlerts()[0].emergency?.policeStation).toBe(
    "Library District Police Station",
  );
  hold();
  state().checkSosDeadline();
  expect(policeAlerts()).toHaveLength(1);
});

test.each(["acknowledgeEmergency", "dismissSosPolicePrompt", "read"] as const)(
  "%s prevents automatic escalation for the entire SOS",
  (respond) => {
    hold();
    const firstAlert = latestAlert();
    hold();
    hold();
    state()[respond](firstAlert);
    expect(sosPoliceDeadline(state().incident)).toBeNull();
    hold();
    state().advanceSosClock(8);
    expect(state().mode).toBe("EMERGENCY_SIMULATED");
    expect(policeAlerts()).toHaveLength(0);
  },
);

test("False alarm ends the SOS, records it, and leaves new incidents independent", () => {
  hold();
  hold();
  hold();
  const id = state().incident?.id;
  state().falseAlarm(latestAlert());
  expect(state().mode).toBe("NORMAL");
  expect(state().incident?.stage).toBe("resolved");
  expect(state().alerts[0].title).toContain("false alarm");
  expect(state().alerts.slice(1).every((a) => a.emergency?.resolvedAt)).toBe(true);
  state().advanceSosClock(8);
  expect(policeAlerts()).toHaveLength(0);
  hold();
  expect(state().incident?.id).not.toBe(id);
  expect(state().incident?.sosSafety?.holds).toBe(1);
});
