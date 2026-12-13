import { create } from "zustand";
import { WAYHOME_SERVICE_UUID, watchStatePayload } from "../services/ble";
import type { Beat } from "./scriptBeats";

const COMPANION_UUID = "5a9c1f2e-4a07-4c31-9a48-d1b7f30e6c21";
const WATCH_STATE_UUID = "5a9c1f2e-4a08-4c31-9a48-d1b7f30e6c21";
const MESSAGE_UUID = "5a9c1f2e-4a09-4c31-9a48-d1b7f30e6c21";

/** Companion command: play /wayhome/voice/<ascii name>.wav (firmware ble_service.cpp). */
export const CMD_SAY = 0x20;
/** Companion command: byte1 1 = script mode (no automatic clips, rings or recordings). */
export const CMD_SCRIPT_MODE = 0x21;

export function sayPayload(clip: string) {
  const name = new TextEncoder().encode(`script-${clip}`).slice(0, 19);
  const out = new Uint8Array(1 + name.length);
  out[0] = CMD_SAY;
  out.set(name, 1);
  return out;
}

/** The BLE writes for one beat, in order: message, screen, then Momo's line. */
export function beatWrites(beat: Beat) {
  const writes: { uuid: string; value: Uint8Array<ArrayBuffer> }[] = [];
  const d = beat.device;
  if (d.message !== undefined)
    writes.push({
      uuid: MESSAGE_UUID,
      value: new Uint8Array(new TextEncoder().encode(d.message).slice(0, 60)),
    });
  writes.push({
    uuid: WATCH_STATE_UUID,
    value: new Uint8Array(watchStatePayload(d.code, 0, d.landmark ?? 0, "|Momo", d.turn ?? 0, d.contact ?? 0)),
  });
  if (beat.voice) writes.push({ uuid: COMPANION_UUID, value: sayPayload(beat.voice) });
  return writes;
}

export const useScriptWatch = create<{
  status: "idle" | "pairing" | "ready" | "error";
  message: string;
}>(() => ({ status: "idle", message: "" }));

class ScriptWatch {
  private device: BluetoothDevice | null = null;
  private chars = new Map<string, BluetoothRemoteGATTCharacteristic>();
  private queue: Promise<unknown> = Promise.resolve();

  get ready() {
    return useScriptWatch.getState().status === "ready";
  }

  async connect() {
    if (!navigator.bluetooth) {
      useScriptWatch.setState({
        status: "error",
        message: "Use Chrome or Edge to connect the watch.",
      });
      return;
    }
    useScriptWatch.setState({ status: "pairing", message: "Choose Sprout Watch." });
    try {
      const device = await navigator.bluetooth.requestDevice({
        filters: [
          { services: [WAYHOME_SERVICE_UUID] },
          { name: "Sprout Watch" } as BluetoothLEScanFilter,
        ],
        optionalServices: [WAYHOME_SERVICE_UUID],
      });
      device.addEventListener("gattserverdisconnected", () => {
        this.chars.clear();
        useScriptWatch.setState({
          status: "error",
          message: "Watch disconnected. The laptop speaks instead.",
        });
      });
      this.device = device;
      const server = await device.gatt!.connect();
      const service = await server.getPrimaryService(WAYHOME_SERVICE_UUID);
      this.chars.clear();
      // One GATT step at a time (Chrome on Windows rejects parallel calls).
      for (const uuid of [COMPANION_UUID, WATCH_STATE_UUID, MESSAGE_UUID])
        this.chars.set(uuid, await service.getCharacteristic(uuid));
      await this.chars
        .get(COMPANION_UUID)!
        .writeValue(new Uint8Array([CMD_SCRIPT_MODE, 1]));
      useScriptWatch.setState({ status: "ready", message: "Watch connected · it speaks Momo's lines" });
    } catch (error) {
      this.device?.gatt?.disconnect();
      this.chars.clear();
      useScriptWatch.setState({
        status: "error",
        message: error instanceof Error ? error.message : "Could not connect the watch.",
      });
    }
  }

  disconnect() {
    this.device?.gatt?.disconnect();
    this.device = null;
    this.chars.clear();
    useScriptWatch.setState({ status: "idle", message: "" });
  }

  /** Mirror one beat on the physical watch. Resolves once every write is sent. */
  show(beat: Beat) {
    if (!this.ready) return Promise.resolve(false);
    const run = this.queue.then(async () => {
      for (const w of beatWrites(beat)) {
        const chr = this.chars.get(w.uuid);
        if (!chr) return false;
        await chr.writeValue(w.value);
      }
      return true;
    });
    this.queue = run.catch(() => false);
    return run.catch(() => false);
  }
}

export const scriptWatch = new ScriptWatch();
