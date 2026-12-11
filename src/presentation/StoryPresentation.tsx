import { Link } from "react-router-dom";
import {
  SproutConnectButton,
  WatchConnection,
  WatchMirror,
} from "./WatchConnection";
import { presentationWatch, useWatchLink } from "./watchLink";
import { canAdvancePresentation } from "./presentationGuard";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Settings2,
  X,
  Watch,
  ShieldAlert,
} from "lucide-react";
import { VoiceCompanion, type VoiceWatchHandle } from "./VoiceCompanion";
import { VoiceControls } from "./VoiceControls";
import { navigable, useStore } from "../store";
import { ResolveSOSButton } from "../components/ResolveSOSButton";
import { SOSButton } from "../components/SOSButton";
import { installDisorientation, stopReplay } from "../disorientation";
import { useTheatre, disposeTheatreAudio, stopTheatre } from "./theatre";
import {
  useVoiceSession,
  useVoicePreferences,
  restartSupport,
  prepareStoryPlaces,
  currentLandmark,
  showingLandmarkPhoto,
} from "./voiceModel";
import {
  usePresentation,
  presentationSlides,
  nextPresentation,
  previousPresentation,
  restartPresentation,
  resetPresentationSlides,
  presentationInterrupted,
  presentationAdvanceHold,
  presentationRouteNeedsRetry,
  retryPresentationRoute,
  presentationNextCue,
} from "./presentationFlow";
import { hangingCord, cordPath } from "./necklace";
import "./presentation.css";
import "./voice-watch.css";
import "./journey.css";
const asset = (file: string) => `${import.meta.env.BASE_URL}story/${file}`;
function NecklaceCord({
  device,
  stage,
}: {
  device: React.RefObject<HTMLDivElement | null>;
  stage: React.RefObject<HTMLElement | null>;
}) {
  const [geometry, setGeometry] = useState({
    width: 1000,
    height: 700,
    lx: 400,
    rx: 600,
    y: 200,
    threadDepth: 16,
  });
  useEffect(() => {
    if (!device.current || !stage.current) return;
    const measure = () => {
      const d = device.current!.getBoundingClientRect(),
        s = stage.current!.getBoundingClientRect();
      setGeometry({
        width: s.width,
        height: s.height,
        lx: d.left - s.left + d.width * 0.28,
        rx: d.left - s.left + d.width * 0.72,
        y: d.top - s.top + d.height * 0.219,
        threadDepth: d.height * 0.04,
      });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(device.current);
    observer.observe(stage.current);
    measure();
    return () => observer.disconnect();
  }, [device, stage]);
  const { width: w, height: h, lx, rx, y, threadDepth } = geometry;
  const left = cordPath(hangingCord({ x: -12, y: -12 }, { x: lx, y }));
  const right = cordPath(hangingCord({ x: rx, y }, { x: w + 12, y: -12 }));
  // The connecting portion is behind the solid case. Both visible spans
  // enter the transparent eyelets, with a short front strand inside each.
  const path = `${left} L ${lx} ${y + threadDepth} Q ${(lx + rx) / 2} ${y + threadDepth * 2}, ${rx} ${y + threadDepth} L ${rx} ${y} ${right}`;
  return (
    <svg
      className="story-necklace-cord"
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path d={path} className="story-cord-shadow" />
      <path d={path} className="story-cord-base" />
      <path d={path} className="story-cord-light" />
    </svg>
  );
}

function LiveDevice({
  necklace,
  device,
  shortPressEnabled,
}: {
  necklace: boolean;
  device: React.RefObject<HTMLDivElement | null>;
  shortPressEnabled: boolean;
}) {
  const screen = useRef<HTMLDivElement>(null);
  const voiceWatch = useRef<VoiceWatchHandle>(null);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const element = screen.current;
    if (!element) return;
    const observer = new ResizeObserver(() =>
      setScale(element.clientWidth / 300),
    );
    observer.observe(element);
    setScale(element.clientWidth / 300);
    return () => observer.disconnect();
  }, []);
  return (
    <div
      className="story-device"
      ref={device}
      data-wear={necklace ? "necklace" : "watch"}
      aria-label={
        necklace
          ? "WayHome necklace design with live interface"
          : "WayHome watch design with live interface"
      }
    >
      <img
        className="story-hardware"
        src={asset(necklace ? "wayhome-pendant.png" : "wayhome-watch.png")}
        alt=""
        draggable={false}
      />
      {necklace && (
        <svg
          className="story-threaded-loops"
          viewBox="0 0 1024 1536"
          aria-hidden="true"
        >
          <defs>
            <clipPath id="story-eyelet-openings">
              <rect x="276" y="321" width="25" height="38" rx="10" />
              <rect x="724" y="321" width="25" height="38" rx="10" />
            </clipPath>
          </defs>
          <g clipPath="url(#story-eyelet-openings)">
            <path
              className="story-thread-base"
              d="M287 330 Q282 348 294 362 M737 330 Q742 348 730 362"
            />
            <path
              className="story-thread-highlight"
              d="M284 330 Q280 348 291 362 M734 330 Q739 348 727 362"
            />
          </g>
        </svg>
      )}
      <div className="story-screen-aperture" ref={screen}>
        <div className="story-live-ui" style={{ transform: `scale(${scale})` }}>
          <VoiceCompanion ref={voiceWatch} />
          <WatchMirror />
        </div>
      </div>
      <SOSButton
        label="Side button — press to talk or confirm; SOS"
        className="story-side-sos"
        onShortPress={
          shortPressEnabled ? () => voiceWatch.current?.press() : undefined
        }
      />
    </div>
  );
}

