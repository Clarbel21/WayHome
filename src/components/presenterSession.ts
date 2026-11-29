import { create } from "zustand";

export const storyCaptions = {
  home: "Alex is home. Both devices are calm.",
  outside: "The safe-zone check asks Alex whether to go home.",
  guidance: "Alex accepts guidance toward the first familiar landmark.",
  first: "Alex sees the first landmark and continues.",
  second: "Alex sees the second landmark and continues.",
  missed: "Alex taps Not yet. Guidance waits.",
  resumed: "Alex spots the landmark and confirms it.",
  arrived: "Alex arrives home and the safe-zone check closes.",
  "call-picker": "Alex opens Call to choose someone familiar.",
  ringing: "Alex chooses Sam. The caregiver phone rings.",
  answered: "The caregiver answers the simulated call.",
  sos: "A three-second hold sends a simulated SOS.",
  police: "The caregiver chooses Call police in the demo.",
  reset: "The simulated SOS is resolved and the demo is reset.",
} as const;

export type StoryBeat = keyof typeof storyCaptions;

// Tab-local UI state. The watch and phone still read the normal demo stores.
export const usePresenterSession = create<{
  view: StoryBeat | null;
  show: (view: StoryBeat | null) => void;
}>((set) => ({
  view: null,
  show: (view) => set({ view }),
}));
