import { useStore } from "../store";
import { useTalkLog } from "../components/talkLog";
import { useWatchUi } from "../components/watchUi";

/**
 * Wearer actions that previously lived only in a pop-up, a local component
 * state or the Talk log now reach the caregiver's Updates feed. This module
 * listens to the existing stores and writes through notifyCaregiver(); the
 * store itself is untouched.
 *
 * One action = one line. Store-generated alerts are treated as already
 * reported, and a whole four-round game becomes one grouped line.
 */

const DECK_LABELS: Record<string, string> = {
  landmarks: "Places",
  faces: "Faces",
  places: "Happy places",
  "happy-places": "Happy places",
};

type GameSession = {
  id: string;
  deck: string;
  answers: number;
  right: number;
  total: number;
};

const emitted = new Map<string, number>();
const ownTitles = new Map<string, number>();
let session: GameSession | null = null;
let lastStoreAlertAt = 0;
let installed = false;
let teardown: Array<() => void> = [];

function normaliseDeck(deck: string) {
  return deck === "happy-places" ? "places" : deck;
}

function emit(title: string, urgent = false, key = title) {
  const now = Date.now();
  if (now - (emitted.get(key) ?? 0) < 1500) return;
  const s = useStore.getState();
  if (s.alerts.some((a) => a.title === title && now - a.time < 1500)) return;
  emitted.set(key, now);
  // Mark the next alert with this title as ours so the store listener does
  // not mistake it for a second, unrelated watch action.
  ownTitles.set(title, now);
  s.notifyCaregiver(title, urgent);
}

/** Buttons whose effect is already written to Updates by the store. */
function buttonTitle(label: string, screen: string): string | null {
  const text = label.trim();
  if (!text || /SOS|emergency|urgent help/i.test(text)) return null;
  if (screen === "home") {
    if (/^Call family$/i.test(text)) return "Opened Call";
    if (/^Let's talk$/i.test(text)) return "Started a Talk chat";
    if (/^Game$/i.test(text)) return "Opened Game";
    return null;
  }
  if (
    (screen === "help-options" || /^check_in$/i.test(screen)) &&
    /^Help me$/i.test(text)
  )
    return "Asked for help after the check-in";
  if (screen.startsWith("zone-step-") && /okay here/i.test(text))
    return "Declined the safe-zone prompt";
  if (screen === "call-missed") {
    const retry = text.match(/^Try (.+)$/i);
    if (retry) return `Tried calling ${retry[1]}`;
    return null;
  }
  if (screen === "talk-chat") {
    if (/^(Guide me home|Let's chat|Just chat|Not now)$/i.test(text))
      return `Answered Talk: ${text}`;
    if (/^(Yes|No)$/i.test(text)) return `Answered Talk memory: ${text}`;
  }
  return null;
}

/**
 * Called from the watch's existing button reporter. The short delay lets a
 * store action finish first, so we never add a second line for one tap.
 */
export function logWatchButton(
  label: string,
  screen: string,
  urgent = false,
) {
  const startedAt = Date.now();
  const before = useStore.getState().alerts[0]?.id;
  // Talk's "guide me home" waits for Momo to speak before it starts the walk.
  const delay = screen === "talk-chat" ? 1500 : 0;
  window.setTimeout(() => {
    const head = useStore.getState().alerts[0];
    if (
      (head && head.id !== before && head.time >= startedAt - 50) ||
      lastStoreAlertAt >= startedAt - 50
    )
      return;
    const title = buttonTitle(label, screen);
    if (title) emit(title, urgent, `button:${screen}:${label}`);
  }, delay);
}

/** One utterance from the wearer = one Updates line, never a duplicate. */
function logTalkLine(line: { at: number; from: string; you: string }) {
  if (line.from !== "wearer") return;
  const said = line.you.trim().slice(0, 60);
  if (!said) return;
  emit(`Talk: \u201c${said}\u201d`, false, `talk:${line.at}`);
}

/** A game answer is counted locally; the session emits one grouped line. */
export function logGameRound(deck: string, correct: boolean, total: number) {
  const id = normaliseDeck(deck);
  if (!session || session.deck !== id)
    session = {
      id: crypto.randomUUID(),
      deck: id,
      answers: 0,
      right: 0,
      total,
    };
  session.total = total;
  session.answers += 1;
  if (correct) session.right += 1;
}

function finishGame() {
  const finished = session;
  session = null;
  if (!finished || finished.answers === 0) return;
  const deck = DECK_LABELS[finished.deck] ?? "Game";
  emit(
    `Played ${deck}: ${finished.right} of ${finished.total} right`,
    false,
    `game:${finished.id}`,
  );
}

function subscribe() {
  teardown.push(
    useStore.subscribe((next, prev) => {
      const alert = next.alerts[0];
      if (!alert || alert.id === prev.alerts[0]?.id) return;
      const mine = ownTitles.get(alert.title) ?? 0;
      if (Date.now() - mine < 2000) {
        ownTitles.delete(alert.title);
        return;
      }
      lastStoreAlertAt = alert.time;
    }),
    useTalkLog.subscribe((next, prev) => {
      if (next.lines.length === prev.lines.length) return;
      for (const line of next.lines) {
        if (prev.lines.some((old) => old.at === line.at && old.you === line.you))
          continue;
        logTalkLine(line);
      }
    }),
    useWatchUi.subscribe((next, prev) => {
      if (next.game === prev.game) return;
      if (next.game) {
        if (session) finishGame();
        session = {
          id: crypto.randomUUID(),
          deck: normaliseDeck(next.game),
          answers: 0,
          right: 0,
          total: 0,
        };
      } else finishGame();
    }),
  );
}

/** Install once, before the app renders. Returns a teardown for tests. */
export function installActivityLogger() {
  if (installed || typeof window === "undefined") return () => {};
  installed = true;
  subscribe();
  return () => {
    teardown.forEach((off) => off());
    teardown = [];
    installed = false;
  };
}
