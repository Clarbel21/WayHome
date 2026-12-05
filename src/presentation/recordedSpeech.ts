import catalog from "./voice-catalog.json";
import { mouthShapeAt, useMouthMotion } from "./lipSync";
export const RECORDED_VOICE = catalog.voice;
const normalize = (text: string) => text.replace(/\s+/g, " ").trim();
export const recordedClips = catalog.clips;
export const clipForLine = (text: string) =>
  recordedClips.find((clip) => normalize(clip.text) === normalize(text));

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
      audio.onplaying = audio.onended = audio.onerror = audio.onpause = null;
      audio.pause();
      audio.removeAttribute?.("src");
      audio.load?.();
      reset();
    },
  };
}
