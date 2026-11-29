import { Link, useLocation } from "react-router-dom";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import {
  BatteryLow,
  BellOff,
  BellRing,
  Check,
  Heart,
  House,
  Leaf,
  MessageCircle,
  Phone,
  SlidersHorizontal,
  WifiOff,
  ChevronLeft,
  ChevronRight,
  Mic,
  HandHelping,
  MapPin,
  ArrowUp,
  CornerUpRight,
  CornerUpLeft,
} from "lucide-react";
import { activeLadderStep, useZone, legTarget } from "../zone/store";
import { planRoute } from "../zone/route";
import { logWatchButton } from "../activity";
import { useWatchUi } from "./watchUi";
import { useTalkLog } from "./talkLog";
import { useMomoMessage } from "./momoMessage";
import { useArrival } from "./arrival";
import { usePresenterSession } from "./presenterSession";
import { MemoryGardenExperience } from "../memory/MemoryPlayer";
import {
  useStore,
  navigable,
  requestContact,
  nextContact,
  callableFamily,
  type FamilyContact,
} from "../store";
import { useMediaURL } from "../memory/media";
import { RingTone, CallRecording } from "./RingTone";
import { attachmentNames, wearLabels } from "../services/safety";
import {
  startRingtone,
  stopRingtone,
  useFind,
  type FindRing,
} from "../services/find";
import { PhotoQuiz } from "../game/PhotoQuiz";
import { landmarkQuizDeck } from "../game/landmarks";
import { familyQuizDeck } from "../game/faces";
import { happyPlacesQuizDeck } from "../game/happyPlaces";
import { LandmarkPhoto } from "./LandmarkPhoto";
import { ResolveSOSButton } from "./ResolveSOSButton";
import { SOSButton } from "./SOSButton";
import { Sprout } from "./Sprout";
import { Momo, talkMomoState } from "./Momo";
import { Photo } from "./Photo";
import { memoryTopic, talkMemories, type TalkMemory } from "./talkMemories";
import "../watch-ui.css";
import { useLang, useT, modeMessage, noteText } from "../i18n";
import {
  useCaregiverPopups,
  type CaregiverPopupLevel,
} from "../services/caregiverPopup";
export { Photo } from "./Photo";

type TalkReply = "intro" | "comfort" | "where" | "who" | "nice";

/** Talk: no reply for this long → back to the home screen (saves battery). */
export const TALK_IDLE_MS = 7000;
const TALK_PHOTO_MS = 3500;

/** G4: uploaded portrait when present, the colour + initial otherwise. */
function CallFaceAvatar({ contact }: { contact: FamilyContact }) {
  const { url } = useMediaURL(contact.photoId);
  if (url)
    return (
      <img
        className="wos-call-avatar wos-call-photo"
        src={url}
        alt=""
        aria-hidden="true"
      />
    );
  return (
    <span
      className="wos-call-avatar"
      style={{ background: contact.color }}
      aria-hidden="true"
    >
      {contact.name.slice(0, 1)}
    </span>
  );
}

