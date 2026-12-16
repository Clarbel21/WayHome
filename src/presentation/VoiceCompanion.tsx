import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { useStore } from "../store";
import { useMediaURL } from "../memory/media";
import { SoftSprout } from "../components/SoftSprout";
import { ArrowLeft, ArrowRight, ArrowUp, Phone, Siren } from "lucide-react";
import { useCallTimer } from "./CallCard";
import { BLUE_GATE_PHOTO, PHOTO_TURN } from "./scriptStory";

/** The staged call, shown at the top of the watch while Momo stays visible. */
function WatchCall() {
  const call = useTheatre((t) => t.call);
  const time = useCallTimer(call);
  const gate = useStore((s) => s.landmarks.find((l) => l.id === BLUE_GATE_PHOTO));
  if (call === "none") return null;
  return (
    <div className={`voice-watch-call is-${call}`}>
      <span className="voice-watch-call-icon" aria-hidden="true">
        {call === "police" ? <Siren size={22} /> : <Phone size={22} />}
      </span>
      <strong>{call === "police" ? "Sam is calling the police" : "Sam"}</strong>
      <small>
        {call === "ringing"
          ? "Calling…"
          : call === "connected"
            ? time
            : "Your location was sent"}
      </small>
      {call === "police" && gate && <img src={gate.photo} alt="" />}
    </div>
  );
}
import {
  useVoiceSession,
  useVoicePreferences,
  syncVoiceContext,
  shortPress,
  receiveVoice,
  currentLandmark,
  showingLandmarkPhoto,
  landmarkLoaded,
  landmarkFailed,
  nextSupportBeat,
  SUPPORT_PAUSE_MS,
} from "./voiceModel";
import "./voice-watch.css";
import { useTheatre } from "./theatre";
import { nextPresentation } from "./presentationFlow";
import { clipForLine, playRecordedLine } from "./recordedSpeech";

export interface VoiceWatchHandle {
  press: () => void;
  retry: () => void;
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult:
    | ((event: {
        results: ArrayLike<
          ArrayLike<{ transcript: string; confidence?: number }>
        >;
      }) => void)
    | null;
  onend: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  start: () => void;
  abort: () => void;
}
type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

function LandmarkImage() {
  const v = useVoiceSession();
  const landmark = currentLandmark();
  const media = useMediaURL(landmark?.photoId);
  const epoch = v.photoEpoch;
  useEffect(() => {
    if (landmark?.photoId && media.error) landmarkFailed(epoch);
  }, [landmark?.photoId, media.error, epoch]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (!useVoiceSession.getState().photoReady) landmarkFailed(epoch);
    }, 12_000);
    return () => clearTimeout(timer);
  }, [epoch]);
  if (!landmark || (landmark.photoId && !media.url)) return null;
  const path =
    media.url ||
    (landmark.photo.startsWith("/images/")
      ? `${import.meta.env.BASE_URL}${landmark.photo.slice(1)}`
      : landmark.photo);
  return (
    <img
      key={`${landmark.id}:${epoch}`}
      src={path}
      alt={landmark.name}
      onLoad={() => landmarkLoaded(epoch)}
      onError={() => landmarkFailed(epoch)}
      draggable={false}
    />
  );
}

/** The big arrow that pops in the middle of a route photo once a second. */
function DirectionPop() {
  const v = useVoiceSession();
  const turn = PHOTO_TURN[currentLandmark()?.id ?? ""];
  if (!turn || !v.photoReady) return null;
  const Icon =
    turn === "left" ? ArrowLeft : turn === "right" ? ArrowRight : ArrowUp;
  return (
    <div
      className="voice-watch-arrow"
      data-turn={turn}
      data-testid="watch-direction-arrow"
      aria-hidden="true"
    >
      <span>
        <Icon strokeWidth={3.2} />
      </span>
    </div>
  );
}

