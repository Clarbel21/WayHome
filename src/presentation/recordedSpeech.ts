import catalog from "./voice-catalog.json";
import { create } from "zustand";
import { mouthShapeAt, useMouthMotion } from "./lipSync";
export const RECORDED_VOICE = catalog.voice;
const normalize = (text: string) => text.replace(/\s+/g, " ").trim();
export const recordedClips = catalog.clips;
export const clipForLine = (text: string) =>
  recordedClips.find((clip) => normalize(clip.text) === normalize(text));

/**
 * The physical presentation watch can speak the same recordings from its SD
 * card (/wayhome/voice/pres-NN.wav, NN = catalog index). `clip` is index + 1
 * (0 = silence) and `token` changes for every new playback, so a repeated line
 * plays again. While `watchSpeaks` is set the laptop audio is muted but keeps
 * running, so its clock still drives the lip sync on both screens.
 */
export const useWatchVoice = create<{
  clip: number;
  token: number;
  watchSpeaks: boolean;
}>(() => ({ clip: 0, token: 0, watchSpeaks: false }));
export const watchClipName = (index: number) =>
  `pres-${String(index).padStart(2, "0")}`;
const cueWatch = (clip: number) =>
  useWatchVoice.setState((s) => ({ clip, token: (s.token + 1) & 255 }));

/** The playback clock drives lip sync; no free-running talking loop. */
export function playRecordedLine(
  text: string,
  events: { start: () => void; end: () => void; error: () => void },
) {
  const clip = clipForLine(text);
  if (!clip) return null;
  const audio = new Audio(
    `${import.meta.env.BASE_URL}story/voice/${clip.file}`,
  );
  audio.preload = "auto";
  if (useWatchVoice.getState().watchSpeaks) audio.muted = true;
  cueWatch(recordedClips.indexOf(clip) + 1);
  let disposed = false,
    finished = false,
    frame = 0;
  const reset = () => {
    cancelAnimationFrame(frame);
    useMouthMotion.setState({ shape: "X", active: false });
  };
  const tick = () => {
    if (disposed || finished || audio.paused) return;
    const shape = mouthShapeAt(clip.mouthCues, audio.currentTime);
    if (
      useMouthMotion.getState().shape !== shape ||
      !useMouthMotion.getState().active
    )
      useMouthMotion.setState({ shape, active: true });
    frame = requestAnimationFrame(tick);
  };
  audio.onplaying = () => {
    if (disposed || finished) return;
    events.start();
    cancelAnimationFrame(frame);
    tick();
  };
  audio.onended = () => {
    if (disposed || finished) return;
    finished = true;
    reset();
    events.end();
  };
  audio.onerror = () => {
    if (disposed || finished) return;
    finished = true;
    reset();
    events.error();
  };
  audio.onpause = () => {
    if (!disposed) reset();
  };
  void audio.play().catch(() => audio.onerror?.(new Event("error")));
  return {
    duration: clip.duration,
    cancel() {
      disposed = true;
      cancelAnimationFrame(frame);
      if (!finished) cueWatch(0);
      audio.onplaying = audio.onended = audio.onerror = audio.onpause = null;
      audio.pause();
      audio.removeAttribute?.("src");
      audio.load?.();
      reset();
    },
  };
}
