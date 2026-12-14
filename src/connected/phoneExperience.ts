import type { SessionSnapshot } from "./types";
export interface PhoneMessage {
  id: string;
  kind: "zone" | "sos" | "call" | "resolved" | "update";
  title: string;
  body: string;
  at: number;
}
// These are presentation locations, never device observations or GPS inference.
export const PHONE_PERSON = {
  name: "Alex Chen",
  first: "Alex",
  initials: "AC",
};
export function phoneMessages(
  snapshot: SessionSnapshot | null,
): PhoneMessage[] {
  if (!snapshot) return [];
  const events = snapshot.activity;
  const zone = events.find(
    (e) =>
      e.text === "Presentation: Leaving the Zone." ||
      e.text === "Presentation: Momo notices a change.",
  );
  const sos = events.find((e) => e.text.startsWith("Simulated SOS requested"));
  const resolved = events.find(
    (e) => e.text === "Presenter recorded explicit caregiver resolution",
  );
  const messages: PhoneMessage[] = [];
  if (zone)
    messages.push({
      id: `${snapshot.id}:zone`,
      kind: "zone",
      title: zone.text.includes("Momo")
        ? "Alex may need help finding home"
        : "Alex left the home area",
      body: zone.text.includes("Momo")
        ? "Momo noticed a repeated corner and started a gentle check-in."
        : "Near Willow Road. Sprout has started a gentle check-in.",
      at: zone.at,
    });
  const updates: Record<string, [string, string]> = {
    "Presentation: Past the garden.": [
      "Guiding Alex home",
      "Passing the community garden.",
    ],
    "Presentation: Left at the bakery.": [
      "Guiding Alex home",
      "Turning left at the neighbourhood bakery.",
    ],
    "Presentation: Walk to the blue gate.": [
      "Near the blue gate",
      "Oak Street · the next familiar place on the route.",
    ],
    "Presentation: Her son calls the police.": [
      "Staged emergency update",
      "Sam calls the police and shares the blue gate location. Demo only; nothing was dispatched.",
    ],
    "Presentation: Help arrives.": [
      "Staged help arrival",
      "Help arrives at the blue gate in the story. This does not resolve an SOS.",
    ],
    "Presentation: Back at home.": [
      "Back home in the story",
      "The staged walk has ended. Any open SOS still needs caregiver review.",
    ],
  };
  for (const [text, [title, body]] of Object.entries(updates)) {
    const event = events.find((e) => e.text === text);
    if (event)
      messages.push({
        id: `${snapshot.id}:${text}`,
        kind: "update",
        title,
        body,
        at: event.at,
      });
  }
  if (snapshot.incident.active && snapshot.incident.key)
    messages.push({
      id: `${snapshot.id}:sos:${snapshot.incident.key}`,
      kind: "sos",
      title: "Alex asked for help",
      body: "An SOS was sent from the watch. Check in with Alex.",
      at: sos?.at || events[0]?.at || snapshot.expiresAt - 14400000,
    });
  if (snapshot.call?.answeredAt)
    messages.push({
      id: `${snapshot.id}:answered:${snapshot.call.id}`,
      kind: "call",
      title: "You answered the call",
      body: snapshot.incident.active
        ? "Stay with Alex. The help request is still open."
        : "Your call with Alex is in the activity history.",
      at: snapshot.call.answeredAt,
    });
  if (resolved)
    messages.push({
      id: `${snapshot.id}:resolved:${resolved.id}`,
      kind: "resolved",
      title: "Help has been confirmed",
      body: "The caregiver closed the help request after review.",
      at: resolved.at,
    });
  return messages.sort((a, b) => b.at - a.at);
}
export function phoneLocation(snapshot: SessionSnapshot | null) {
  const messages = phoneMessages(snapshot);
  const outside = messages.some((m) => m.kind === "zone") || !!snapshot?.call;
  const home =
    snapshot?.slide.id === "closing" || snapshot?.slide.id === "home";
  const atGate = ["gate", "call", "police", "arrive"].includes(
    snapshot?.slide.id ?? "",
  );
  if (atGate)
    return {
      x: 315,
      y: 153,
      place: "Blue gate · Oak Street",
      distance: "Staged location",
      outside: true,
    };
  return home
    ? {
        x: 190,
        y: 269,
        place: "Garden Lane",
        distance: "Near home",
        outside: false,
      }
    : outside
      ? {
          x: 315,
          y: 153,
          place: "Willow Road",
          distance: "280 m from home",
          outside: true,
        }
      : {
          x: 222,
          y: 229,
          place: "Garden Lane",
          distance: "120 m from home",
          outside: false,
        };
}
export function messageTime(at: number) {
  return new Date(at).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}
export function newestAlert(messages: PhoneMessage[]) {
  // An urgent request is always above a location message, regardless of order.
  return (
    messages.find((m) => m.kind === "sos") ||
    messages.find((m) => m.kind === "zone")
  );
}