/** One screen, no touch targets or visible words. The side button owns input. */
export const VoiceCompanion = forwardRef<VoiceWatchHandle>(
  function VoiceCompanion(_, ref) {
    const core = useStore();
    const v = useVoiceSession();
    const voiceEnabled = useVoicePreferences((p) => p.voiceEnabled);
    const inputMode = useVoicePreferences((p) => p.inputMode);
    const [visible, setVisible] = useState(!document.hidden);
    const [retry, setRetry] = useState(0);
    const recognition = useRef<Recognition | null>(null);
    const speechEpoch = useRef(0);
    const routeKey = JSON.stringify(core.landmarks);
    const contextKey = `${core.mode}:${core.checkIn?.id}:${core.checkIn?.repeats}:${core.incident?.id}:${core.incident?.revision}:${core.incident?.stage}`;
    useEffect(() => {
      syncVoiceContext();
    }, [
      contextKey,
      routeKey,
      core.connected,
      core.wearStatus,
      core.signals.gpsConfidence,
    ]);

    useImperativeHandle(
      ref,
      () => ({
        press() {
          useVoiceSession.setState({ paused: false });
          setRetry((n) => n + 1);
          if (useTheatre.getState().scenario) nextPresentation();
          else shortPress();
        },
        retry() {
          useVoiceSession.setState({ paused: false });
          setRetry((n) => n + 1);
          shortPress();
        },
      }),
      [],
    );

    useEffect(() => {
      const visibility = () => {
        setVisible(!document.hidden);
        useVoiceSession.setState({ paused: document.hidden });
      };
      document.addEventListener("visibilitychange", visibility);
      return () => document.removeEventListener("visibilitychange", visibility);
    }, []);

    // One owned speech/recognition turn. Cancellation invalidates every callback
    // before abort() can fire onend. It never submits a guessed answer.
    useEffect(() => {
      const epoch = ++speechEpoch.current;
      let disposed = false,
        finished = false,
        listenTimer: number | undefined,
        watchdog: number | undefined;
      let rec: Recognition | null = null;
      let stopRecording: (() => void) | null = null;
      const live = () =>
        !disposed &&
        epoch === speechEpoch.current &&
        useVoiceSession.getState().lineId === v.lineId &&
        visible &&
        !document.hidden;
      const stopRec = () => {
        if (!rec) return;
        rec.onend = rec.onerror = rec.onresult = null;
        try {
          rec.abort();
        } catch {
          /* Already stopped. */
        }
        if (recognition.current === rec) recognition.current = null;
        rec = null;
      };
      const listen = () => {
        const state = useVoiceSession.getState();
        if (inputMode !== "live") {
          useVoiceSession.setState({
            microphone: "not-started",
            listening: false,
          });
          return;
        }
        if (!live() || state.phase === "idle" || state.paused) return;
        const Engine =
          (window as SpeechWindow).SpeechRecognition ||
          (window as SpeechWindow).webkitSpeechRecognition;
        if (!Engine) {
          useVoiceSession.setState({
            microphone: "unavailable",
            listening: false,
          });
          return;
        }
        try {
          stopRec();
          rec = new Engine();
          recognition.current = rec;
          rec.lang = "en-US";
          rec.continuous = false;
          rec.interimResults = false;
          let answered = false,
            denied = false;
          rec.onresult = (event) => {
            if (!live() || answered) return;
            const result = event.results[0]?.[0];
            if (!result?.transcript) return;
            answered = true;
            stopRec();
            useVoiceSession.setState({ listening: false });
            receiveVoice(result.transcript, result.confidence ?? 1);
          };
          rec.onerror = (event) => {
            if (!live()) return;
            denied =
              event.error === "not-allowed" ||
              event.error === "service-not-allowed" ||
              event.error === "audio-capture";
            useVoiceSession.setState({
              microphone: denied
                ? "permission-needed"
                : event.error === "no-speech"
                  ? "quiet"
                  : "error",
              listening: false,
            });
          };
          rec.onend = () => {
            if (!live() || answered || denied) return;
            useVoiceSession.setState({ listening: false, microphone: "quiet" });
            listenTimer = window.setTimeout(listen, 800);
          };
          rec.start();
          useVoiceSession.setState({
            microphone: "listening",
            listening: true,
          });
        } catch {
          useVoiceSession.setState({
            microphone: "permission-needed",
            listening: false,
          });
        }
      };
      const finish = () => {
        if (!live() || finished) return;
        finished = true;
        clearTimeout(watchdog);
        useVoiceSession.setState({
          speaking: false,
          audio: voiceEnabled ? "ready" : "muted",
        });
        listen();
      };
      if (!visible || v.paused) {
        useVoiceSession.setState({ speaking: false, listening: false });
      } else if (!v.line) {
        useVoiceSession.setState({ speaking: false, listening: false });
      } else if (!voiceEnabled) {
        useVoiceSession.setState({ speaking: false, audio: "muted" });
        listen();
      } else if (clipForLine(v.line)) {
        const playback = playRecordedLine(v.line, {
          start: () => {
            if (live())
              useVoiceSession.setState({
                speaking: true,
                listening: false,
                audio: "speaking",
                microphone: inputMode === "live" ? "quiet" : "not-started",
              });
          },
          end: finish,
          error: () => {
            if (!live() || finished) return;
            finished = true;
            clearTimeout(watchdog);
            useVoiceSession.setState({ speaking: false, audio: "blocked" });
            listen();
          },
        });
        stopRecording = playback?.cancel || null;
        watchdog = window.setTimeout(
          () => {
            if (!live() || finished) return;
            finished = true;
            stopRecording?.();
            useVoiceSession.setState({ speaking: false, audio: "blocked" });
            listen();
          },
          ((playback?.duration || 20) + 10) * 1000,
        );
      } else if (inputMode === "theatre") {
        // A missing stage recording is reported to the presenter. Never
        // silently replace the chosen neural voice with a robotic system one.
        useVoiceSession.setState({
          speaking: false,
          listening: false,
          audio: "unavailable",
        });
      } else if (
        !("speechSynthesis" in window) ||
        !("SpeechSynthesisUtterance" in window)
      ) {
        useVoiceSession.setState({ audio: "unavailable", speaking: false });
        listen();
      } else {
        const utterance = new SpeechSynthesisUtterance(v.line);
        utterance.lang = "en-US";
        utterance.rate = 0.88;
        utterance.pitch = 1.04;
        const voices = window.speechSynthesis.getVoices?.() || [];
        const voice =
          voices.find((voice) =>
            /Microsoft.*(?:Jenny|Ava|Emma|Aria)/i.test(voice.name),
          ) ||
          voices.find(
            (voice) =>
              /natural|neural/i.test(voice.name) && voice.lang.startsWith("en"),
          ) ||
          voices.find((voice) => voice.lang.startsWith("en"));
        if (voice) utterance.voice = voice;
        utterance.onend = finish;
        utterance.onerror = () => {
          if (!live() || finished) return;
          finished = true;
          clearTimeout(watchdog);
          useVoiceSession.setState({ audio: "blocked", speaking: false });
          listen();
        };
        useVoiceSession.setState({
          speaking: true,
          listening: false,
          microphone: inputMode === "live" ? "quiet" : "not-started",
          audio: "speaking",
        });
        try {
          window.speechSynthesis.speak(utterance);
          watchdog = window.setTimeout(
            () => {
              if (!live() || finished) return;
              finished = true;
              window.speechSynthesis.cancel();
              useVoiceSession.setState({ speaking: false, audio: "blocked" });
              listen();
            },
            Math.max(12_000, v.line.split(/\s+/).length * 750 + 5000),
          );
        } catch {
          utterance.onerror?.(new Event("error") as SpeechSynthesisErrorEvent);
        }
      }
      return () => {
        disposed = true;
        speechEpoch.current++;
        clearTimeout(listenTimer);
        clearTimeout(watchdog);
        stopRec();
        stopRecording?.();
        if ("speechSynthesis" in window) window.speechSynthesis.cancel();
      };
    }, [v.lineId, voiceEnabled, visible, retry, v.paused, inputMode]);

    useEffect(() => {
      if (
        inputMode !== "live" ||
        !visible ||
        v.paused ||
        v.speaking ||
        !["calming", "direction"].includes(v.phase)
      )
        return;
      const timer = window.setTimeout(nextSupportBeat, SUPPORT_PAUSE_MS);
      return () => clearTimeout(timer);
    }, [v.phase, v.lineId, v.speaking, visible, v.paused, inputMode]);

    useEffect(
      () => () => {
        useVoiceSession.setState({
          speaking: false,
          listening: false,
          paused: false,
          context: "",
        });
      },
      [],
    );

    const urgent = !!core.incident && core.incident.stage !== "resolved";
    const attention = urgent || v.phase === "check-in";
    const expression = v.speaking
      ? "speaking"
      : attention || v.phase === "waiting"
        ? "concerned"
        : v.listening
          ? "listening"
          : "idle";
    return (
      <div
        className={`voice-watch ${core.settings.reducedMotion ? "reduce-motion" : ""}`}
        data-phase={v.phase}
        data-urgent={urgent}
        role="group"
        aria-label="Sprout voice companion display"
      >
        <div
          className={`voice-watch-portrait ${showingLandmarkPhoto(v) ? "is-away" : ""}`}
        >
          <SoftSprout
            state={expression}
            worried={attention || v.phase === "waiting"}
          />
        </div>
        <div
          className={`voice-watch-photo ${showingLandmarkPhoto(v) ? "is-present" : ""}`}
        >
          {(v.phase === "landmark" || v.phase === "direction") && (
            <>
              <LandmarkImage />
              <DirectionPop />
            </>
          )}
        </div>
        <WatchCall />
        {attention && (
          <div className="voice-watch-aura" aria-hidden="true">
            <i />
          </div>
        )}
        <span className="sr-only" role="status" aria-live="polite">
          {v.line}
        </span>
      </div>
    );
  },
);
