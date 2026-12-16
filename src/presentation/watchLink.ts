import { create } from "zustand";
import { useStore } from "../store";
import { useVoiceSession, currentLandmark, showingLandmarkPhoto } from "./voiceModel";
import { useMouthMotion } from "./lipSync";
import { useWatchVoice } from "./recordedSpeech";
import {
  usePresentation,
  nextPresentation,
  presentationInterrupted,
} from "./presentationFlow";
import { useTheatre } from "./theatre";
import { setPresentationGuard } from "./presentationGuard";
import { watchPack, WatchMedia } from "./watchMedia";
import {
  PRESENTATION_UUID,
  WATCH_SERVICE,
  WATCH_SOS,
  SHAPES,
  WatchFlag,
  WATCH_VOICE_CAPABLE,
  WATCH_CALL_CAPABLE,
  encodeFrame,
  decodeWatchEvent,
  newerSequence,
  type WatchFrame,
  type WatchEvent,
} from "./watchProtocol";
export const useWatchLink = create<{
  status: "idle" | "pairing" | "syncing" | "ready" | "lost" | "error";
  message: string;
  pixels: Uint8ClampedArray | null;
  slide: number | null;
}>(() => ({
  status: "idle",
  message:
    "Pair the presentation bracelet to show the same scene on both screens.",
  pixels: null,
  slide: null,
}));
/** Hand Momo's voice back to the laptop (only notifies on a real change). */
const laptopSpeaks = () => {
  if (useWatchVoice.getState().watchSpeaks)
    useWatchVoice.setState({ watchSpeaks: false });
};
const randomSession = () => {
  const b = new Uint32Array(1);
  crypto.getRandomValues(b);
  return b[0] || 1;
};
export class PresentationWatchLink {
  private device: BluetoothDevice | null = null;
  private characteristic: BluetoothRemoteGATTCharacteristic | null = null;
  private sos: BluetoothRemoteGATTCharacteristic | null = null;
  private media = new WatchMedia();
  private session = 0;
  private revision = 0;
  private run = -1;
  private key = "";
  private desired: WatchFrame | null = null;
  private acknowledged = 0;
  private sequence: number | null = null;
  private pending: WatchFrame | null = null;
  private busy = false;
  private sentAt = 0;
  private lastPacket = "";
  private acknowledgedAt = 0;
  private voiceCapable = false;
  private callCapable = false;
  private stopListeners: (() => void)[] = [];
  private timer: ReturnType<typeof setInterval> | undefined;
  private animationFrame = 0;
  private blink = false;
  private inputEnabled = true;
  private generation = 0;
  private active = false;
  start() {
    const update = () => this.update();
    this.stopListeners = [
      useStore.subscribe(update),
      useVoiceSession.subscribe(update),
      useMouthMotion.subscribe(update),
      useWatchVoice.subscribe(update),
      usePresentation.subscribe(update),
      useTheatre.subscribe(update),
      setPresentationGuard(() => this.canAdvance()),
    ];
    this.timer = setInterval(update, 70);
    return () => {
      clearInterval(this.timer);
      this.stopListeners.forEach((f) => f());
      this.stopListeners = [];
      void this.disconnect();
    };
  }
  setInputEnabled(value: boolean) {
    this.inputEnabled = value;
    this.update();
  }
  canAdvance() {
    if (!this.active) return true;
    return (
      useWatchLink.getState().status === "ready" &&
      this.desired?.revision === this.acknowledged &&
      this.inputEnabled
    );
  }
  private sampleBlink = () => {
    if (!this.characteristic || !this.active) return;
    this.animationFrame = requestAnimationFrame(this.sampleBlink);
    const eye = document.querySelector(".voice-watch .soft-sprout-eye");
    const transform = eye ? getComputedStyle(eye).transform : "none";
    const blink =
      transform !== "none" && new DOMMatrixReadOnly(transform).m22 < 0.5;
    if (blink === this.blink) return;
    this.blink = blink;
    this.update();
  };
  private frame(): Omit<WatchFrame, "session" | "revision"> {
    const s = useStore.getState(),
      v = useVoiceSession.getState(),
      flow = usePresentation.getState(),
      t = useTheatre.getState();
    const urgent = !!s.incident && s.incident.stage !== "resolved";
    const owned =
      urgent &&
      s.incident?.id === t.incident?.id &&
      s.incident?.revision === t.incident?.revision;
    let flags = urgent ? WatchFlag.Urgent : 0;
    const interrupted = presentationInterrupted();
    if (urgent || ["check-in", "waiting"].includes(v.phase))
      flags |= WatchFlag.Worried;
    if (owned) flags |= WatchFlag.Owned;
    if (
      s.settings.reducedMotion ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      flags |= WatchFlag.Reduced;
    if (
      !this.inputEnabled ||
      document.hidden ||
      v.paused ||
      document.querySelector("dialog[open]")
    )
      flags |= WatchFlag.Paused;
    if (interrupted || v.phase === "waiting") flags |= WatchFlag.Blocked;
    if (
      !urgent &&
      (s.incident?.stage === "resolved" || (!s.incident && flow.index === 0))
    )
      flags |= WatchFlag.Clear;
    let visual = 0;
    if (showingLandmarkPhoto(v) && !interrupted) {
      const landmark = currentLandmark();
      const photo = watchPack.photos.find(
        (p) =>
          p.id === landmark?.id &&
          !landmark.photoId &&
          new URL(landmark.photo, document.baseURI).href ===
            new URL(`${import.meta.env.BASE_URL}${p.source}`, document.baseURI)
              .href,
      );
      if (photo) visual = photo.visual;
      else {
        flags |= WatchFlag.Blocked | WatchFlag.Worried;
        useWatchLink.setState({
          message:
            "This photo is not installed on the bracelet. Use the matching route or disconnect the bracelet.",
        });
      }
    }
    // The staged call card (firmware that supports it); during the police
    // call the watch shows the location photo that was sent (the blue gate).
    const theatreCall = useTheatre.getState().call;
    const call =
      this.callCapable && !interrupted
        ? { none: 0, ringing: 1, connected: 2, police: 3 }[theatreCall]
        : 0;
    if (call === 3 && !visual)
      visual = watchPack.photos.find((p) => p.id === "story-home")?.visual ?? 0;
    const motion = useMouthMotion.getState();
    const mouth =
      motion.active && !(flags & WatchFlag.Reduced)
        ? Math.max(0, SHAPES.indexOf(motion.shape))
        : 0;
    if (!visual && this.blink && !(flags & WatchFlag.Reduced))
      flags |= WatchFlag.Blink;
    const voice = useWatchVoice.getState();
    return {
      slide: flow.index,
      visual,
      mouth,
      flags,
      packId: watchPack.packId,
      // Only one speaker at a time: while the laptop speaks, the watch is quiet.
      clip: voice.watchSpeaks ? voice.clip : 0,
      voiceToken: voice.token,
      call,
    };
  }
  update() {
    if (!this.characteristic || !this.active) return;
    const run = usePresentation.getState().run;
    if (run !== this.run) {
      this.run = run;
      this.session = randomSession();
      this.revision = 0;
      this.sequence = null;
      this.key = "";
      this.acknowledged = 0;
    }
    const f = this.frame();
    const key = JSON.stringify([
      f.slide,
      f.visual,
      f.call,
      f.flags & ~WatchFlag.Blink,
      useVoiceSession.getState().photoEpoch,
      useVoiceSession.getState().phase,
      useStore.getState().incident?.id,
      useStore.getState().incident?.revision,
    ]);
    if (key !== this.key) {
      this.key = key;
      this.revision++;
      useWatchLink.setState({
        status: "syncing",
        message: "Updating the bracelet…",
      });
    }
    this.desired = { ...f, session: this.session, revision: this.revision };
    const packet = JSON.stringify(this.desired);
    if (packet !== this.lastPacket || Date.now() - this.sentAt > 900) {
      this.pending = this.desired;
      void this.pump();
    }
    if (
      this.acknowledgedAt &&
      // Loading a photo from the SD card while a line plays can take a few
      // seconds, so allow 6 s before calling the watch lost.
      Date.now() - this.acknowledgedAt > 6000 &&
      useWatchLink.getState().status !== "lost"
    ) {
      useWatchLink.setState({
        status: "lost",
        message: "The bracelet stopped responding. Reconnect before advancing.",
      });
      // The watch stopped answering: the laptop speaks the next lines.
      laptopSpeaks();
    }
  }
  private async pump() {
    if (this.busy || !this.characteristic) return;
    this.busy = true;
    const generation = this.generation;
    try {
      while (
        this.pending &&
        this.characteristic &&
        generation === this.generation
      ) {
        const frame = this.pending;
        this.pending = null;
        this.lastPacket = JSON.stringify(frame);
        this.sentAt = Date.now();
        await this.characteristic.writeValue(
          encodeFrame(frame, frame.revision === 1 ? 2 : 1),
        );
      }
    } catch {
      if (generation === this.generation) laptopSpeaks();
      if (generation === this.generation)
        useWatchLink.setState({
          status: "lost",
          message:
            "The bracelet connection was interrupted. Reconnect to continue.",
        });
    } finally {
      this.busy = false;
    }
  }
  private onEvent = (event: Event) => {
    const value = (event.target as BluetoothRemoteGATTCharacteristic).value;
    const packet = value && decodeWatchEvent(value);
    if (packet) this.receive(packet);
  };
  receive(event: WatchEvent) {
    const frame = this.desired;
    if (
      !this.active ||
      !frame ||
      event.session !== frame.session ||
      event.packId !== watchPack.packId ||
      event.revision !== frame.revision ||
      event.slide !== frame.slide
    )
      return;
    if (event.status !== 0) {
      useWatchLink.setState({
        status: "error",
        message:
          event.status === 1
            ? "The SD card is missing matching bracelet media. Install the bracelet files and restart the device."
            : "The bracelet could not display this cue. Check the SD card and reconnect.",
      });
      return;
    }
    if (event.type === 129) {
      if (event.visual !== frame.visual) return;
      this.acknowledged = frame.revision;
      this.acknowledgedAt = Date.now();
      // A short hiccup (for example while the watch loads a photo from SD)
      // hands the voice to the laptop; once the watch answers again it takes
      // the voice back, so the two never speak over each other for long.
      // clip 0: the line the laptop already started is not repeated.
      if (this.voiceCapable && !useWatchVoice.getState().watchSpeaks)
        useWatchVoice.setState({ watchSpeaks: true, clip: 0 });
      const applied = {
        ...frame,
        mouth: event.pose & 15,
        flags:
          (frame.flags & ~WatchFlag.Blink) |
          (event.pose & 16 ? WatchFlag.Blink : 0),
      };
      if (applied.mouth > 8) return;
      useWatchLink.setState({
        status: "ready",
        message:
          frame.flags & WatchFlag.Blocked
            ? "Directions are paused on both screens. Review the current request."
            : "Bracelet synchronized · tap the bracelet to advance",
        pixels: this.media.render(applied),
        slide: frame.slide,
      });
    } else if (event.type === 130) {
      if (
        this.sequence !== null &&
        !newerSequence(event.sequence, this.sequence)
      )
        return;
      this.sequence = event.sequence;
      if (
        !this.canAdvance() ||
        frame.flags & (WatchFlag.Paused | WatchFlag.Blocked)
      )
        return;
      // Consume this exact display once. Even a refused action gets a fresh
      // revision so the watch can release its pending button without replay.
      nextPresentation();
      this.key = "";
      this.update();
    }
  }
  private onSos = (event: Event) => {
    const v = (event.target as BluetoothRemoteGATTCharacteristic).value;
    if (v?.byteLength === 1 && v.getUint8(0) === 1)
      useStore
        .getState()
        .event("SOS", "Physical presentation bracelet requested SOS");
  };
  async connect() {
    if (useWatchLink.getState().status === "pairing") return;
    if (this.active) {
      if (
        useWatchLink.getState().status !== "lost" &&
        useWatchLink.getState().status !== "error"
      )
        return;
      await this.disconnect();
    }
    const generation = ++this.generation;
    useWatchLink.setState({
      status: "pairing",
      message: "Choose Sprout Watch in the Bluetooth picker.",
    });
    try {
      if (!navigator.bluetooth)
        throw new Error(
          "Open this presentation in desktop Chrome or Edge to connect the bracelet.",
        );
      const device = await navigator.bluetooth.requestDevice({
        filters: [
          { services: [WATCH_SERVICE] },
          { name: "Sprout Watch" } as BluetoothLEScanFilter,
        ],
        optionalServices: [WATCH_SERVICE],
      });
      this.device = device;
      device.addEventListener("gattserverdisconnected", () => {
        if (generation === this.generation) {
          this.characteristic = null;
          laptopSpeaks();
          useWatchLink.setState({
            status: "lost",
            message: "Bracelet disconnected. Reconnect before advancing.",
          });
        }
      });
      const server = await device.gatt!.connect(),
        service = await server.getPrimaryService(WATCH_SERVICE);
      let characteristic: BluetoothRemoteGATTCharacteristic;
      try {
        characteristic = await service.getCharacteristic(PRESENTATION_UUID);
      } catch {
        throw new Error(
          "This bracelet needs the presentation firmware update before it can synchronize.",
        );
      }
      const capability = decodeWatchEvent(await characteristic.readValue());
      if (
        !capability ||
        capability.type !== 128 ||
        capability.packId !== watchPack.packId
      )
        throw new Error(
          "Bracelet firmware and website media versions differ. Install the matching bracelet kit.",
        );
      if (capability.session)
        throw new Error(
          "Another presentation is controlling this bracelet. Disconnect it first.",
        );
      if (capability.status !== 0)
        throw new Error(
          "The bracelet needs the matching SD card files. Install the bracelet files and restart it.",
        );
      await this.media.load();
      characteristic.addEventListener(
        "characteristicvaluechanged",
        this.onEvent,
      );
      await characteristic.startNotifications();
      this.sos = await service.getCharacteristic(WATCH_SOS);
      this.sos.addEventListener("characteristicvaluechanged", this.onSos);
      await this.sos.startNotifications();
      if (generation !== this.generation) {
        device.gatt?.disconnect();
        return;
      }
      this.characteristic = characteristic;
      if (capability.pose & (64 | 128))
        useStore
          .getState()
          .event(
            "SOS",
            "Presentation bracelet reports an active SOS on connection",
          );
      // Firmware with a speaker voice says the lines; the laptop goes quiet.
      this.voiceCapable = (capability.pose & WATCH_VOICE_CAPABLE) !== 0;
      this.callCapable = (capability.pose & WATCH_CALL_CAPABLE) !== 0;
      useWatchVoice.setState({ watchSpeaks: this.voiceCapable });
      this.active = true;
      this.run = -1;
      this.key = "";
      this.acknowledgedAt = Date.now();
      this.sampleBlink();
      this.update();
    } catch (error) {
      if (generation !== this.generation) return;
      this.device?.gatt?.disconnect();
      this.device = null;
      this.characteristic = null;
      this.active = false;
      useWatchLink.setState({
        status: "error",
        message:
          error instanceof Error
            ? error.message
            : "Could not connect the bracelet.",
      });
    }
  }
  async disconnect() {
    ++this.generation;
    cancelAnimationFrame(this.animationFrame);
    this.blink = false;
    laptopSpeaks();
    const chr = this.characteristic,
      frame = this.desired;
    this.active = false;
    this.pending = null;
    if (chr && frame)
      try {
        await chr.writeValue(encodeFrame(frame, 0));
      } catch {
        /* BLE lease expires on the watch if the browser disappears. */
      }
    this.characteristic = null;
    this.sos?.removeEventListener("characteristicvaluechanged", this.onSos);
    this.sos = null;
    chr?.removeEventListener("characteristicvaluechanged", this.onEvent);
    this.device?.gatt?.disconnect();
    this.device = null;
    useWatchLink.setState({
      status: "idle",
      message: "Bracelet disconnected · website controls remain available.",
      pixels: null,
      slide: null,
    });
  }
  get connected() {
    return this.active;
  }
}
export const presentationWatch = new PresentationWatchLink();