// The wearer sees exactly one screen at a time, chosen from the safety mode.
// Every action calls the existing store; this component holds no safety logic.
export function Wearable({ compact = false }: { compact?: boolean }) {
  const presenterView = usePresenterSession((s) => s.view);
  const s = useStore();
  const lang = useLang((l) => l.lang);
  const t = useT();
  const location = useLocation();
  const [talk, setTalk] = useState<TalkReply | null>(null);
  // Call → "Who to call?" faces (lane C1). Closes when the mode changes.
  const [pickCall, setPickCall] = useState(false);
  const [showModePicker, setShowModePicker] = useState(false);
  // "Welcome home" is shared with Bluetooth (arrival.ts) so the ESP32 shows it too.
  const arrived = useArrival((a) => a.arrived);
  const setArrived = useArrival((a) => a.setArrived);
  // Like the old per-screen state: leaving the watch view ends "Welcome home".
  useEffect(() => () => useArrival.getState().setArrived(false), []);
  // T1 Talk lane: Momo's chat. One exchange on screen (what the wearer said,
  // what Momo answered), voice in via SpeechRecognition, voice out via
  // speechSynthesis (the Care tools voice toggle
  // mutes her). No network, no medical content — kind keyword replies.
  const [chat, setChat] = useState<{ you: string | null; momo: string | null }>(
    { you: null, momo: null },
  );
  const [listening, setListening] = useState(false);
  // Momo's Talk face follows her voice: speaking while a line plays, then
  // listening once the mic is on again. No text or button is added.
  const [momoSpeaking, setMomoSpeaking] = useState(false);
  // Talk is like a call with Momo: it listens by itself. 7 s of silence
  // (nobody speaking, Momo not talking) returns home to save battery.
  const [talkActivity, setTalkActivity] = useState(0);
  // Talk opens with one question: outside the safe zone "Shall I guide you
  // home?", otherwise "Want to chat with me?". "chat" = free conversation.
  const [talkStage, setTalkStage] = useState<"ask" | "chat">("ask");
  // First quiet spell: Momo asks "Are you still there?" once; the second
  // one says goodbye and returns home.
  const [talkNudged, setTalkNudged] = useState(false);
  const [memoryTurn, setMemoryTurn] = useState<{
    kind: "offer" | "photo";
    card: TalkMemory;
  } | null>(null);
  const memoryTimer = useRef<number | null>(null);
  const recRef = useRef<any>(null);
  // T4: the caregiver's message on the watch (phone → watch, text only).
  const momoMsg = useMomoMessage((m) => m.msg);
  const dismissMomoMsg = () => {
    useMomoMessage.getState().dismiss();
    if (talk !== null) setTalk(null);
  };
  const talkEpoch = useRef(0);
  const lastArrival = useRef<string | null>(null);
  useEffect(() => {
    if (s.mode !== "NORMAL") {
      setTalk(null);
      setMomoSpeaking(false);
      setPickCall(false);
      setShowModePicker(false);
      setArrived(false);
      stopListening();
    } else if (s.position === 6) {
      // Show each completion once, even if the phone later updates alert history.
      const lastStop = s.landmarks.filter(navigable).at(-1);
      const arrival =
        lastStop &&
        s.alerts.find(
          (alert) =>
            alert.title ===
            `Landmark reached: ${lastStop.name} — wearer confirmed recognition`,
        );
      if (arrival && arrival.id !== lastArrival.current) {
        lastArrival.current = arrival.id;
        setArrived(true);
      }
    } else {
      setArrived(false);
    }
  }, [s.mode, s.position, s.alerts, s.landmarks]);
  const acknowledged =
    s.checkIn?.response === "okay" &&
    s.checkIn.source !== "caregiver" &&
    s.interactionNote.startsWith("Thank you for telling me") &&
    s.mode !== "EMERGENCY_SIMULATED";
  const z = useZone();
  const watchUi = useWatchUi();
  // Safety always wins: if anything needs the wearer's attention, leave the
  // Memory Garden so the alert or guidance owns the screen.
  useEffect(() => {
    // The activity itself is paused by the memory safety rules and can be
    // resumed later; only the watch view is closed here. Safety screens also
    // take over the Game lane before the wearer can answer a question.
    const ui = useWatchUi.getState();
    if (s.mode === "NORMAL") return;
    if (ui.memories) ui.closeMemories();
    if (ui.gamePicker) ui.closeGamePicker();
    if (ui.game) ui.closeGame();
  }, [s.mode]);
  // Bring the watch into view when the Memory Garden opens on it.
  const watchRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!watchUi.memories) return;
    const el = watchRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.top < 0 || r.bottom > window.innerHeight)
      el.scrollIntoView({
        behavior: s.settings.reducedMotion ? "instant" : "smooth",
        block: "center",
      });
  }, [watchUi.memories]);
  const [buzzing, setBuzzing] = useState(false);
  useEffect(() => {
    if (!z.buzzAt || Date.now() - z.buzzAt > 1500) return;
    setBuzzing(true);
    const off = setTimeout(() => setBuzzing(false), 1300);
    return () => clearTimeout(off);
  }, [z.buzzAt]);
  // Find My: the caregiver is ringing this band. The watch shakes, vibrates
  // and repeats a tone until the wearer stops it (or 30 s pass). Safety
  // screens win: an emergency owns the watch instead, and an offline band
  // cannot ring.
  const find = useFind();
  const ringing: FindRing | null =
    find.ringing && s.connected && s.mode !== "EMERGENCY_SIMULATED"
      ? find.ringing
      : null;
  useEffect(() => {
    if (!ringing) return;
    startRingtone();
    const vibrate =
      "vibrate" in navigator
        ? window.setInterval(() => navigator.vibrate([260, 140, 260]), 900)
        : null;
    const timeout = window.setTimeout(() => useFind.getState().stop(), 30000);
    return () => {
      stopRingtone();
      if (vibrate !== null) window.clearInterval(vibrate);
      window.clearTimeout(timeout);
    };
  }, [ringing]);
  useEffect(() => {
    if (find.ringing && (!s.connected || s.mode === "EMERGENCY_SIMULATED")) {
      useFind.getState().stop();
    }
  }, [find.ringing, s.connected, s.mode]);
  const wearerFirst = s.settings.wearer.split(" ")[0];
  // Only let the safe zone own the watch when no other safety screen does.
  // The step number is the same one the caregiver ladder shows, so neither
  // device can sit on an older step after "+8 min".
  const zonePrompt = z.prompt && (s.mode === "NORMAL" || s.mode === "CHECK_IN");
  const zoneStep =
    s.mode !== "EMERGENCY_SIMULATED" &&
    s.mode !== "GUIDED_RETURN" &&
    // A walk in progress, or any check-in/handover safety screen, owns the
    // watch instead; the ladder resumes on the home screen.
    z.guideStartM === null &&
    s.mode === "NORMAL"
      ? activeLadderStep(z)
      : 0;
  const [now, setNow] = useState(new Date());
  const approved = s.landmarks.filter(navigable);
  const landmark = approved[s.guideIndex];
  const missedStop =
    s.mode === "REORIENTATION"
      ? approved.find((stop) => stop.id === s.missedLandmark?.id)
      : undefined;
  const name = s.settings.companionName;
  const watchMessage =
    s.mode === "EMERGENCY_SIMULATED"
      ? t(
          s.incident &&
            s.incident.stage !== "resolved" &&
            s.incident.demoPoliceCalledAt !== undefined
            ? "sosPoliceComing"
            : "sosHelpComing",
        )
      : missedStop
        ? t("familyIsHelping")
        : modeMessage(lang, s.mode, name);
  // The person being called: the face the wearer picked, else the caregiver.
  const caregiver = requestContact(s)?.name ?? s.settings.caregiver;
  const caregiverFirst = caregiver.split(" ")[0];
  const experienceMode = presenterView ? "normal" : s.settings.experienceMode;
  const experienceModeLabel =
    experienceMode === "focus"
      ? t("focusMode")
      : experienceMode === "dialogue"
        ? t("dialogueMode")
        : t("normalMode");
  const reportWatchAction = (
    label: string,
    level: CaregiverPopupLevel = "awareness",
    screen = "",
  ) => {
    useCaregiverPopups
      .getState()
      .notify(`${wearerFirst} used the watch`, label, level);
    logWatchButton(label, screen, level === "urgent");
  };
  const captureWatchAction = (event: MouseEvent<HTMLDivElement>) => {
    const button = (event.target as HTMLElement).closest("button");
    if (
      !button ||
      button.disabled ||
      button.dataset.caregiverSkipNotification === "true"
    )
      return;
    const label =
      button.dataset.caregiverAction ||
      button.getAttribute("aria-label") ||
      button.textContent?.replace(/\s+/g, " ").trim();
    if (!label) return;
    const level: CaregiverPopupLevel = /SOS|emergency|urgent help/i.test(label)
      ? "urgent"
      : /home|mode|guidance|okay|not yet|see it|arrived|help|call/i.test(label)
        ? "awareness"
        : "routine";
    reportWatchAction(label.slice(0, 90), level, screenKey);
  };
  const guidanceBlocked =
    !s.connected || !s.worn || s.signals.gpsConfidence < 0.6;
  // Use the same turn plan for the map, the watch arrow, and the spoken cue.
  const turn = planRoute(approved.length).turns[s.guideIndex] ?? "straight";
  const previous = approved[s.guideIndex - 1];
  const guiding = s.mode === "GUIDED_RETURN";
  const spokenStep = guiding ? landmark?.id : undefined;
  let spokenLine = watchMessage;
  if (guiding) {
    if (guidanceBlocked || s.wearStatus !== "likely_worn") {
      spokenLine = t("guidancePaused");
    } else if (!landmark) {
      spokenLine = t("noLandmarks");
    } else if (turn === "straight" || !previous) {
      spokenLine = t("voiceGuideStraight", { name: landmark.name });
    } else {
      // Say the turn, then ask about the place in the photo so the words
      // and the picture match: "Turn right at the garden. Do you see the bakery?"
      spokenLine = `${t(turn === "left" ? "turnLeftAt" : "turnRightAt", {
        name: previous.name,
      })}. ${
        /^home$/i.test(landmark.name)
          ? t("voiceSeeHome")
          : t("voiceSeeIt", { name: landmark.name })
      }`;
    }
  }
  const wasGuiding = useRef(guiding);
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    const endedWalk = wasGuiding.current && s.mode === "NORMAL";
    wasGuiding.current = guiding;
    const synthesis = window.speechSynthesis;
    if (
      !s.settings.voice ||
      endedWalk ||
      !synthesis ||
      typeof window.SpeechSynthesisUtterance !== "function"
    )
      return;
    const utterance = new SpeechSynthesisUtterance(spokenLine);
    utterance.lang = lang === "id" ? "id-ID" : "en-US";
    synthesis.speak(utterance);
    return () => synthesis.cancel();
  }, [guiding, s.mode, s.settings.voice, spokenLine, spokenStep, lang]);

  const note =
    s.interactionNote && s.mode !== "EMERGENCY_SIMULATED" ? (
      <p className="wos-note" role="status">
        {noteText(lang, s.interactionNote)}
      </p>
    ) : null;

  const speech = (text: string) => (
    <div className="speech" aria-live="polite">
      {text}
    </div>
  );

  const zoneGuided = s.mode === "GUIDED_RETURN" && z.guideStartM !== null;
  const walking = zoneGuided && z.phase === "walking";
  const legRemaining = zoneGuided
    ? Math.max(
        0,
        z.distanceM -
          legTarget(z.guideStartM ?? 0, s.guideIndex, approved.length),
      )
    : 0;
  // The watch says only the turn; the photo shows where.
  const shortDirection =
    turn === "right"
      ? t("turnRight")
      : turn === "left"
        ? t("turnLeft")
        : t("goStraight");
  const legLength =
    zoneGuided && approved.length ? (z.guideStartM ?? 0) / approved.length : 0;
  const legDone = legLength
    ? Math.min(1, Math.max(0, 1 - legRemaining / legLength))
    : 0;
  const DirectionIcon =
    turn === "right"
      ? () => <CornerUpRight size={26} />
      : turn === "left"
        ? () => <CornerUpLeft size={26} />
        : () => <ArrowUp size={26} />;

  let screen: React.ReactNode;
  let screenKey: string = s.mode;

  // --- Talk lane: Momo's hands-free chat. -----------------------------
  const speechSupported =
    typeof window !== "undefined" &&
    ("SpeechRecognition" in window || "webkitSpeechRecognition" in window);
  const stopListening = (then?: () => void) => {
    const rec = recRef.current;
    setListening(false);
    if (!rec) {
      then?.();
      return;
    }
    const finish = () => {
      if (recRef.current !== rec) return;
      recRef.current = null;
      then?.();
    };
    if (!then) recRef.current = null;
    rec.onresult = null;
    rec.onend = finish;
    rec.onerror = finish;
    try {
      rec.stop();
    } catch {
      finish();
    }
  };
  // Momo speaks, then listens again (hands-free, like a phone call).
  const speakOut = (text: string, then?: () => void) => {
    if (!s.settings.voice || !("speechSynthesis" in window)) {
      setMomoSpeaking(false);
      then?.();
      return;
    }
    window.speechSynthesis.cancel();
    setMomoSpeaking(true);
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang === "id" ? "id-ID" : "en-US";
    const epoch = talkEpoch.current;
    const finished = () => {
      if (talkEpoch.current !== epoch) return;
      setMomoSpeaking(false);
      setTalkActivity(Date.now());
      then?.();
    };
    utterance.onend = finished;
    utterance.onerror = finished;
    window.speechSynthesis.speak(utterance);
  };
  // Keyword replies reuse the established talk lines (rule 7 — the ESP32
  // carries the same words). Kind, first person, ≤ 8 words, no advice.
  const momoReply = (said: string) => {
    const q = said.toLowerCase();
    const has = (...words: string[]) => words.some((w) => q.includes(w));
    if (has("where", "di mana", "dimana")) return `${t("nearHome")} · Demo`;
    if (has("who", "family", "keluarga", "siapa"))
      return t("talkWhoReply", { caregiver });
    if (has("comfort", "tenang", "takut", "ragu", "pelan"))
      return t("talkComfort");
    if (has("nice", "glad", "senang", "cerita"))
      return t("talkSomethingNiceReply");
  };
  function clearMemoryTimer() {
    if (memoryTimer.current !== null) window.clearTimeout(memoryTimer.current);
    memoryTimer.current = null;
  }
  function showMemory(card: TalkMemory, said?: string) {
    clearMemoryTimer();
    setTalkNudged(false);
    setMemoryTurn({ kind: "photo", card });
    setChat({ you: null, momo: card.memory });
    if (said) useTalkLog.getState().addLine(said, card.memory);
    const epoch = talkEpoch.current;
    speakOut(card.memory, () => {
      memoryTimer.current = window.setTimeout(() => {
        if (talkEpoch.current !== epoch) return;
        memoryTimer.current = null;
        setMemoryTurn(null);
        setTalkActivity(Date.now());
        talkFns.current.startListening();
      }, TALK_PHOTO_MS);
    });
  }
  function answerMemoryOffer(yes: boolean, said?: string) {
    const card = memoryTurn?.kind === "offer" ? memoryTurn.card : null;
    if (!card) return;
    stopListening(() => {
      if (yes) {
        showMemory(card, said);
      } else {
        setMemoryTurn(null);
        setTalkNudged(false);
        setTalkActivity(Date.now());
        const reply = "That's okay.";
        setChat({ you: null, momo: reply });
        if (said) useTalkLog.getState().addLine(said, reply);
        speakOut(reply, startListening);
      }
    });
  }
  const handleWearerLine = (said: string) => {
    const line = said.trim().slice(0, 60);
    if (!line) return;
    setTalkNudged(false);
    const answer = (reply: string) => {
      setChat({ you: line, momo: reply });
      setTalkActivity(Date.now());
      useTalkLog.getState().addLine(line, reply);
      speakOut(reply, startListening);
    };
    const chatting = lang === "en" && (talkStage === "chat" || experienceMode === "dialogue");
    if (chatting && memoryTurn?.kind === "offer") {
      const no = /^(?:no|nope|not now|maybe later)\b/i.test(line);
      const yes = /^(?:yes|yeah|yep|okay|ok|sure|please do)\b/i.test(line);
      if (no || yes) {
        answerMemoryOffer(!no, line);
        return;
      }
    }
    setMemoryTurn(null);
    const offerMemory = (card: TalkMemory | undefined) => {
      if (!card) return false;
      setMemoryTurn({ kind: "offer", card });
      answer("Shall I tell you about the bakery?");
      return true;
    };
    const topic = chatting ? memoryTopic(line) : undefined;
    if (topic) {
      const memories = talkMemories(t, s.familyContacts, s.gameEdits);
      const card = memories.match(topic);
      if (card) showMemory(card, line);
      else if (!offerMemory(memories.offer)) answer(t("talkIntro"));
      return;
    }
    // T2: "take me home" starts the guided walk (H1). Momo confirms out
    // loud, then hands over to the guidance screen once she has spoken —
    // the voice toggle (Care tools) makes the handover instant.
    if (
      /(take me home|go home|want to go home|pulang|antar saya pulang)/i.test(
        line,
      )
    ) {
      const reply = lang === "id" ? "Oke, ayo pulang." : "Okay, let's go home.";
      setChat({ you: line, momo: reply });
      setTalkActivity(Date.now());
      useTalkLog.getState().addLine(line, reply);
      // Voice on: hand over once the line has been spoken. Voice muted:
      // keep the confirmation readable for a moment, then start the walk.
      const epoch = ++talkEpoch.current;
      const startWalk = () => {
        if (talkEpoch.current !== epoch) return;
        talkEpoch.current++;
        s.chooseAssistance("home");
      };
      if ("speechSynthesis" in window && s.settings.voice) {
        speakOut(reply, startWalk);
      } else {
        window.setTimeout(startWalk, 1200);
      }
      return;
    }
    // T3: "call Jamie" / "call my daughter" → the call lane (C2 ringing).
    const said2 = line.toLowerCase();
    if (/\bcall\b/.test(said2)) {
      const contact = s.familyContacts.find((c) => {
        const name = c.name.toLowerCase();
        const relation = c.relation.toLowerCase();
        return (
          said2.includes(name) ||
          said2.includes(`my ${relation}`) ||
          said2.includes(relation)
        );
      });
      if (contact) {
        const reply =
          lang === "id"
            ? `Menghubungi ${contact.name}.`
            : `Calling ${contact.name}.`;
        setChat({ you: line, momo: reply });
        setTalkActivity(Date.now());
        useTalkLog.getState().addLine(line, reply);
        speakOut(reply);
        s.callContact(contact.id);
        return;
      }
    }
    // T3: the clock and the day — real, short, no advice.
    if (/(what time|time is it)/.test(said2)) {
      const now = new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });
      answer(lang === "id" ? `Sekarang jam ${now}.` : `It's ${now}.`);
      return;
    }
    if (/(what day|day is it)/.test(said2)) {
      const day = new Date().toLocaleDateString(
        lang === "id" ? "id-ID" : "en-US",
        {
          weekday: "long",
        },
      );
      answer(lang === "id" ? `Hari ${day}.` : `It's ${day}.`);
      return;
    }
    // The opening question ("Shall I guide you home?" / "Want to chat?").
    if (talkStage === "ask") {
      const yes =
        /\b(yes|yeah|yep|ok|okay|sure|please|guide|home|chat|talk)\b/i.test(
          line,
        );
      const no = /\b(no|nope|not now|later)\b/i.test(line);
      // Outside the zone, "just chat" means chat, not "yes, guide me".
      const chatWord = /\b(chat|talk)\b/i.test(line);
      if (outsideZone && chatWord) {
        answerTalkQuestion(false, line);
        return;
      }
      if (yes || no) {
        answerTalkQuestion(yes && !no, line);
        return;
      }
    }
    const knownReply = momoReply(line);
    if (!knownReply && chatting &&
      offerMemory(talkMemories(t, s.familyContacts, s.gameEdits).offer)) return;
    const reply = knownReply ?? t("talkIntro");
    setChat({ you: line, momo: reply });
    setTalkActivity(Date.now());
    useTalkLog.getState().addLine(line, reply);
    speakOut(reply, startListening);
  };
  function startListening() {
    const Ctor =
      (window as any).SpeechRecognition ||
      (window as any).webkitSpeechRecognition;
    if (!Ctor || recRef.current) return;
    const rec = new Ctor();
    rec.lang = lang === "id" ? "id-ID" : "en-US";
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    // Always the latest handler: the answer depends on the current stage.
    rec.onresult = (event: any) => {
      if (recRef.current !== rec) return;
      const line = event.results?.[0]?.[0]?.transcript;
      if (typeof line === "string" && line.trim()) {
        // Wait for the recognition session to end before speaking or reopening it.
        stopListening(() => talkFns.current.handleWearerLine(line));
      }
    };
    const ended = () => {
      if (recRef.current !== rec) return;
      recRef.current = null;
      setListening(false);
    };
    rec.onend = ended;
    rec.onerror = ended;
    try {
      recRef.current = rec;
      rec.start();
      setListening(true);
    } catch {
      ended();
    }
  }
  const outsideZone = z.active;
  const talkGreeting = outsideZone ? t("talkAskGuide") : t("talkAskChat");
  // The wearer answered the opening question (voice or one of two buttons).
  function answerTalkQuestion(yes: boolean, said?: string) {
    setTalkNudged(false);
    setTalkActivity(Date.now());
    if (outsideZone && yes) {
      stopListening();
      // "Yes, guide me home" → the guided walk (H1), after Momo confirms.
      const reply = t("talkGoHome");
      setChat({ you: said ?? null, momo: reply });
      if (said) useTalkLog.getState().addLine(said, reply);
      const epoch = ++talkEpoch.current;
      const startWalk = () => {
        if (talkEpoch.current !== epoch) return;
        talkEpoch.current++;
        s.chooseAssistance("home");
      };
      if ("speechSynthesis" in window && s.settings.voice)
        speakOut(reply, startWalk);
      else window.setTimeout(startWalk, 1200);
      return;
    }
    if (!outsideZone && !yes) {
      stopListening();
      // "Not now" → a kind goodbye, then home.
      const reply = t("talkBye");
      setChat({ you: said ?? null, momo: reply });
      if (said) useTalkLog.getState().addLine(said, reply);
      const leave = () => talkFns.current.closeTalk();
      if ("speechSynthesis" in window && s.settings.voice)
        speakOut(reply, leave);
      else window.setTimeout(leave, 1200);
      return;
    }
    // "Yes, let's chat" / "Just chat" → free conversation.
    setTalkStage("chat");
    const reply = t("talkChatStart");
    setChat({ you: said ?? null, momo: reply });
    if (said) useTalkLog.getState().addLine(said, reply);
    stopListening(() => speakOut(reply, startListening));
  }
  const closeTalk = () => {
    talkEpoch.current++;
    clearMemoryTimer();
    setMemoryTurn(null);
    stopListening();
    setMomoSpeaking(false);
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    setChat({ you: null, momo: null });
    if (experienceMode === "dialogue") s.chooseAssistance("home");
    else setTalk(null);
  }; // Opening Talk is like answering a call: Momo greets, then listens.
  // T4: Momo reads the caregiver's message aloud (voice toggle respected)
  // and the microphone takes a break while the message is on screen.
  const momoMsgText = momoMsg?.text;
  const momoMsgAt = momoMsg?.at ?? 0;
  useEffect(() => {
    if (!momoMsgText) return;
    if (memoryTurn) {
      talkEpoch.current++;
      clearMemoryTimer();
      setMemoryTurn(null);
    }
    stopListening();
    speakOut(caregiverFirst + ": " + momoMsgText);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [momoMsgAt]);
  const talkOpen = s.mode === "NORMAL" && talk !== null;
  const talkFns = useRef({
    startListening,
    closeTalk,
    speakOut,
    handleWearerLine,
  });
  talkFns.current = { startListening, closeTalk, speakOut, handleWearerLine };
  useEffect(() => {
    if (!talkOpen) return;
    setTalkStage(experienceMode === "dialogue" ? "chat" : "ask");
    setTalkNudged(false);
    setMemoryTurn(null);
    setChat({ you: null, momo: null });
    setTalkActivity(Date.now());
    talkFns.current.speakOut(
      experienceMode === "dialogue" ? t("talkChatStart") : talkGreeting,
      () => talkFns.current.startListening(),
    );
    return () => {
      talkEpoch.current++;
      clearMemoryTimer();
      stopListening();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [talkOpen]);
  useEffect(() => {
    if (!talkOpen || experienceMode === "dialogue" || memoryTurn?.kind === "photo") return;
    const speaking =
      "speechSynthesis" in window && window.speechSynthesis.speaking;
    const timer = window.setTimeout(
      () => {
        if ("speechSynthesis" in window && window.speechSynthesis.speaking)
          setTalkActivity(Date.now());
        else if (!talkNudged) {
          // First quiet spell: ask once, then keep listening.
          setTalkNudged(true);
          setMemoryTurn(null);
          setChat({ you: null, momo: t("talkStillThere") });
          setTalkActivity(Date.now());
          talkFns.current.speakOut(t("talkStillThere"), () =>
            talkFns.current.startListening(),
          );
        } else talkFns.current.closeTalk();
      },
      speaking ? 1000 : TALK_IDLE_MS,
    );
    return () => window.clearTimeout(timer);
  }, [talkOpen, talkActivity, experienceMode, talkNudged, memoryTurn]);

  if (s.mode === "EMERGENCY_SIMULATED") {
    screen = (
      <div className="wos-sos">
        <div className="wos-sos-icon" aria-hidden="true">
          <Momo state="concerned" />
        </div>
        {speech(watchMessage)}
        <ResolveSOSButton short />
      </div>
    );
  } else if (!s.connected) {
    // An offline watch cannot receive anything. Show one calm line and only
    // the actions that still work on the band itself: Home, Call and SOS.
    screenKey = "offline";
    screen = (
      <div className="wos-center wos-offline">
        <div className="wos-offline-icon" aria-hidden="true">
          <WifiOff size={30} />
        </div>
        {speech(t("offlineWatchLine"))}
        <div className="wos-offline-actions">
          <button
            className="watch-action wos-primary"
            aria-label={t("goHome")}
            onClick={() => s.chooseAssistance("home")}
          >
            <House size={18} /> {t("goHome")}
          </button>
          <button
            className="watch-action"
            aria-label={t("callFamily")}
            onClick={() => s.chooseAssistance("family")}
          >
            <Phone size={18} /> {t("callFamily")}
          </button>
        </div>
      </div>
    );
  } else if (momoMsg && !presenterView) {
    // T4: the caregiver sent Momo a message. One big line with the
    // sender's face; OK returns home. Momo reads it aloud (the Care
    // tools voice toggle mutes her). SOS stays in the footer.
    screenKey = "momo-message";
    screen = (
      <div className="watch-landmark wos-center wos-momo-msg">
        <div className="avatar none wos-msg-avatar" aria-hidden="true">
          {caregiver.slice(0, 1)}
        </div>
        <p className="wos-msg-line">
          <strong>{caregiverFirst}:</strong> {momoMsg.text}
        </p>
        <button className="watch-action wos-primary" onClick={dismissMomoMsg}>
          OK
        </button>
      </div>
    );
  } else if (
    s.wearStatus === "not_worn" &&
    !(
      s.mode === "CHECK_IN" &&
      (s.checkIn?.stage === "question" || s.checkIn?.stage === "help_options")
    )
  ) {
    screenKey = "watch-taken-off";
    screen = (
      <div className="wos-center">
        <Sprout small />
        {speech(t("putWatchOn"))}
      </div>
    );
  } else if (zoneStep) {
    // Every ladder step owns the watch until the wearer answers it. The
    // chip and the phone ladder carry the same step number; the words stay
    // short enough for the watch (one idea, up to three buttons).
    screenKey = `zone-step-${zoneStep}-${z.promptAt}`;
    const askingFamily = zoneStep >= 3;
    const stepTitle =
      zoneStep === 1
        ? t("zoneTitle")
        : zoneStep === 2
          ? t("zoneStillOut")
          : zoneStep === 3
            ? t("zoneCallFamily")
            : t("zoneCaregiverAlerted");
    const acceptGuide = () => {
      z.acceptGuide();
      s.chooseAssistance("home");
    };
    screen = (
      <div
        className={`wos-center wos-zone ${askingFamily ? "wos-zone-call" : ""}`}
        data-step={zoneStep}
      >
        <div className="wos-zone-icon" aria-hidden="true">
          {askingFamily ? <Phone size={28} /> : <MapPin size={28} />}
        </div>
        <span className="wos-zone-step">
          {t("zoneStepOf", { n: zoneStep })}
        </span>
        <strong className="wos-zone-title">{stepTitle}</strong>
        {askingFamily && (
          <span className="wos-zone-status">{t("zoneCaregiverAlerted")}</span>
        )}
        <span className="sr-only">
          {t("zoneDistance", { km: (z.distanceM / 1000).toFixed(2) })}
        </span>
        {askingFamily && (
          <button
            className="watch-action wos-primary"
            onClick={() => s.chooseAssistance("family")}
          >
            <Phone size={18} /> {t("callFamily")}
          </button>
        )}
        <button
          className={`watch-action ${askingFamily ? "wos-secondary" : "wos-primary"}`}
          onClick={acceptGuide}
        >
          <House size={18} /> {t("zoneYes")}
        </button>
        <button className="wos-ghost" onClick={z.decline}>
          {t("zoneNo")}
        </button>
        {zonePrompt && <span className="wos-zone-timer" aria-hidden="true" />}
      </div>
    );
  } else if (s.mode === "GUIDED_RETURN") {
    screenKey = `guide-${landmark?.id ?? "none"}`;
    // Landmark-led and minimal: one big photo of the place, one short line,
    // big buttons. Progress is the dots; distance and repeats are left out.
    screen = landmark ? (
      <div
        className={`watch-landmark wos-guide2 ${walking ? "is-walking" : ""} ${experienceMode === "focus" ? "is-focus" : ""}`}
      >
        <span
          className="wos-dots"
          role="img"
          aria-label={t("stopOf", {
            n: s.guideIndex + 1,
            total: approved.length,
          })}
        >
          {approved.map((l, i) => (
            <i
              key={l.id}
              className={
                i < s.guideIndex ? "done" : i === s.guideIndex ? "now" : ""
              }
            />
          ))}
        </span>
        {walking && (
          <div className="wos-dir2" aria-live="polite">
            <DirectionIcon />
            <b>{shortDirection}</b>
            <i className="wos-leg-bar" aria-hidden="true">
              <i style={{ width: `${Math.round(legDone * 100)}%` }} />
            </i>
          </div>
        )}
        <div className="wos-photo2">
          <LandmarkPhoto landmark={landmark} />
        </div>
        <strong className="wos-place">
          {walking ? landmark.name : t("doYouSee", { name: landmark.name })}
        </strong>
        {guidanceBlocked && (
          <p role="status" className="wos-warn">
            {t("guidancePaused")}
          </p>
        )}
        <button
          className="watch-action wos-primary"
          disabled={guidanceBlocked}
          onClick={() => s.nextLandmark(landmark.id)}
        >
          <Check size={20} /> {t("iSeeIt")}
        </button>
        <div className="wos-row2">
          <button
            className="wos-secondary"
            onClick={() => s.chooseAssistance("unrecognized")}
          >
            {t("iDontSeeIt")}
          </button>
          {experienceMode !== "focus" && (
            <button
              className="wos-secondary wos-call-mini"
              aria-label={t("callMyFamily")}
              onClick={() => s.chooseAssistance("family")}
            >
              <Phone size={18} aria-hidden="true" />
              {lang === "id" ? "Telepon" : "Call"}
            </button>
          )}
        </div>
        <button
          className="wos-ghost cancel-guidance"
          onClick={s.cancelGuidance}
        >
          {t("cancelGuidance")}
        </button>
      </div>
    ) : (
      <div className="watch-landmark wos-center">
        <Sprout small />
        <p>{t("noLandmarks")}</p>
        <button className="watch-action" onClick={() => s.event("HELP")}>
          {t("contactCaregiver")}
        </button>
        <button
          className="wos-ghost cancel-guidance"
          onClick={s.cancelGuidance}
        >
          {t("cancelGuidance")}
        </button>
      </div>
    );
  } else if (s.mode === "REORIENTATION") {
    const missed = missedStop;
    screenKey = missed ? `missed-${missed.id}` : screenKey;
    screen = missed ? (
      <div className="wos-center wos-calm-screen">
        {speech(watchMessage)}
        <button
          className="watch-action wos-primary see-it-now"
          onClick={s.seeItNow}
        >
          <Check size={18} /> {t("seeItNow")}
        </button>
        <button
          className="wos-secondary cancel-guidance"
          onClick={s.backToHome}
        >
          {t("endMissedGuidance")}
        </button>
      </div>
    ) : (
      <div className="watch-landmark wos-center wos-calm-screen">
        <div className="wos-breathe" aria-hidden="true">
          <span />
        </div>
        {speech(modeMessage(lang, s.mode, name))}
        <small className="wos-kicker">{t("breathe")}</small>
        {approved[0] && (
          <div className="wos-photo small">
            <LandmarkPhoto landmark={approved[0]} />
          </div>
        )}
        <p>{t("takeTime")}</p>
        {note}
        <button
          className="watch-action wos-primary"
          onClick={() => s.chooseAssistance("family")}
        >
          <Phone size={17} /> {t("helpFamily")}
        </button>
        <button
          className="wos-secondary cancel-guidance"
          onClick={s.backToHome}
        >
          {t("cancelGuidance")}
        </button>
      </div>
    );
  } else if (s.mode === "CAREGIVER_HANDOVER") {
    const status = s.familyRequest?.status;
    if (status === "responded") {
      // Happy ending: one big line, no progress list to read after the call.
      screenKey = "family-replied";
      screen = (
        <div className="wos-center wos-arrived">
          <div className="wos-arrived-badge" aria-hidden="true">
            <Check size={30} />
          </div>
          <strong className="wos-arrived-title">
            {t("caregiverResponded", { caregiver })}
          </strong>
          <CallRecording contactId={s.familyRequest?.contactId} />
          <Sprout small />
          <button
            className="watch-action wos-primary"
            onClick={() => s.answerCheckIn("okay")}
          >
            {t("continueAfter")}
          </button>
        </div>
      );
    } else if (s.familyRequest?.missedAt) {
      // Call lane C2: nobody answered. One line, one next person, Back.
      const next = nextContact(s);
      screenKey = "call-missed";
      screen = (
        <div className="wos-center wos-call-missed">
          <div className="avatar none" aria-hidden="true">
            {caregiver.slice(0, 1)}
          </div>
          <strong className="wos-call-title">{t("noAnswer")}</strong>
          {next && (
            <button
              className="watch-action wos-primary"
              onClick={() => s.callContact(next.id)}
            >
              <Phone size={18} aria-hidden="true" />{" "}
              {t("tryName", { name: next.name })}
            </button>
          )}
          <button className="wos-back" onClick={s.backToHome}>
            <ChevronLeft size={18} aria-hidden="true" /> {t("backHome")}
          </button>
        </div>
      );
    } else if (s.familyRequest) {
      // Call lane C2: ringing. Face, name, "Ringing…" — the ring tone plays.
      screenKey = `call-ringing-${s.familyRequest.id}`;
      screen = (
        <div className="watch-landmark wos-center wos-handover wos-ringing">
          <RingTone />
          <div className={`avatar ${status ?? "none"} wos-ring-pulse`}>
            {caregiver.slice(0, 1)}
          </div>
          <strong>{caregiver}</strong>
          <p>{t("ringing")}</p>
          <small>{t("notifSent")}</small>
          <button className="wos-back" onClick={s.backToHome}>
            <ChevronLeft size={18} aria-hidden="true" /> {t("backHome")}
          </button>
        </div>
      );
    } else {
      screen = (
        <div className="watch-landmark wos-center wos-handover">
          <div className="avatar none">{caregiver.slice(0, 1)}</div>
          <strong>{caregiver}</strong>
          <button
            className="watch-action wos-primary"
            onClick={() => s.chooseAssistance("family")}
          >
            <Phone size={17} /> {t("helpFamily")}
          </button>
          <p>{t("needsReview")}</p>
          <small>{t("notifNone")}</small>
          {note}
          <button className="wos-back" onClick={s.backToHome}>
            <ChevronLeft size={18} aria-hidden="true" /> {t("backHome")}
          </button>
        </div>
      );
    }
  } else if (s.mode === "CHECK_IN" && s.checkIn?.stage === "help_options") {
    screenKey = "help-options";
    screen = (
      <div className="wos-center">
        <Sprout small />
        {speech(t("howHelp"))}
        <div className="watch-controls wos-list">
          <button
            className="watch-action"
            onClick={() => s.chooseAssistance("home")}
          >
            <House size={18} /> {t("helpHome")}
          </button>
          <button
            className="watch-action"
            onClick={() => s.chooseAssistance("family")}
          >
            <Phone size={18} /> {t("helpFamily")}
          </button>
          <button
            className="watch-action"
            onClick={() => s.chooseAssistance("confused")}
          >
            <HandHelping size={18} /> {t("helpConfused")}
          </button>
          <button className="wos-back" onClick={s.returnToCheckIn}>
            <ChevronLeft size={16} /> {t("backCheckIn")}
          </button>
        </div>
      </div>
    );
  } else if (s.mode === "CHECK_IN" && !acknowledged) {
    // The walk's "simulated directions" note belongs to the walk, not to
    // this question: drop it so one question + two answers always fit.
    const walkNote = s.interactionNote.startsWith(
      "These are simulated directions",
    );
    screen = (
      <div className="wos-center">
        <Sprout small />
        {speech(modeMessage(lang, s.mode, name))}
        {!walkNote && note}
        <div className="watch-controls wos-answer">
          <button
            className="watch-action wos-yes"
            onClick={() => s.answerCheckIn("okay")}
          >
            <Heart size={22} />
            {t("okay")}
          </button>
          <button className="wos-help" onClick={() => s.answerCheckIn("help")}>
            <HandHelping size={22} />
            {t("needHelp")}
          </button>
        </div>
      </div>
    );
  } else if (watchUi.memories && s.mode === "NORMAL") {
    screenKey = "memories";
    screen = (
      <div className="wos-memories">
        <MemoryGardenExperience
          onClose={() => {
            watchUi.closeMemories();
            s.dismissAcknowledgment();
          }}
        />
      </div>
    );
  } else if (watchUi.gamePicker && s.mode === "NORMAL") {
    // One screen, three big choices: G1 places, G2 faces and G3 happy places.
    const quiet = { "data-caregiver-skip-notification": "true" } as const;
    screenKey = "game-pick";
    screen = (
      <div className="wos-game-host">
        <div className="wos-game wos-game-pick" data-phase="pick">
          <strong className="wos-game-pick-title" role="status">
            {t("gamePickTitle")}
          </strong>
          <div className="wos-game-choices">
            <button
              type="button"
              className="wos-game-choice"
              onClick={() => watchUi.openGame("landmarks")}
              {...quiet}
            >
              {t("gamePickPlaces")}
            </button>
            <button
              type="button"
              className="wos-game-choice"
              onClick={() => watchUi.openGame("faces")}
              {...quiet}
            >
              {t("gamePickFaces")}
            </button>
            <button
              type="button"
              className="wos-game-choice"
              onClick={() => watchUi.openGame("places")}
              {...quiet}
            >
              {t("gamePickHappy")}
            </button>
          </div>
          <button
            type="button"
            className="wos-game-back"
            onClick={() => {
              watchUi.closeGamePicker();
              s.dismissAcknowledgment();
            }}
            {...quiet}
          >
            {t("gameBackHome")}
          </button>
        </div>
      </div>
    );
  } else if (watchUi.game && s.mode === "NORMAL") {
    // The Game lane is a data-driven quiz. G2 (faces) uses the family list
    // from the store; G3 (happy places) adds one illustrated memory deck.
    const deck =
      watchUi.game === "landmarks"
        ? landmarkQuizDeck(t, s.gameEdits.places)
        : watchUi.game === "faces"
          ? familyQuizDeck(t, s.familyContacts)
          : watchUi.game === "places"
            ? happyPlacesQuizDeck(t, s.gameEdits.happyPlaces)
            : null;
    screenKey = `game-${watchUi.game}`;
    screen = deck ? (
      <div className="wos-game-host">
        <PhotoQuiz
          key={watchUi.game}
          deck={deck}
          onExit={() => {
            watchUi.closeGame();
            s.dismissAcknowledgment();
          }}
        />
      </div>
    ) : null;
  } else if (acknowledged) {
    screenKey = "acknowledged";
    screen = (
      <div className="wos-center">
        <Sprout small />
        {speech(t("hiName", { name: wearerFirst, companion: name }))}
        {note}
        <div className="watch-controls wos-list">
          <button className="watch-action" onClick={watchUi.openMemories}>
            <Leaf size={17} /> {t("openGarden")}
          </button>
          <button className="wos-back" onClick={s.dismissAcknowledgment}>
            {t("returnHome")}
          </button>
        </div>
      </div>
    );
  } else if (arrived && presenterView !== "call-picker") {
    screenKey = "arrived";
    screen = (
      <div className="wos-center wos-arrived">
        <div className="wos-arrived-badge" aria-hidden="true">
          <House size={30} />
        </div>
        <strong className="wos-arrived-title">
          {lang === "id" ? "Selamat datang di rumah." : "Welcome home."}
        </strong>
        <Sprout small />
        <button
          className="watch-action wos-primary"
          onClick={() => {
            setArrived(false);
            s.dismissAcknowledgment();
          }}
        >
          {t("backHome")}
        </button>
      </div>
    );
  } else if (showModePicker) {
    screenKey = "choose-experience-mode";
    const choices = [
      {
        id: "normal" as const,
        label: t("normalMode"),
        hint: t("normalModeHint"),
        icon: Heart,
      },
      {
        id: "focus" as const,
        label: t("focusMode"),
        hint: t("focusModeHint"),
        icon: ArrowUp,
      },
      {
        id: "dialogue" as const,
        label: t("dialogueMode"),
        hint: t("dialogueModeHint", { companion: name }),
        icon: MessageCircle,
      },
    ];
    screen = (
      <div className="wos-center wos-mode-picker">
        <SlidersHorizontal size={27} aria-hidden="true" />
        <strong>{t("chooseMode")}</strong>
        <small className="wos-mode-notice">{t("modeChangeNotice")}</small>
        <div className="watch-controls wos-list">
          {choices.map((choice) => {
            const Icon = choice.icon;
            const selected = experienceMode === choice.id;
            return (
              <button
                key={choice.id}
                className="watch-action wos-mode-choice"
                aria-pressed={selected}
                data-caregiver-action={`Changed watch to ${choice.label} mode`}
                onClick={() => {
                  s.setExperienceMode(choice.id, "wearer");
                  setTalk(null);
                  setShowModePicker(false);
                }}
              >
                <span className="wos-mode-choice-icon">
                  <Icon size={17} />
                </span>
                <span>
                  <strong>{choice.label}</strong>
                  <small>{choice.hint}</small>
                </span>
                {selected && <Check size={16} className="wos-mode-check" />}
              </button>
            );
          })}
          <button className="wos-back" onClick={() => setShowModePicker(false)}>
            <ChevronLeft size={16} /> {t("backHome")}
          </button>
        </div>
      </div>
    );
  } else if (experienceMode === "focus") {
    screenKey = "focus-home";
    screen = (
      <div className="wos-center wos-focus-home">
        <span className="wos-profile-label">FOCUS MODE</span>
        <div className="wos-focus-icon" aria-hidden="true">
          <ArrowUp size={34} />
        </div>
        <strong>{t("focusTitle")}</strong>
        <button
          className="watch-action wos-primary wos-focus-primary"
          onClick={() => s.chooseAssistance("home")}
        >
          <House size={22} /> {t("focusHome")}
        </button>
        <button
          className="wos-secondary"
          onClick={() => s.chooseAssistance("family")}
        >
          <Phone size={18} /> {t("callFamily")}
        </button>
      </div>
    );
  } else if ((pickCall || presenterView === "call-picker") && s.mode === "NORMAL") {
    screenKey = "call-pick";
    screen = (
      <div className="wos-call-pick">
        <strong className="wos-call-title">{t("whoToCall")}</strong>
        <div
          className="wos-call-faces"
          role="group"
          aria-label={t("whoToCall")}
        >
          {callableFamily(s).map((c) => (
            <button
              key={c.id}
              className="wos-call-face"
              aria-label={`${t("callFamily")}: ${c.name}`}
              onClick={() => {
                setPickCall(false);
                s.callContact(c.id);
              }}
            >
              <CallFaceAvatar contact={c} />
              <span className="wos-call-name">{c.name}</span>
              <Phone size={18} aria-hidden="true" />
            </button>
          ))}
        </div>
        <button className="wos-back" onClick={() => setPickCall(false)}>
          <ChevronLeft size={16} /> {t("backHome")}
        </button>
      </div>
    );
  } else if (experienceMode === "dialogue" || talk) {
    // T1: Momo's character + chat. Her face is the biggest thing, her line
    // is the one line on screen; the wearer just talks (no typing).
    screenKey = "talk-chat";
    const opening = talkStage === "ask" && experienceMode !== "dialogue";
    const offering = memoryTurn?.kind === "offer";
    const memoryPhoto = memoryTurn?.kind === "photo" ? memoryTurn.card : null;
    const asking = opening || offering;
    const reply = chat.momo ?? (opening ? talkGreeting : t("talkChatStart"));
    const momoState = talkMomoState(listening, momoSpeaking);
    screen = (
      <div className={`wos-talk ${asking ? "wos-talk-asking" : ""}`}>
        {experienceMode === "dialogue" && (
          <span className="wos-profile-label">DIALOGUE MODE</span>
        )}
        {memoryPhoto ? (
          <div className="wos-talk-memory-photo">
            <Photo src={memoryPhoto.photo} mediaId={memoryPhoto.photoId} alt={memoryPhoto.answer} />
          </div>
        ) : (
          <div className="wos-momo" aria-hidden="true">
            <Momo state={momoState} />
          </div>
        )}
        <p className="wos-bubble" aria-live="polite">
          {reply}
        </p>
        {chat.you && !memoryTurn && <p className="wos-you-said">“{chat.you}”</p>}
        <div className="wos-chat-actions">
          {/* The opening question can be answered by voice or one big tap. */}
          {asking && (
            <div className="wos-talk-answers">
              <button
                className="watch-action wos-primary"
                onClick={() => offering ? answerMemoryOffer(true) : answerTalkQuestion(true)}
              >
                {offering ? null : outsideZone ? (
                  <House size={18} aria-hidden="true" />
                ) : (
                  <MessageCircle size={18} aria-hidden="true" />
                )}
                {offering ? "Yes" : outsideZone ? t("talkYesGuide") : t("talkYesChat")}
              </button>
              <button
                className="watch-action wos-secondary"
                onClick={() => offering ? answerMemoryOffer(false) : answerTalkQuestion(false)}
              >
                {offering ? "No" : outsideZone ? t("talkJustChat") : t("talkNotNow")}
              </button>
            </div>
          )}
          {/* No buttons to talk: Momo listens by herself (like a call).
              While she asks her question the two answers take this row. */}
          <p
            className={`wos-listening ${listening ? "on" : ""}`}
            role="status"
            hidden={asking || !!memoryPhoto}
          >
            <Mic size={18} aria-hidden="true" />
            {lang === "id" ? "Mendengarkan…" : "Listening…"}
          </p>
          <button className="wos-back" onClick={closeTalk}>
            <ChevronLeft size={16} aria-hidden="true" />
            {experienceMode === "dialogue" ? t("focusHome") : t("backHome")}
          </button>
        </div>
      </div>
    );
  } else {
    screenKey = "home";
    screen = (
      <div className="wos-home">
        <div className="wos-hello">
          <Sprout small />
          {speech(t("hiName", { name: wearerFirst, companion: name }))}
        </div>
        {/* Simplified emoji home (TEAM_PLAN v2): Home / Call / Talk / Game.
            Accessible names keep the established task wording. */}
        <div
          className="wos-emoji-grid"
          role="group"
          aria-label="Wearer actions"
        >
          <button
            className="wos-emoji-tile"
            aria-label={t("goHome")}
            onClick={() => s.chooseAssistance("home")}
          >
            <span className="wos-emoji-symbol" aria-hidden="true">
              🏠
            </span>
            <span>{lang === "id" ? "Pulang" : "Home"}</span>
          </button>
          <button
            className="wos-emoji-tile"
            aria-label={t("callFamily")}
            onClick={() => setPickCall(true)}
          >
            <span className="wos-emoji-symbol" aria-hidden="true">
              📞
            </span>
            <span>{lang === "id" ? "Telepon" : "Call"}</span>
          </button>
          <button
            className="wos-emoji-tile"
            aria-label={t("talk")}
            onClick={() => setTalk("intro")}
          >
            <span className="wos-emoji-symbol" aria-hidden="true">
              💬
            </span>
            <span>{lang === "id" ? "Obrolan" : "Talk"}</span>
          </button>
          <button
            className="wos-emoji-tile"
            aria-label={t("game")}
            onClick={watchUi.openGamePicker}
          >
            <span className="wos-emoji-symbol" aria-hidden="true">
              🎮
            </span>
            <span>{lang === "id" ? "Permainan" : "Game"}</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`watch-area mode-${s.mode.toLowerCase()} experience-${experienceMode} ${s.attachment} ${compact ? "compact" : ""} ${buzzing ? "buzz" : ""} ${ringing ? "find-ring" : ""} ${zoneStep ? "zone-alert" : ""}`}
      onClickCapture={captureWatchAction}
    >
      <div className="watch-strap top" />
      <div className="watch" ref={watchRef}>
        <div className="watch-crown" aria-hidden="true" />
        <div className="watch-side-button" aria-hidden="true" />
        {/* wh-screen: ownership hook for watch-ui.css — its rules anchor on
            this class so they out-rank the shared upgrade.css tiers even
            though that file is bundled after this component's styles. */}
        <div className="watch-screen wos wh-screen">
          {/* Minimal status row (minimal-text rule): the time plus only the
              signals that matter to the wearer. The companion name is spoken
              by the greeting below; battery appears only when it is low. */}
          <div className="watch-status">
            <span>
              {now.toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </span>
            <span className="watch-signal">
              {s.connected ? (
                <i className="wos-live" aria-label="Connected" />
              ) : (
                <>
                  <WifiOff size={12} />
                  <span>{t("offline")}</span>
                </>
              )}
              {s.battery <= 20 && (
                <>
                  <BatteryLow size={16} className="wos-low" />
                  <span>{s.battery}%</span>
                </>
              )}
            </span>
          </div>
          <span className="sr-only">
            {attachmentNames[s.attachment]} · {wearLabels[s.wearStatus]}{" "}
            (inferred)
          </span>
          <div className="wos-body" data-screen={screenKey} key={screenKey}>
            {screen}
          </div>
          <div className="wos-footer">
            {/* No mode button on the watch: the caregiver sets Normal / Focus /
                Dialogue from the phone, so the wearer only sees the 4 buttons. */}
            {s.guidanceActive &&
              s.mode !== "GUIDED_RETURN" &&
              s.mode !== "EMERGENCY_SIMULATED" && (
                <button
                  className="wos-ghost cancel-guidance wos-footer-cancel"
                  onClick={s.cancelGuidance}
                >
                  {t("cancelGuidance")}
                </button>
              )}
            <SOSButton />
          </div>
          {ringing && (
            <div className="wos-find" role="alert">
              <span className="wos-find-icon" aria-hidden="true">
                <BellRing size={28} />
              </span>
              <strong>{t("findTitle")}</strong>
              <p>{t("findBody", { caregiver: ringing.by })}</p>
              <button
                className="wos-stop"
                onClick={() => useFind.getState().stop()}
              >
                <BellOff size={17} /> {t("watchFindStop")}
              </button>
            </div>
          )}
        </div>
      </div>
      <div className="watch-strap bottom" />
    </div>
  );
}
