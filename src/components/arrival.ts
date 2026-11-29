import { create } from "zustand";

// "Welcome home" after a guided walk. Lives in a store (not component
// state) so Bluetooth can mirror it to the ESP32 (screen code 14) and the
// ESP32's OK can close it on the web too (command 0x10, byte1 = 1).
export const useArrival = create<{
  arrived: boolean;
  setArrived: (arrived: boolean) => void;
}>()((set) => ({
  arrived: false,
  setArrived: (arrived) => set({ arrived }),
}));
