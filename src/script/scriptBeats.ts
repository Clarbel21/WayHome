/**
 * Script mode: the stage play (docs/scripts/stage-script-v3.md) replayed as one
 * Next-only walkthrough of what the grandmother saw on her watch and what her
 * son saw on his phone. Each beat also tells the physical watch what to show
 * and which Momo clip to play (src/script/scriptWatch.ts).
 */
export type WatchView =
  | { kind: "home" }
  | { kind: "photo"; photo: string; label: string }
  | { kind: "momo"; line: string; buzz?: boolean; listening?: boolean }
  | { kind: "route"; photo: string; line: string; turn: "left" | "right" }
  | { kind: "call"; photo: string; name: string; state: "calling" | "connected" }
  | { kind: "game"; line: string; options: { photo: string; label: string }[]; picked?: number };

export type PhoneView = {
  tone: "calm" | "alert" | "busy" | "help";
  title: string;
  detail: string;
  /** Extra line such as a shared location. */
  chip?: string;
  /** Incoming call layout. */
  call?: boolean;
};

/** Physical watch cue (BLE). Codes follow firmware watch_ui.cpp sync(). */
export type DeviceCue = {
  code: number;
  landmark?: number;
  turn?: 0 | 1 | 2;
  contact?: 0 | 1 | 2 | 3;
  /** "Momo|text" shown on the watch message screen; "" clears it. */
  message?: string;
};

export type Beat = {
  id: string;
  eyebrow: string;
  title: string;
  watch: WatchView;
  phone: PhoneView;
  /** Momo's spoken line: clip id in public/script/voice and SD wayhome/voice/script-<id>.wav. */
  voice?: string;
  device: DeviceCue;
};

export const SON = "Sam";
const sam = "images/quiz-face-sam.svg";
const gate = "images/blue-gate.svg";

/** Momo's lines, exactly as spoken. Keep in sync with firmware/voice/script-lines.tsv. */
export const scriptLines: Record<string, string> = {
  okay: "Are you okay?",
  dinner: "It's almost dinner time. Would you like help getting home?",
  gate: "Walk to the blue gate, then turn left.",
  "calling-sam": "Calling Sam.",
  park: "Which one is your park?",
};

/** Physical watch: index of the built-in blue gate photo (firmware landmark_images). */
export const BLUE_GATE_STOP = 4;

export const beats: Beat[] = [
  {
    id: "start",
    eyebrow: "After the play",
    title: "What she saw. What Sam saw.",
    watch: { kind: "home" },
    phone: { tone: "calm", title: "Mum is on her walk", detail: "Usual route with Biscuit" },
    device: { code: 0, message: "" },
  },
  {
    id: "photo",
    eyebrow: "1 · The usual walk",
    title: "A photo of her son.",
    watch: { kind: "photo", photo: sam, label: SON },
    phone: { tone: "calm", title: "Mum is on her walk", detail: "Usual route with Biscuit" },
    device: { code: 0 },
  },
  {
    id: "notice",
    eyebrow: "2 · Momo notices",
    title: "Her walk looks different.",
    watch: { kind: "momo", line: "Are you okay?", buzz: true },
    phone: {
      tone: "alert",
      title: "Mum may be lost",
      detail: "Passed the same corner twice",
    },
    voice: "okay",
    device: { code: 0, message: "Momo|Are you okay?" },
  },
  {
    id: "offer",
    eyebrow: "3 · Momo checks in",
    title: "Help getting home?",
    watch: { kind: "momo", line: "Help getting home?", listening: true },
    phone: { tone: "alert", title: "Momo is talking with Mum", detail: "She asked for help home" },
    voice: "dinner",
    device: { code: 0, message: "Momo|Help getting home?" },
  },
  {
    id: "route",
    eyebrow: "4 · The way home",
    title: "A familiar photo. One arrow.",
    watch: { kind: "route", photo: gate, line: "Blue gate, then left", turn: "left" },
    phone: { tone: "busy", title: "Guiding Mum home", detail: "Next: the blue gate" },
    voice: "gate",
    device: { code: 3, landmark: BLUE_GATE_STOP, turn: 1, message: "" },
  },
  {
    id: "call",
    eyebrow: "5 · She calls her son",
    title: "One tap to Sam.",
    watch: { kind: "call", photo: sam, name: SON, state: "calling" },
    phone: {
      tone: "alert",
      title: "Mum is calling",
      detail: "Near the blue gate",
      chip: "Oak Street",
      call: true,
    },
    voice: "calling-sam",
    device: { code: 17, contact: 2 },
  },
  {
    id: "ambulance",
    eyebrow: "6 · Sam gets help",
    title: "He knows where she is.",
    watch: { kind: "call", photo: sam, name: SON, state: "connected" },
    phone: {
      tone: "alert",
      title: "Ambulance called",
      detail: "Location shared · Demo",
      chip: "Oak Street · blue gate",
    },
    device: { code: 18, contact: 2 },
  },
  {
    id: "arrive",
    eyebrow: "7 · Help arrives",
    title: "Found at the blue gate.",
    watch: { kind: "momo", line: "Help is here." },
    phone: { tone: "help", title: "Help is with Mum", detail: "Ambulance at Oak Street · Demo" },
    device: { code: 13 },
  },
  {
    id: "home",
    eyebrow: "8 · Back home",
    title: "A happy memory.",
    watch: {
      kind: "game",
      line: "Your park?",
      options: [
        { photo: "images/quiz-place-bench.svg", label: "Park" },
        { photo: "images/quiz-place-market.svg", label: "Market" },
      ],
      picked: 0,
    },
    phone: { tone: "help", title: "Mum is home", detail: "Played Game · knew her park" },
    voice: "park",
    device: { code: 14 },
  },
];
