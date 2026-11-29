import { create } from "zustand";

// T4: the caregiver sends Momo a message from the phone (Updates-less:
// a card on Today). The watch shows it as one line until the wearer
// taps OK. Text only — no audio is recorded or stored.
export interface MomoMessage {
  text: string;
  at: number;
}

export const useMomoMessage = create<{
  msg: MomoMessage | null;
  send: (text: string) => void;
  dismiss: () => void;
}>()((set) => ({
  msg: null,
  send: (text) => {
    const trimmed = text.trim().slice(0, 40);
    if (!trimmed) return;
    set({ msg: { text: trimmed, at: Date.now() } });
  },
  dismiss: () => set({ msg: null }),
}));
