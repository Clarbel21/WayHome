// Disorientation detection — website side (owner: Ilyas).
//
// The watch only REPORTS (BLE 0x0D, byte1: 0 button, 1 shake); this module
// DECIDES, using existing store/zone actions only, and the existing sync
// switches the watch to the matching screen.
//
// Rules to implement (TEAM_PLAN / Ilyas's prompt):
//   - Guide home already running (mode GUIDED_RETURN, or REORIENTATION with
//     a missed landmark) → notify the caregiver only.
//   - Inside the safe zone  → useStore.getState().event("CHECK") + notify.
//   - Outside the safe zone → useZone.getState().acceptGuide(), then
//     useStore.getState().chooseAssistance("home") + notify.
// Notify with useStore.getState().notifyCaregiver(title, urgent).
// Wearer answers come back through the existing check-in (0x02 / 0x03).

/** Called by src/services/device.ts when the watch sends 0x0D. Starter stub. */
export function handleDisorientation(source: number): void {
  void source;
}
