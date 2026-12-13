import type { Page } from "@playwright/test";
import { readFileSync } from "node:fs";
const pack = JSON.parse(
  readFileSync(
    new URL("../../../src/presentation/watch-assets.json", import.meta.url),
    "utf8",
  ),
);
export async function installWatchHarness(
  page: Page,
  options: { old?: boolean; missing?: boolean; activeSos?: boolean } = {},
) {
  await page.addInitScript(
    ({ packId, options }) => {
      const w = window as any;
      w.__watchFrames = [];
      w.__dropWatchAck = false;
      const packet = (
        type: number,
        f: Uint8Array,
        sequence = 0,
        status = 0,
      ) => {
        const b = new Uint8Array(20),
          v = new DataView(b.buffer);
        b[0] = 1;
        b[1] = type;
        b.set(f.slice(2, 10), 2);
        v.setUint16(10, sequence, true);
        b[12] = f[13] || 0;
        b[13] = status;
        v.setUint32(14, packId, true);
        b[18] = (f[12] || 0) & 63; // firmware echoes the slide without the call bits
        b[19] = (f[14] || 0) | (f[15] & 16 ? 16 : 0);
        return new DataView(b.buffer);
      };
      class Characteristic extends EventTarget {
        value: DataView | null = null;
        uuid: string;
        constructor(uuid: string) {
          super();
          this.uuid = uuid;
        }
        async readValue() {
          const b = new Uint8Array(20),
            v = new DataView(b.buffer);
          b[0] = 1;
          b[1] = 128;
          b[13] = options.missing ? 1 : 0;
          // window.__watchVoice: firmware that speaks the recorded lines.
          // window.__watchCall: firmware that shows the staged call card.
          b[19] =
            (options.activeSos ? 128 : 0) |
            (w.__watchVoice ? 32 : 0) |
            (w.__watchCall ? 16 : 0);
          v.setUint32(14, packId, true);
          return v;
        }
        async startNotifications() {
          return this;
        }
        async stopNotifications() {
          return this;
        }
        emit(value: DataView) {
          this.value = value;
          this.dispatchEvent(new Event("characteristicvaluechanged"));
        }
        async writeValue(value: Uint8Array) {
          const f = new Uint8Array(value);
          w.__watchFrames.push([...f]);
          if (f[1] === 0) return;
          w.__watch.last = f;
          await new Promise((r) => setTimeout(r, 2));
          if (!w.__dropWatchAck) this.emit(packet(129, f));
        }
      }
      Object.defineProperty(navigator, "bluetooth", {
        configurable: true,
        value: {
          requestDevice: async () => {
            const channel = new Characteristic("presentation"),
              sos = new Characteristic("sos");
            let sequence = 0;
            const device = new EventTarget() as any;
            const server = {
              connected: true,
              connect: async () => server,
              disconnect: () => {
                server.connected = false;
                device.dispatchEvent(new Event("gattserverdisconnected"));
              },
              getPrimaryService: async () => ({
                getCharacteristic: async (uuid: string) => {
                  if (uuid.includes("4a0a")) {
                    if (options.old) throw Error("missing");
                    return channel;
                  }
                  return sos;
                },
              }),
            };
            device.gatt = server;
            w.__watch = {
              last: new Uint8Array(20),
              next: (override?: any) => {
                const f = new Uint8Array(w.__watch.last);
                if (override?.session !== undefined)
                  new DataView(f.buffer).setUint32(2, override.session, true);
                const value = packet(130, f, override?.sequence ?? ++sequence);
                channel.emit(value);
                return value;
              },
              duplicate: (value: DataView) => channel.emit(value),
              sos: () => sos.emit(new DataView(new Uint8Array([1]).buffer)),
              lose: () => server.disconnect(),
              ack: () =>
                channel.emit(packet(129, new Uint8Array(w.__watch.last))),
            };
            return device;
          },
        },
      });
    },
    { packId: pack.packId, options },
  );
}
