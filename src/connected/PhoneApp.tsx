import { useEffect, useMemo, useRef, useState } from "react";
import {
  Home,
  MessageCircle,
  Settings2,
  Bell,
  Phone,
  PhoneOff,
  Volume2,
  VolumeX,
  X,
  ChevronRight,
  ArrowUpRight,
  ShieldCheck,
  ShieldAlert,
  MapPin,
  ArrowLeft,
  Check,
  Radio,
  LogOut,
  Vibrate,
  Leaf,
} from "lucide-react";
import {
  callAction,
  connect,
  disconnect,
  parsePhoneLink,
  useConnection,
} from "./session";
import { PwaInstall } from "./pwa";
import { PhoneMap } from "./PhoneMap";
import {
  PHONE_PERSON,
  phoneLocation,
  phoneMessages,
  newestAlert,
  messageTime,
  type PhoneMessage,
} from "./phoneExperience";
import { alertTone, vibratePhone } from "./phoneFeedback";
import "./connected.css";
import "./phone-design.css";
function storedIds(key: string) {
  try {
    return new Set<string>(JSON.parse(sessionStorage.getItem(key) || "[]"));
  } catch {
    return new Set<string>();
  }
}
function saveIds(key: string, ids: Set<string>) {
  try {
    sessionStorage.setItem(key, JSON.stringify([...ids].slice(-50)));
  } catch {
    /* The current view still works without storage. */
  }
}
const MessageIcon = ({ kind }: { kind: PhoneMessage["kind"] }) =>
  kind === "sos" ? (
    <ShieldAlert size={20} />
  ) : kind === "zone" ? (
    <MapPin size={20} />
  ) : kind === "call" ? (
    <Phone size={20} />
  ) : (
    <Check size={20} />
  );
