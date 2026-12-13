import { expect, type Page } from "@playwright/test";
export async function installVoiceHarness(page: Page) {
  await page.addInitScript(() => {
    class Rec {
      lang = "en-US";
      continuous = false;
      interimResults = false;
      onresult: ((event: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      onerror: ((event: { error: string }) => void) | null = null;
      start() {
        (window as any).__voiceRec = this;
        (window as any).__micStarts = ((window as any).__micStarts || 0) + 1;
      }
      abort() {
        (window as any).__micAborts = ((window as any).__micAborts || 0) + 1;
      }
    }
    class Utterance {
      text: string;
      lang = "";
      rate = 1;
      pitch = 1;
      onend: (() => void) | null = null;
      onerror: ((event: unknown) => void) | null = null;
      constructor(text: string) {
        this.text = text;
      }
    }
    class RecordedAudio {
      src: string;
      currentTime = 0;
      duration = 6;
      paused = true;
      preload = "";
      muted = false;
      onplaying: (() => void) | null = null;
      onended: (() => void) | null = null;
      onerror: (() => void) | null = null;
      onpause: (() => void) | null = null;
      timer: number | undefined;
      constructor(src = "") {
        this.src = src;
      }
      play() {
        this.paused = false;
        this.currentTime = 0.35;
        (window as any).__voiceAudio = this;
        (window as any).__voiceLine = { onend: () => this.onended?.() };
        this.onplaying?.();
        if (!(window as any).__holdSpeech)
          this.timer = window.setTimeout(() => {
            this.currentTime = this.duration;
            this.onended?.();
          }, 20);
        return Promise.resolve();
      }
      pause() {
        this.paused = true;
        clearTimeout(this.timer);
        this.onpause?.();
      }
      load() {}
      removeAttribute() {}
    }
    Object.defineProperty(window, "Audio", {
      configurable: true,
      value: RecordedAudio,
    });
    (window as any).__voiceLines = [];
    Object.defineProperty(window, "SpeechRecognition", {
      configurable: true,
      value: Rec,
    });
    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      configurable: true,
      value: Utterance,
    });
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: {
        getVoices: () => [],
        cancel() {},
        speak(line: Utterance) {
          (window as any).__voiceLine = line;
          (window as any).__voiceLines.push(line.text);
          if (!(window as any).__holdSpeech)
            window.setTimeout(() => line.onend?.(), 20);
        },
      },
    });
  });
}
export async function sayToSprout(page: Page, text: string, confidence = 0.99) {
  await expect
    .poll(() =>
      page.evaluate(
        async ({ text, confidence }) => {
          const { useVoiceSession } =
            await import("/src/presentation/voiceModel.ts");
          const rec = (window as any).__voiceRec;
          if (
            !useVoiceSession.getState().listening ||
            typeof rec?.onresult !== "function"
          )
            return false;
          const turn = useVoiceSession.getState().lineId;
          rec.onresult({ results: [[{ transcript: text, confidence }]] });
          return useVoiceSession.getState().lineId !== turn;
        },
        { text, confidence },
      ),
    )
    .toBe(true);
}
