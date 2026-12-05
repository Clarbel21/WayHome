import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { useStore } from "../src/store";
import { useZone } from "../src/zone/store";
import { assessFrame, SCORE_RULES } from "../src/disorientation/scoring";
import { useDisorientation } from "../src/disorientation/state";
import {
  disposeDisorientation,
  handleDisorientation,
  installDisorientation,
  replayFrame,
  resetDisorientation,
  startReplay,
  submitSensorFrame,
} from "../src/disorientation";
const s = () => useStore.getState();
const d = () => useDisorientation.getState();
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-01T09:00:00Z"));
  disposeDisorientation();
  useStore.setState(useStore.getInitialState());
  useZone.getState().reset();
  resetDisorientation();
  installDisorientation();
});
afterEach(() => {
  disposeDisorientation();
  vi.useRealTimers();
});

describe("prototype concern rules", () => {
  it.each(["ordinary", "rest"] as const)(
    "does not flag the %s example",
    (scenario) => {
      const a = assessFrame(replayFrame(scenario, 10, Date.now()), Date.now());
      expect(a.candidate).toBe(false);
      expect(a.score).toBeLessThan(SCORE_RULES.threshold);
    },
  );
  it("a calm pulse does not block the agreed behavioral pattern", () => {
    const frame = replayFrame("disorientation", 10, Date.now());
    frame.pulse!.value.bpm = 96;
    expect(assessFrame(frame, Date.now())).toMatchObject({
      score: 70,
      candidate: true,
      quality: "usable",
    });
  });
  it("high pulse alone is not disorientation", () => {
    const frame = replayFrame("ordinary", 10, Date.now());
    frame.pulse!.value.bpm = 150;
    expect(assessFrame(frame, Date.now())).toMatchObject({
      score: 15,
      candidate: false,
    });
  });
  it("uses an activity-specific pulse allowance", () => {
    const frame = replayFrame("ordinary", 10, Date.now());
    frame.pulse!.value.bpm = 120;
    expect(assessFrame(frame, Date.now()).score).toBe(0);
    frame.pulse!.value.activity = "rest";
    expect(assessFrame(frame, Date.now()).score).toBe(15);
  });
  it("rejects poor, future, stale and nonfinite evidence without renormalizing", () => {
    const frame = replayFrame("disorientation", 10, Date.now());
    frame.route!.quality = 0.1;
    expect(assessFrame(frame, Date.now())).toMatchObject({
      score: 50,
      candidate: false,
    });
    frame.route!.quality = 1;
    frame.route!.at = Date.now() + 1;
    expect(assessFrame(frame, Date.now()).candidate).toBe(false);
    frame.route!.at = Date.now();
    frame.route!.value.backtracks = Number.NaN;
    expect(assessFrame(frame, Date.now()).candidate).toBe(false);
    expect(
      assessFrame(
        replayFrame("disorientation", 10, Date.now()),
        Date.now() + 16_000,
      ),
    ).toMatchObject({ score: 0, quality: "unavailable", candidate: false });
    expect(assessFrame({}, Date.now())).toMatchObject({
      quality: "unavailable",
      candidate: false,
    });
  });
  it("does not require a pulse sensor, and preserves source labels", () => {
    const frame = replayFrame("disorientation", 10, Date.now());
    delete frame.pulse;
    const a = assessFrame(frame, Date.now());
    expect(a.candidate).toBe(true);
    expect(a.contributions.find((c) => c.key === "pulse")).toMatchObject({
      usable: false,
      points: 0,
      provenance: null,
    });
    expect(a.contributions.find((c) => c.key === "movement")!.provenance).toBe(
      "simulated",
    );
  });
});