export function PhoneApp() {
  const connection = useConnection(),
    { snapshot, status } = connection;
  const [joined, setJoined] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [sound, setSound] = useState(false),
    [haptics, setHaptics] = useState(true);
  const [tab, setTab] = useState<"home" | "inbox" | "settings">("home"),
    [toast, setToast] = useState<PhoneMessage | null>(null),
    [detail, setDetail] = useState<PhoneMessage | null>(null),
    [mapOpen, setMapOpen] = useState(false),
    [callOpen, setCallOpen] = useState(false),
    [readIds, setReadIds] = useState<Set<string>>(new Set()),
    [elapsed, setElapsed] = useState(0);
  const audio = useRef<AudioContext | null>(null),
    receipt = useRef(new Set<string>()),
    lastCall = useRef<string | null>(null),
    callDialog = useRef<HTMLDialogElement>(null),
    mapDialog = useRef<HTMLDialogElement>(null),
    messageDialog = useRef<HTMLDialogElement>(null);
  const ended = status === "ended" || !!snapshot?.ended;
  const isOnline = status === "online" && !!snapshot?.presenterOnline && !ended;
  const call = snapshot?.call,
    ringing = call?.status === "ringing" && !ended,
    connectedCall = call?.status === "answered" && !ended;
  const messages = useMemo(() => phoneMessages(snapshot), [snapshot]);
  const alert = newestAlert(messages),
    location = phoneLocation(snapshot),
    unread = messages.filter((m) => !readIds.has(m.id)).length;
  const supportsVibration = typeof navigator.vibrate === "function";
  useEffect(() => {
    const theme = document.querySelector<HTMLMetaElement>(
      'meta[name="theme-color"]',
    );
    const previousTheme = theme?.content;
    const previousTitle = document.title;
    if (theme) theme.content = "#f7f8f3";
    document.title = "WayHome · Your circle";
    return () => {
      if (theme && previousTheme !== undefined) theme.content = previousTheme;
      document.title = previousTitle;
    };
  }, []);
  async function enableSound() {
    try {
      audio.current ??= new AudioContext();
      await audio.current.resume();
      setSound(audio.current.state === "running");
    } catch {
      setError("Sound is unavailable. Alerts will still appear on screen.");
    }
  }
  useEffect(() => {
    if (!joined) return;
    try {
      const c = parsePhoneLink();
      if (!c) {
        setError("Scan the Connect phone QR code to get started.");
        return;
      }
      const stop = connect(c);
      window.history.replaceState(
        null,
        "",
        `${window.location.pathname}#/phone`,
      );
      return stop;
    } catch (e) {
      setError((e as Error).message);
    }
  }, [joined]);
  useEffect(() => {
    if (!snapshot?.id) return;
    receipt.current = storedIds(`wayhome-alert-receipts:${snapshot.id}`);
    setReadIds(storedIds(`wayhome-alert-read:${snapshot.id}`));
  }, [snapshot?.id]);
  useEffect(() => {
    if (!snapshot?.id || !isOnline || !alert) return;
    if (snapshot.incident.active)
      for (const m of messages)
        if (m.kind === "zone") receipt.current.add(m.id);
    if (receipt.current.has(alert.id)) return;
    receipt.current.add(alert.id);
    saveIds(`wayhome-alert-receipts:${snapshot.id}`, receipt.current);
    if (
      alert.kind === "zone" &&
      (Date.now() - alert.at > 60000 || snapshot.incident.active)
    )
      return;
    if (!ringing) {
      setToast(alert);
      if (sound) alertTone(audio.current);
      if (haptics)
        vibratePhone(
          alert.kind === "sos" ? [250, 100, 250, 100, 450] : [160, 90, 160],
        );
    }
  }, [alert?.id, isOnline, ringing, snapshot?.id, sound, haptics]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 6500);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    if ((ringing || connectedCall) && call?.id !== lastCall.current) {
      lastCall.current = call!.id;
      setCallOpen(true);
      setToast(null);
      setDetail(null);
      setMapOpen(false);
      setError("");
    }
    if (!ringing && !connectedCall) setCallOpen(false);
  }, [ringing, connectedCall, call?.id]);
  useEffect(() => {
    const dialog = callDialog.current;
    if (callOpen && (ringing || connectedCall)) {
      if (!dialog?.open) dialog?.showModal();
    } else if (dialog?.open) dialog.close();
  }, [callOpen, ringing, connectedCall]);
  useEffect(() => {
    if (mapOpen) mapDialog.current?.showModal();
    else mapDialog.current?.close();
  }, [mapOpen]);
  useEffect(() => {
    if (detail) messageDialog.current?.showModal();
    else messageDialog.current?.close();
  }, [detail]);
  useEffect(() => {
    if (!ringing || !isOnline) return;
    const play = () => {
      if (document.hidden) return;
      if (sound) alertTone(audio.current, true);
      if (haptics) vibratePhone([240, 110, 240]);
    };
    play();
    const timer = setInterval(play, 2400);
    return () => {
      clearInterval(timer);
      vibratePhone(0);
    };
  }, [ringing, isOnline, sound, haptics, call?.id]);
  useEffect(() => {
    if (!connectedCall || !call?.answeredAt) return;
    const update = () =>
      setElapsed(
        Math.max(0, Math.floor((Date.now() - call.answeredAt!) / 1000)),
      );
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [connectedCall, call?.answeredAt]);
  useEffect(
    () => () => {
      vibratePhone(0);
      void audio.current?.close();
    },
    [],
  );
  useEffect(() => {
    if (tab !== "inbox" || !snapshot?.id) return;
    const next = new Set(messages.map((m) => m.id));
    setReadIds(next);
    saveIds(`wayhome-alert-read:${snapshot.id}`, next);
  }, [tab, snapshot?.revision]);
  async function action(value: "answer" | "decline" | "hangup") {
    if (!call) return;
    setBusy(true);
    setError("");
    try {
      await callAction(value, call.id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function leave() {
    disconnect();
    setJoined(false);
    setTab("home");
    setToast(null);
    setDetail(null);
    setMapOpen(false);
    setCallOpen(false);
    setError("");
    lastCall.current = null;
    window.history.replaceState(null, "", `${window.location.pathname}#/phone`);
  }
  const connectionLabel = ended
    ? "Session ended"
    : status === "connecting"
      ? "Connecting…"
      : isOnline
        ? "Connected"
        : "Reconnecting…";
  const duration = `${Math.floor(elapsed / 60)
    .toString()
    .padStart(2, "0")}:${(elapsed % 60).toString().padStart(2, "0")}`;
  return (
    <div className="phone-app cg-app">
      <header className="cg-header">
        <a
          href="#/phone"
          aria-label="WayHome caregiver home"
          onClick={() => setTab("home")}
        >
          <span className="cg-brand-icon">
            <Leaf size={18} />
          </span>
          wayhome<span className="cg-brand-dot">.</span>
        </a>
        <button
          className="cg-header-avatar"
          aria-label="Open phone settings"
          onClick={() => setTab("settings")}
        >
          JC
        </button>
      </header>
      <main className="cg-main">
        {!joined ? (
          <section className="cg-welcome">
            <div className="cg-welcome-map">
              <PhoneMap snapshot={null} />
            </div>
            <p className="cg-eyebrow">YOUR CIRCLE, CONNECTED</p>
            <h1>
              A little closer.
              <br />
              <em>Wherever you are.</em>
            </h1>
            <p>One calm place to keep up with Alex.</p>
            <button
              className="cg-primary"
              onClick={() => {
                setJoined(true);
                void enableSound();
              }}
            >
              Connect & enable sound <ArrowUpRight size={18} />
            </button>
            <p className="cg-welcome-note">
              Scan the QR code on your laptop to begin.
            </p>
            <PwaInstall />
          </section>
        ) : (
          <>
            <div
              className="cg-connection"
              role="status"
              aria-label={`Phone connection: ${connectionLabel}`}
            >
              <i data-online={isOnline} />
              <span>{connectionLabel}</span>
              {isOnline && (
                <span className="cg-connection-private">
                  <ShieldCheck size={11} />
                  Private connection
                </span>
              )}
            </div>
            {tab !== "home" &&
              snapshot?.incident.active &&
              !ended &&
              !callOpen && (
                <section
                  className="cg-status-card is-urgent cg-global-sos"
                  aria-label="Active SOS"
                >
                  <span className="cg-status-icon">
                    <ShieldAlert size={21} />
                  </span>
                  <div>
                    <strong>Alex needs attention</strong>
                    <p>Help request remains open</p>
                  </div>
                  <button
                    aria-label={
                      ringing || connectedCall
                        ? "Open call"
                        : "View SOS details"
                    }
                    onClick={() =>
                      ringing || connectedCall
                        ? setCallOpen(true)
                        : setDetail(
                            messages.find((m) => m.kind === "sos") || null,
                          )
                    }
                  >
                    <ChevronRight size={20} />
                  </button>
                </section>
              )}
            {tab === "home" ? (
              <>
                <div className="cg-title-row">
                  <div>
                    <p className="cg-eyebrow">A LITTLE PEACE OF MIND</p>
                    <h1>Your circle.</h1>
                  </div>
                  <button
                    className="cg-icon-button"
                    aria-label={
                      sound ? "Mute alert sound" : "Enable alert sound"
                    }
                    onClick={() => {
                      if (sound) setSound(false);
                      else void enableSound();
                    }}
                  >
                    {sound ? <Volume2 size={19} /> : <VolumeX size={19} />}
                  </button>
                </div>
                <section
                  className={`cg-location ${!isOnline ? "is-offline" : ""}`}
                  aria-label="Alex's location"
                >
                  <PhoneMap
                    snapshot={snapshot}
                    onExpand={() => setMapOpen(true)}
                  />
                </section>
                {ended ? (
                  <section className="cg-status-card">
                    <span className="cg-status-icon">
                      <Radio size={19} />
                    </span>
                    <div>
                      <strong>Until next time.</strong>
                      <p>Scan a new QR code to connect again.</p>
                    </div>
                  </section>
                ) : snapshot?.incident.active ? (
                  <section
                    className="cg-status-card is-urgent"
                    aria-label={callOpen ? undefined : "Active SOS"}
                  >
                    <span className="cg-status-icon">
                      <ShieldAlert size={21} />
                    </span>
                    <div>
                      <strong>Alex needs attention</strong>
                      <p>Help request remains open</p>
                    </div>
                    <button
                      aria-label={
                        ringing || connectedCall
                          ? "Open call"
                          : "View SOS details"
                      }
                      onClick={() =>
                        ringing || connectedCall
                          ? setCallOpen(true)
                          : setDetail(
                              messages.find((m) => m.kind === "sos") || null,
                            )
                      }
                    >
                      <ChevronRight size={20} />
                    </button>
                  </section>
                ) : (
                  <section
                    className={`cg-status-card ${location.outside ? "is-zone" : ""}`}
                  >
                    <span className="cg-status-icon">
                      {location.outside ? (
                        <MapPin size={20} />
                      ) : (
                        <ShieldCheck size={20} />
                      )}
                    </span>
                    <div>
                      <strong>
                        {!isOnline
                          ? "Last known location"
                          : location.outside
                            ? "Outside the home area"
                            : "Inside the home area"}
                      </strong>
                      <p>
                        {!isOnline
                          ? "Waiting for the connection"
                          : location.outside
                            ? "A gentle check-in is in progress"
                            : "Sprout is along for the walk"}
                      </p>
                    </div>
                  </section>
                )}
                {ringing || connectedCall ? (
                  <button
                    className="cg-call-strip"
                    onClick={() => setCallOpen(true)}
                  >
                    <span className="cg-call-dot" />
                    <Phone size={17} />
                    <strong>
                      {ringing
                        ? "Incoming call from Alex"
                        : `Call connected · ${duration}`}
                    </strong>
                    <ChevronRight size={18} />
                  </button>
                ) : call?.status === "declined" || call?.status === "ended" ? (
                  <div className="cg-call-history" role="status">
                    {call.status === "declined"
                      ? "Call declined."
                      : "Call ended."}
                  </div>
                ) : null}
                <div className="cg-section-label">
                  <h2>Latest update</h2>
                  <button onClick={() => setTab("inbox")}>
                    View all <ChevronRight size={13} />
                  </button>
                </div>
                {messages[0] ? (
                  <button
                    className={`cg-latest cg-kind-${messages[0].kind}`}
                    onClick={() => setDetail(messages[0])}
                  >
                    <span className="cg-message-icon">
                      <MessageIcon kind={messages[0].kind} />
                    </span>
                    <div>
                      <strong>{messages[0].title}</strong>
                      <span>{messageTime(messages[0].at)}</span>
                    </div>
                    <ChevronRight size={17} />
                  </button>
                ) : (
                  <div className="cg-quiet">
                    <span>
                      <Leaf size={18} />
                    </span>
                    <p>A little room for an ordinary day.</p>
                  </div>
                )}
              </>
            ) : tab === "inbox" ? (
              <section className="cg-inbox">
                <div className="cg-title-row">
                  <div>
                    <p className="cg-eyebrow">THE MOMENTS THAT MATTER</p>
                    <h1>Messages.</h1>
                  </div>
                  <span className="cg-inbox-icon">
                    <MessageCircle size={22} />
                  </span>
                </div>
                <p className="cg-list-date">Today</p>
                {messages.length ? (
                  messages.map((message) => (
                    <button
                      key={message.id}
                      className={`cg-message cg-kind-${message.kind}`}
                      onClick={() => setDetail(message)}
                    >
                      <span className="cg-message-icon">
                        <MessageIcon kind={message.kind} />
                      </span>
                      <div>
                        <div className="cg-message-heading">
                          <strong>
                            {message.kind === "call" ? "You & Alex" : "Sprout"}
                          </strong>
                          <time dateTime={new Date(message.at).toISOString()}>
                            {messageTime(message.at)}
                          </time>
                        </div>
                        <h2>{message.title}</h2>
                        <p>{message.body}</p>
                        {message.kind === "sos" &&
                          snapshot?.incident.active && (
                            <span className="cg-pending">
                              Help request open
                            </span>
                          )}
                      </div>
                    </button>
                  ))
                ) : (
                  <div className="cg-empty">
                    <span>
                      <MessageCircle size={34} strokeWidth={1.3} />
                    </span>
                    <h2>You’re up to date.</h2>
                    <p>New messages will arrive here.</p>
                  </div>
                )}
              </section>
            ) : (
              <section className="cg-settings">
                <div className="cg-title-row">
                  <div>
                    <p className="cg-eyebrow">MAKE IT YOURS</p>
                    <h1>Preferences.</h1>
                  </div>
                </div>
                <div className="cg-setting-person">
                  <span className="cg-avatar">AC</span>
                  <div>
                    <strong>Alex Chen</strong>
                    <span>Your circle</span>
                  </div>
                  <span className="cg-person-leaf">
                    <Leaf size={19} />
                  </span>
                </div>
                <h2>Notifications</h2>
                <button
                  className="cg-setting-row"
                  aria-pressed={sound}
                  onClick={() => {
                    if (sound) setSound(false);
                    else void enableSound();
                  }}
                >
                  <Volume2 size={19} />
                  <span>Alert sound</span>
                  <span className="cg-switch" data-on={sound} />
                </button>
                <button
                  className="cg-setting-row"
                  aria-pressed={haptics && supportsVibration}
                  disabled={!supportsVibration}
                  onClick={() => setHaptics(!haptics)}
                >
                  <Vibrate size={19} />
                  <span>
                    Vibration
                    {!supportsVibration && (
                      <small>Unavailable in this browser</small>
                    )}
                  </span>
                  <span
                    className="cg-switch"
                    data-on={haptics && supportsVibration}
                  />
                </button>
                <h2>Your app</h2>
                <PwaInstall />
                <button className="cg-setting-row cg-leave" onClick={leave}>
                  <LogOut size={18} />
                  <span>Leave connection</span>
                  <ChevronRight size={17} />
                </button>
              </section>
            )}
            {(error || connection.error) && (
              <p className="cg-error" role="alert">
                {error || connection.error}
              </p>
            )}
          </>
        )}
        {!joined && error && (
          <p className="cg-error" role="alert">
            {error}
          </p>
        )}
      </main>
      {joined && (
        <nav className="cg-bottom-nav" aria-label="Caregiver phone navigation">
          {(
            [
              { id: "home", label: "Home", Icon: Home },
              { id: "inbox", label: "Inbox", Icon: MessageCircle },
              { id: "settings", label: "Settings", Icon: Settings2 },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              aria-label={label}
              aria-description={
                id === "inbox" && unread
                  ? `${unread} unread messages`
                  : undefined
              }
              aria-current={tab === id ? "page" : undefined}
              onClick={() => setTab(id)}
            >
              <span>
                <Icon size={21} />
                {id === "inbox" && unread > 0 && (
                  <i className="cg-unread" aria-hidden="true" />
                )}
              </span>
              {label}
            </button>
          ))}
        </nav>
      )}
      {toast && !callOpen && (
        <aside
          className={`cg-notification cg-kind-${toast.kind}`}
          role="status"
          aria-label={
            toast.kind === "sos" ? "SOS notification" : "Home area notification"
          }
        >
          <span className="cg-message-icon">
            <MessageIcon kind={toast.kind} />
          </span>
          <button
            className="cg-toast-content"
            onClick={() => {
              setDetail(toast);
              setToast(null);
            }}
          >
            <span>
              WAYHOME <small>now</small>
            </span>
            <strong>{toast.title}</strong>
            <p>
              {toast.kind === "sos"
                ? "Open to review the request"
                : "Sprout is checking in."}
            </p>
          </button>
          <button
            className="cg-toast-close"
            aria-label="Dismiss notification"
            onClick={() => setToast(null)}
          >
            <X size={16} />
          </button>
        </aside>
      )}
      <dialog
        className="cg-call-dialog"
        ref={callDialog}
        aria-labelledby="cg-call-title"
        onCancel={(e) => {
          e.preventDefault();
          setCallOpen(false);
        }}
      >
        <section aria-label={ringing ? "Incoming call" : "Call connected"}>
          <div className="cg-call-top">
            <span>
              <i />
              {ringing ? "INCOMING CALL" : "CONNECTED"}
            </span>
            <button
              aria-label="Minimize call"
              onClick={() => setCallOpen(false)}
            >
              <X size={18} />
            </button>
          </div>
          <div className="cg-call-avatar">
            AC
            <span>
              <Leaf size={19} />
            </span>
          </div>
          <p className="cg-call-name">Alex Chen</p>
          <h2 id="cg-call-title">
            {ringing
              ? "A familiar voice.\nRight when it matters."
              : "You’re here."}
          </h2>
          <p className="cg-call-subtitle">
            {!isOnline
              ? "Reconnecting…"
              : ringing
                ? "Alex is asking for your support."
                : `${duration} · Stay with Alex`}
          </p>
          {snapshot?.incident.active && (
            <div className="cg-call-sos" aria-label="Active SOS" role="region">
              <ShieldAlert size={16} />
              <span>Help request remains open</span>
            </div>
          )}
          {ringing ? (
            <div className="cg-call-actions">
              <button
                className="cg-decline"
                disabled={busy || !isOnline}
                onClick={() => void action("decline")}
              >
                <span>
                  <PhoneOff size={25} />
                </span>
                Decline
              </button>
              <button
                className="cg-answer"
                disabled={busy || !isOnline}
                onClick={() => void action("answer")}
              >
                <span>
                  <Phone size={25} />
                </span>
                {busy ? "Connecting…" : "Answer"}
              </button>
            </div>
          ) : (
            <button
              className="cg-end-call"
              disabled={busy || !isOnline}
              onClick={() => void action("hangup")}
            >
              <PhoneOff size={23} />
              End call
            </button>
          )}
          {error && (
            <p className="cg-error" role="alert">
              {error}
            </p>
          )}
        </section>
      </dialog>
      <dialog
        className="cg-map-dialog"
        ref={mapDialog}
        aria-labelledby="cg-map-title"
        onCancel={() => setMapOpen(false)}
      >
        <div className="cg-sheet-heading">
          <button
            aria-label="Close location map"
            onClick={() => setMapOpen(false)}
          >
            <ArrowLeft size={20} />
          </button>
          <h2 id="cg-map-title">Alex’s location</h2>
          <span />
        </div>
        <PhoneMap snapshot={snapshot} expanded />
        <div className="cg-map-details">
          <span className="cg-avatar">AC</span>
          <div>
            <strong>Alex Chen</strong>
            <p>
              {location.place} · {location.distance}
            </p>
          </div>
        </div>
      </dialog>
      <dialog
        className="cg-message-dialog"
        ref={messageDialog}
        aria-labelledby="cg-message-title"
        onCancel={() => setDetail(null)}
      >
        {detail && (
          <>
            <div className="cg-sheet-heading">
              <button
                aria-label="Close message"
                onClick={() => setDetail(null)}
              >
                <ArrowLeft size={20} />
              </button>
              <span className="cg-eyebrow">FROM SPROUT</span>
              <span />
            </div>
            <span className={`cg-detail-icon cg-kind-${detail.kind}`}>
              <MessageIcon kind={detail.kind} />
            </span>
            <time>{messageTime(detail.at)}</time>
            <h2 id="cg-message-title">{detail.title}</h2>
            <p>{detail.body}</p>
            {detail.kind === "sos" && snapshot?.incident.active && (
              <div className="cg-review-note">
                <ShieldAlert size={18} />
                <span>
                  The help request stays open until a caregiver independently
                  confirms that help was received.
                </span>
              </div>
            )}
            {detail.kind === "zone" && (
              <button
                className="cg-primary"
                onClick={() => {
                  setDetail(null);
                  setMapOpen(true);
                }}
              >
                View location <MapPin size={17} />
              </button>
            )}
          </>
        )}
      </dialog>
    </div>
  );
}
