import { expect, it } from "vitest";
import {
  phoneMessages,
  phoneLocation,
  newestAlert,
} from "../src/connected/phoneExperience";
import type { SessionSnapshot } from "../src/connected/types";
const room = (extra: Partial<SessionSnapshot> = {}): SessionSnapshot => ({
  id: "room",
  revision: 1,
  expiresAt: Date.now() + 14400000,
  ended: false,
  presenterOnline: true,
  phoneOnline: true,
  slide: { id: "promise", title: "A familiar feeling.", index: 0, total: 16 },
  incident: { key: null, active: false },
  call: null,
  activity: [],
  ...extra,
});
it("a location update becomes one concise message and a position outside the home area", () => {
  const snapshot = room({
    slide: { id: "walk", title: "Leaving the Zone.", index: 6, total: 16 },
    activity: [
      { id: "zone-event", text: "Presentation: Leaving the Zone.", at: 10 },
    ],
  });
  const messages = phoneMessages(snapshot);
  expect(messages).toHaveLength(1);
  expect(messages[0].title).toBe("Mum left the home area");
  expect(phoneLocation(snapshot).outside).toBe(true);
  // Reviewing a slide does not create a second notification identity.
  expect(
    phoneMessages({
      ...snapshot,
      revision: 3,
      activity: [
        { id: "review-event", text: "Presentation: Leaving the Zone.", at: 20 },
      ],
    })[0].id,
  ).toBe(messages[0].id);
});
it("SOS overrides a more recent zone message and stays open after answering or arriving home", () => {
  const snapshot = room({
    incident: { key: "incident:2", active: true },
    call: {
      id: "call",
      incidentKey: "incident:2",
      status: "answered",
      answeredAt: 15,
    },
    slide: { id: "closing", title: "Home with support.", index: 15, total: 16 },
    activity: [
      { id: "zone", text: "Presentation: Leaving the Zone.", at: 30 },
      {
        id: "sos",
        text: "Simulated SOS requested · caregiver review required",
        at: 10,
      },
    ],
  });
  const messages = phoneMessages(snapshot);
  expect(newestAlert(messages)?.kind).toBe("sos");
  expect(messages.find((m) => m.kind === "call")?.body).toContain("still open");
  expect(phoneLocation(snapshot).place).toBe("Garden Lane");
  expect(snapshot.incident.active).toBe(true);
});
it("presenter diagnostics stay out of the phone inbox and resolved incidents do not remain urgent", () => {
  const snapshot = room({
    activity: [
      { id: "slide", text: "Presentation: A calmer moment.", at: 10 },
      {
        id: "resolved",
        text: "Presenter recorded explicit caregiver resolution",
        at: 20,
      },
    ],
  });
  const messages = phoneMessages(snapshot);
  expect(messages.map((m) => m.kind)).toEqual(["resolved"]);
  expect(newestAlert(messages)).toBeUndefined();
  expect(JSON.stringify(messages)).not.toMatch(/simulated|demo|Presentation:/);
});
it("the phone uses the names typed in Settings, and the police step appears once per room", async () => {
  const { setPhoneNames, wearerPerson } = await import(
    "../src/connected/phoneProfile"
  );
  const { policeRequest } = await import("../src/connected/phoneExperience");
  setPhoneNames({ wearer: "Grandma Lin" });
  expect(wearerPerson()).toEqual({
    name: "Grandma Lin",
    first: "Grandma",
    initials: "GL",
  });
  const snapshot = room({
    slide: { id: "police", title: "Her son calls the police.", index: 10, total: 14 },
    activity: [
      { id: "zone", text: "Presentation: Momo notices a change.", at: 10 },
      { id: "police", text: "Presentation: Her son calls the police.", at: 20 },
    ],
  });
  const titles = phoneMessages(snapshot).map((m) => m.title);
  expect(titles).toContain("Grandma may be lost");
  expect(titles).toContain("Grandma needs your help");
  expect(policeRequest(snapshot)).toBe("room:police:police");
  expect(policeRequest(room())).toBeNull();
  setPhoneNames({ wearer: "Mum" });
});
