import { create } from "zustand";

/**
 * Names shown on the caregiver phone. The presenter types them once in
 * Settings (for example "Mum" and "Sam") and they stay on this phone only.
 * Nothing is uploaded: the shared room never carries a name.
 */
const KEY = "wayhome-phone-profile";
export const DEFAULT_WEARER = "Mum";
export const DEFAULT_CAREGIVER = "Sam";
export const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => [...part][0]!.toUpperCase())
    .join("") || "?";
function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "{}");
    return {
      wearer: typeof saved.wearer === "string" ? saved.wearer : DEFAULT_WEARER,
      caregiver:
        typeof saved.caregiver === "string"
          ? saved.caregiver
          : DEFAULT_CAREGIVER,
    };
  } catch {
    return { wearer: DEFAULT_WEARER, caregiver: DEFAULT_CAREGIVER };
  }
}
export const usePhoneProfile = create<{ wearer: string; caregiver: string }>(
  load,
);
usePhoneProfile.subscribe((s) => {
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify({ wearer: s.wearer, caregiver: s.caregiver }),
    );
  } catch {
    /* The names still apply for this visit. */
  }
});
export function setPhoneNames(names: { wearer?: string; caregiver?: string }) {
  const clean = (value: string | undefined, fallback: string) =>
    value === undefined ? fallback : value.replace(/\s+/g, " ").slice(0, 30);
  const s = usePhoneProfile.getState();
  usePhoneProfile.setState({
    wearer: clean(names.wearer, s.wearer),
    caregiver: clean(names.caregiver, s.caregiver),
  });
}
export interface PhonePerson {
  name: string;
  first: string;
  initials: string;
}
export function personFor(name: string): PhonePerson {
  const shown = name.trim() || DEFAULT_WEARER;
  return { name: shown, first: shown.split(" ")[0]!, initials: initials(shown) };
}
export const wearerPerson = () => personFor(usePhoneProfile.getState().wearer);
export const usePhonePerson = () => personFor(usePhoneProfile((s) => s.wearer));
export const useCaregiverInitials = () =>
  initials(usePhoneProfile((s) => s.caregiver).trim() || DEFAULT_CAREGIVER);
