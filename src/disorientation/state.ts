import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Assessment, SensorFrame } from "./scoring";
export interface DetectionEpisode {
  id: string;
  at: number;
  source: string;
  outcome: string;
  checkInId: string | null;
  answer: string | null;
  zone: "inside" | "outside";
}
interface DisorientationState {
  assessment: Assessment | null;
  frame: SensorFrame | null;
  episode: DetectionEpisode | null;
  highSince: number | null;
  candidateLatched: boolean;
  lastFrameAt: number | null;
  lastDetectedAt: number | null;
  replay: string | null;
  replaySecond: number;
}
export const emptyDetectionState = (): DisorientationState => ({
  assessment: null,
  frame: null,
  episode: null,
  highSince: null,
  candidateLatched: false,
  lastFrameAt: null,
  lastDetectedAt: null,
  replay: null,
  replaySecond: 0,
});
export const useDisorientation = create<DisorientationState>()(
  persist(() => emptyDetectionState(), {
    name: "wayhome-disorientation-v1",
    // Refresh keeps the episode summary, never raw readings or a running replay.
    partialize: (s) => ({
      episode: s.episode,
      lastDetectedAt: s.lastDetectedAt,
    }),
  }),
);
if (typeof window !== "undefined")
  window.addEventListener("storage", (event) => {
    if (event.key === "wayhome-disorientation-v1")
      void useDisorientation.persist.rehydrate();
  });