describe("Clarine's next-plan behavior", () => {
  it("inside the zone uses the existing check-in and informs the caregiver", () => {
    handleDisorientation(1);
    expect(s().mode).toBe("CHECK_IN");
    expect(s().checkIn?.stage).toBe("question");
    expect(
      s().alerts.some((a) => a.title.includes("Possible disorientation")),
    ).toBe(true);
    expect(d().episode).toMatchObject({
      source: "watch shake trigger",
      checkInId: s().checkIn!.id,
    });
    expect(s().incident).toBeNull();
  });
  it("outside the zone starts existing guidance", () => {
    useZone.setState({ distanceM: 500 });
    handleDisorientation(0);
    expect(s().mode).toBe("GUIDED_RETURN");
    expect(useZone.getState().guideStartM).toBe(500);
    expect(d().episode?.outcome).toContain("Guide Home started");
  });
  it.each(["GUIDED_RETURN", "REORIENTATION"] as const)(
    "does not restart %s guidance",
    (mode) => {
      useStore.setState({
        mode,
        position: 3,
        guideIndex: 2,
        missedLandmark:
          mode === "REORIENTATION"
            ? { id: "test", index: 2, position: 3 }
            : null,
      });
      useZone.setState({ distanceM: 550, guideStartM: 700 });
      handleDisorientation(1);
      expect(s()).toMatchObject({ mode, position: 3, guideIndex: 2 });
      expect(useZone.getState().guideStartM).toBe(700);
      expect(s().alerts).toHaveLength(1);
    },
  );
  it("keeps a pending check-in and its response deadline", () => {
    s().event("CHECK");
    const before = s().checkIn;
    handleDisorientation(1);
    expect(s().checkIn).toEqual(before);
  });
  it("queues an offline check-in without fabricating a connection", () => {
    s().setConnection(false);
    handleDisorientation(0);
    expect(s().connected).toBe(false);
    expect(s().queuedCheckIn).not.toBeNull();
    expect(d().episode?.outcome).toContain("offline");
  });
  it("associates a queued check-in with its later answer after reconnection", () => {
    s().setConnection(false);
    handleDisorientation(0);
    expect(d().episode?.checkInId).toBeNull();
    s().setConnection(true);
    expect(d().episode?.checkInId).toBe(s().checkIn?.id);
    s().answerCheckIn("okay");
    expect(d().episode?.answer).toContain("I'm okay");
    expect(s().wearStatus).toBe("unknown");
  });
  it("does not describe a higher-priority safety view as a delivered question", () => {
    s().setSignals({ deviationMeters: 150 });
    handleDisorientation(1);
    expect(s().mode).toBe("REORIENTATION");
    expect(d().episode?.outcome).toContain("Existing safety support");
  });
  it("retains navigation gates outside the zone", () => {
    useZone.setState({
      distanceM: 600,
      prompt: true,
      reaskAt: Date.now() + 1000,
    });
    s().setSignals({ gpsConfidence: 0.2 });
    handleDisorientation(1);
    expect(s().mode).not.toBe("GUIDED_RETURN");
    expect(s().signals.gpsConfidence).toBe(0.2);
    expect(useZone.getState().guideStartM).toBeNull();
    expect(useZone.getState().prompt).toBe(true);
    expect(useZone.getState().reaskAt).not.toBeNull();
  });
  it("preserves an unresolved SOS and every device observation", () => {
    s().event("SOS");
    s().setConnection(false);
    const before = {
      incident: s().incident,
      wearInputs: s().wearInputs,
      signals: s().signals,
    };
    handleDisorientation(1);
    expect(s()).toMatchObject({
      ...before,
      mode: "EMERGENCY_SIMULATED",
      connected: false,
    });
    expect(d().episode?.outcome).toContain("SOS remains");
  });
  it("rejects unknown sources and debounces a retransmission", () => {
    handleDisorientation(2);
    expect(s().alerts).toHaveLength(0);
    handleDisorientation(1);
    const id = s().checkIn!.id;
    const count = s().alerts.length;
    handleDisorientation(1);
    expect(s().alerts).toHaveLength(count);
    expect(s().checkIn!.id).toBe(id);
  });
  it("records okay once using the existing store alert", () => {
    handleDisorientation(0);
    s().answerCheckIn("okay");
    expect(d().episode?.answer).toContain("I'm okay");
    expect(
      s().alerts.filter((a) =>
        a.title.includes("Wearer confirmed they are okay"),
      ),
    ).toHaveLength(1);
    expect(
      s().alerts.filter((a) => /answered.*okay/.test(a.title)),
    ).toHaveLength(0);
  });
  it("informs the caregiver about a physical-watch help answer once", () => {
    handleDisorientation(0);
    s().answerCheckIn("help");
    s().answerCheckIn("help");
    expect(
      s().alerts.filter((a) =>
        a.title.includes("help after the disorientation"),
      ),
    ).toHaveLength(1);
    expect(d().episode?.answer).toBe("Wearer asked for help");
  });
});

describe("continuous evidence and rehearsal lifecycle", () => {
  it("requires a new pattern episode before alerting again after cooldown", () => {
    let now = Date.now();
    for (let i = 0; i < 75; i++) {
      submitSensorFrame(replayFrame("disorientation", 10, now), now);
      now += 1_000;
    }
    expect(
      s().alerts.filter((a) => a.title.includes("Possible disorientation")),
    ).toHaveLength(1);
    submitSensorFrame(replayFrame("ordinary", 10, now), now);
    for (let i = 0; i < 10; i++) {
      now += 1_000;
      submitSensorFrame(replayFrame("disorientation", 10, now), now);
    }
    expect(
      s().alerts.filter((a) => a.title.includes("Possible disorientation")),
    ).toHaveLength(2);
  });
  it("requires sustained evidence and prevents an alert flood", () => {
    let now = Date.now();
    submitSensorFrame(replayFrame("disorientation", 10, now), now);
    expect(d().episode).toBeNull();
    now += 7_999;
    submitSensorFrame(replayFrame("disorientation", 10, now), now);
    expect(d().episode).toBeNull();
    now++;
    submitSensorFrame(replayFrame("disorientation", 10, now), now);
    expect(d().episode).not.toBeNull();
    const count = s().alerts.length;
    now += 1_000;
    submitSensorFrame(replayFrame("disorientation", 10, now), now);
    expect(s().alerts).toHaveLength(count);
  });
  it("a stale gap or a normal frame interrupts persistence", () => {
    let now = Date.now();
    submitSensorFrame(replayFrame("disorientation", 10, now), now);
    now += 20_000;
    submitSensorFrame(replayFrame("disorientation", 10, now), now);
    expect(d().episode).toBeNull();
    now += 1_000;
    submitSensorFrame(replayFrame("ordinary", 10, now), now);
    expect(d().highSince).toBeNull();
    submitSensorFrame(
      replayFrame("disorientation", 10, now - 1_000),
      now - 1_000,
    );
    expect(d().highSince).toBeNull();
  });
  it("runs Scene 2 from scripted observations and stops on SOS", () => {
    startReplay("disorientation");
    vi.advanceTimersByTime(14_000);
    expect(d().assessment?.score).toBe(85);
    expect(s().mode).toBe("CHECK_IN");
    s().event("SOS");
    expect(d().replay).toBeNull();
    vi.advanceTimersByTime(65_000);
    expect(s().mode).toBe("EMERGENCY_SIMULATED");
  });
  it("full demo reset clears detection without changing the reset's safety gates", () => {
    handleDisorientation(0);
    s().reset();
    expect(d().episode).toBeNull();
    s().event("SOS");
    handleDisorientation(1);
    s().reset();
    expect(s().mode).toBe("EMERGENCY_SIMULATED");
    expect(d().episode).not.toBeNull();
  });
});