export function StoryPresentation() {
  const flow = usePresentation(),
    theatre = useTheatre(),
    core = useStore(),
    voice = useVoiceSession();
  const [necklace, setNecklace] = useState(false);
  const [presenter, setPresenter] = useState(false);
  const presenterPanel = useRef<HTMLElement>(null);
  const routeReviewRequested = useRef(false);
  const preferredRoute = useVoicePreferences((s) => s.routeIds);
  const watchStatus = useWatchLink((s) => s.status);
  useEffect(() => presentationWatch.start(), []);
  useEffect(() => {
    presentationWatch.setInputEnabled(!presenter);
  }, [presenter]);
  const [imageError, setImageError] = useState(false);
  const stage = useRef<HTMLElement>(null),
    device = useRef<HTMLDivElement>(null);
  const slides = presentationSlides(),
    current = slides[flow.index] || slides[0];
  const interrupted = presentationInterrupted();
  const landmark = currentLandmark();
  const direction = voice.phase === "direction" && showingLandmarkPhoto(voice) &&
    current.id === `direction-${landmark?.id}` ? landmark : undefined;
  const turn = direction?.instruction.match(/^(Go straight|Turn left|Turn right)\b/i)?.[0];
  const TurnIcon = turn?.toLowerCase() === "turn left"
    ? ArrowLeft
    : turn?.toLowerCase() === "turn right" ? ArrowRight : ArrowUp;
  const incident = !!core.incident && core.incident.stage !== "resolved";
  const locked = flow.routeIds.length > 0;
  const routeIds = locked ? flow.routeIds : preferredRoute;
  const routeNeedsReview = routeIds.some((id) => {
    const place = core.landmarks.find((landmark) => landmark.id === id);
    return !place || !navigable(place) || !place.photo.trim() ||
      !place.instruction.trim();
  });
  const hold = presentationAdvanceHold(flow, slides);
  const routeNeedsRetry = presentationRouteNeedsRetry(flow, slides);
  const cue = presentationNextCue(
    current,
    slides[flow.index + 1],
    flow.index < flow.furthest,
  );
  function openRouteReview() {
    routeReviewRequested.current = true;
    setPresenter(true);
  }
  useLayoutEffect(() => {
    if (!presenter || !routeReviewRequested.current) return;
    routeReviewRequested.current = false;
    const summary = presenterPanel.current?.querySelector<HTMLElement>(
      "details.voice-route-review summary",
    );
    summary?.focus();
    summary?.scrollIntoView({ block: "start" });
  }, [presenter]);
  useEffect(() => {
    prepareStoryPlaces();
  }, []);
  useEffect(() => {
    if (
      current.id !== "sos" ||
      flow.index !== flow.furthest ||
      interrupted ||
      presenter ||
      voice.paused ||
      !canAdvancePresentation() ||
      document.hidden
    )
      return;
    const timer = window.setTimeout(
      () => {
        if (!document.hidden) nextPresentation();
      },
      Math.max(0, flow.callReadyAt - Date.now()) + 20,
    );
    return () => clearTimeout(timer);
  }, [
    current.id,
    flow.index,
    flow.furthest,
    flow.callReadyAt,
    interrupted,
    presenter,
    voice.paused,
    watchStatus,
  ]);
  useLayoutEffect(() => {
    installDisorientation();
    const key = (event: KeyboardEvent) => {
      const target = event.target;
      if (
        event.repeat || event.isComposing || event.metaKey ||
        event.ctrlKey || event.altKey
      )
        return;
      if (
        target instanceof Element &&
        target.closest("input,textarea,select,dialog,[contenteditable=true]")
      )
        return;
      if (event.key.toLowerCase() === "p") {
        event.preventDefault();
        setPresenter((open) => !open);
        return;
      }
      if (event.key === "Escape") {
        setPresenter(false);
        return;
      }
      if (presenter || event.defaultPrevented) return;
      if (
        event.code === "Space" &&
        target instanceof Element &&
        target.closest("button,a,summary")
      )
        return;
      if (event.code === "Space" || event.key === "ArrowRight") {
        event.preventDefault();
        nextPresentation();
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        previousPresentation();
      }
    };
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
    };
  }, [presenter]);
  useEffect(
    () => () => {
      stopReplay();
      stopTheatre();
      disposeTheatreAudio();
      useVoiceSession.setState(useVoiceSession.getInitialState(), true);
      resetPresentationSlides();
    },
    [],
  );
  const next = () => nextPresentation();
  return (
    <div
      data-watch-status={watchStatus}
      className={`story-page journey-page ${necklace ? "is-necklace" : "is-watch"} ${core.settings.reducedMotion ? "reduce-motion" : ""}`}
    >
      <header className="story-header">
        <span className="story-brand">
          WayHome<span>.</span>
        </span>
        <div className="journey-header-actions">
          <div
            className="story-wear-choice"
            role="group"
            aria-label="Product form"
          >
            <button
              aria-label="Watch"
              title="Watch"
              aria-pressed={!necklace}
              onClick={() => setNecklace(false)}
            >
              <Watch size={14} aria-hidden="true" />{" "}
              <span className="journey-form-name">Watch</span>
            </button>
            <button
              aria-label="Necklace"
              title="Necklace"
              aria-pressed={necklace}
              onClick={() => setNecklace(true)}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                aria-hidden="true"
              >
                <path d="M5 3v5a7 7 0 0 0 14 0V3M12 15l3 3-3 3-3-3z" />
              </svg>
              <span className="journey-form-name">Necklace</span>
            </button>
          </div>
          <SproutConnectButton onDetails={() => setPresenter(true)} />
          {incident && (
            <button
              className="journey-icon journey-urgent"
              aria-label="Review active simulated SOS"
              onClick={() => setPresenter(true)}
            >
              <ShieldAlert size={18} />
            </button>
          )}
          <button
            className="journey-icon"
            aria-label="Presenter settings"
            title="Presenter settings · P"
            aria-expanded={presenter}
            onClick={() => setPresenter((open) => !open)}
          >
            <Settings2 size={18} />
          </button>
        </div>
      </header>
      <main
        className="story-stage journey-stage"
        ref={stage}
        data-slide={current.id}
        data-layout={interrupted ? "scene" : current.layout}
        data-chapter={current.chapter}
      >
        <div className="story-photo">
          {!imageError && (
            <img
              src={asset("the-walk.png")}
              alt="A grandmother walking with her dog along a quiet garden path"
              onError={() => setImageError(true)}
            />
          )}
          <div className="story-photo-shade" />
          <div className="story-photo-caption">
            <p>
              For the life
              <br />
              they love.
            </p>
            {imageError && <small role="status">Scene image unavailable</small>}
          </div>
        </div>
        {necklace && <NecklaceCord stage={stage} device={device} />}
        <LiveDevice
          necklace={necklace}
          device={device}
          shortPressEnabled={!presenter}
        />
        <section className="story-editorial">
          <div
            className="journey-navigation"
            role="group"
            aria-label="Presentation navigation"
          >
            <button
              className="journey-icon"
              aria-label="Previous slide"
              disabled={flow.index === 0}
              onClick={(event) => {
                previousPresentation();
                event.currentTarget.blur();
              }}
            >
              <ArrowLeft size={17} />
            </button>
            <span aria-label={`Slide ${flow.index + 1} of ${slides.length}`}>
              {String(flow.index + 1).padStart(2, "0")} /{" "}
              {String(slides.length).padStart(2, "0")}
            </span>
            <button
              className="journey-icon journey-next"
              aria-label="Next slide"
              title="Next slide · Space"
              aria-describedby={
                !interrupted && (hold || cue) ? "presentation-next-cue" : undefined
              }
              disabled={flow.index === slides.length - 1 || presenter || !!hold}
              onClick={(event) => {
                next();
                event.currentTarget.blur();
              }}
            >
              <span>Next slide</span>
              <ArrowRight size={17} aria-hidden="true" />
            </button>
          </div>
          <article
            className="story-copy journey-copy"
            key={current.id}
            aria-labelledby="story-title"
          >
            {current.eyebrow && (
              <p className="story-eyebrow journey-eyebrow">{current.eyebrow}</p>
            )}
            <h1 id="story-title">
              {interrupted ? (
                <>
                  Support
                  <br />
                  <em>comes first.</em>
                </>
              ) : direction ? (
                <>
                  {turn ? <TurnIcon className="journey-direction-icon" aria-hidden="true" /> : null}
                  {turn || "Follow the landmark"}
                </>
              ) : (
                <>
                  {current.title[0]}
                  <br />
                  <em>{current.title[1]}</em>
                </>
              )}
            </h1>
            <p className="story-description">
              {interrupted
                ? "An active help request needs caregiver review."
                : direction
                  ? direction.instruction
                  : current.landmarkId
                  ? landmark?.name || current.body
                  : current.body}
            </p>
            {!interrupted && (hold || cue) && (
              <p className="journey-next-cue" id="presentation-next-cue" aria-live="polite">
                {hold || cue}
              </p>
            )}
            {!interrupted && routeNeedsRetry && (
              <button type="button" className="journey-review" onClick={retryPresentationRoute}>
                Retry this landmark
              </button>
            )}
            {!interrupted && routeNeedsReview &&
              (current.id === "innovation" || current.id === "question") && (
                <button type="button" className="journey-review" onClick={openRouteReview}>
                  Review demo route
                </button>
              )}
            {theatre.call !== "none" && (
              <span className="sr-only journey-call" role="status">
                {theatre.call === "ringing"
                  ? "Simulated caregiver call requested"
                  : "Simulated caregiver support connected"}
              </span>
            )}
            {(flow.message || theatre.error || voice.blocked) &&
              !interrupted && (
                <div className="journey-inline-error" role="status">
                  {!hold && <p>{flow.message || theatre.error || voice.blocked}</p>}
                  {voice.phase === "waiting" && (
                    <button
                      className="journey-review"
                      onClick={openRouteReview}
                    >
                      Review route & device
                    </button>
                  )}
                </div>
              )}
            {interrupted && (
              <button
                className="journey-review"
                onClick={() => setPresenter(true)}
              >
                Open caregiver review
              </button>
            )}
          </article>
          <span className="journey-provenance">
            Prototype · simulated sensing & calls
          </span>
        </section>
      </main>
      {presenter && (
        <aside className="journey-presenter" aria-label="Presenter controls" ref={presenterPanel}>
          <div className="journey-presenter-heading">
            <strong>Presenter</strong>
            <button
              className="journey-icon"
              aria-label="Close presenter settings"
              onClick={() => setPresenter(false)}
            >
              <X size={18} />
            </button>
          </div>
          <p>
            Follow Next slide on the website. Space, Right Arrow, and a short
            press on the paired watch advance the same cue. The first press on
            a photo confirms recognition, and the next confirms arrival.
            Use Left Arrow to review earlier slides.
          </p>
          {theatre.actor && (
            <p className="journey-actor">
              <strong>Actor cue</strong> {theatre.actor}
            </p>
          )}
          {(flow.message || theatre.error) && (
            <p className="journey-error" role="status">
              {flow.message || theatre.error}
            </p>
          )}
          <p>
            Voice: {voice.audio}. Microphone is off in the scripted
            presentation.
          </p>
          <nav
            className="journey-experience-links"
            aria-label="Other WayHome views"
          >
            <Link to="/together">Interactive prototype</Link>
            <Link to="/caregiver">Caregiver dashboard</Link>
            <Link to="/overview">Product overview</Link>
          </nav>
          <WatchConnection />
          {incident && <ResolveSOSButton />}
          <button
            className="journey-review"
            disabled={incident}
            onClick={() => restartPresentation()}
          >
            Reset Presentation
          </button>
          <button
            className="journey-review"
            onClick={() => {
              useVoiceSession.setState((v) => ({
                lineId: v.lineId + 1,
                paused: false,
              }));
            }}
          >
            Replay current voice
          </button>
          <VoiceControls routeLocked={locked} onRetryRoute={() => {
            if (!routeNeedsRetry) {
              restartSupport();
              return;
            }
            if (retryPresentationRoute()) setPresenter(false);
          }} />
          <p className="journey-limits">
            All location, pulse, calls and emergency actions are staged. No real
            dispatch. Landmark recognition never resolves SOS. Navigation
            approval is separate.
          </p>
        </aside>
      )}
    </div>
  );
}
