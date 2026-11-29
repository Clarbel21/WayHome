export const CALL_MESSAGE_SECONDS = 15;
const WATCH_SAMPLE_RATE = 16_000;

export function callMessageKey(contactId: string) {
  return `call-message:${contactId}`;
}

export async function encodeWatchMessage(recording: Blob): Promise<Blob> {
  // Decoding in this context resamples the recording to the watch's rate.
  const decoder = new OfflineAudioContext(1, 1, WATCH_SAMPLE_RATE);
  const decoded = await decoder.decodeAudioData(await recording.arrayBuffer());
  const channels = Array.from({ length: decoded.numberOfChannels }, (_, i) =>
    decoded.getChannelData(i),
  );
  const samples = Math.min(
    decoded.length,
    CALL_MESSAGE_SECONDS * WATCH_SAMPLE_RATE,
  );
  if (!samples) throw new Error("The recording is empty.");

  const dataBytes = samples * 2;
  const wav = new DataView(new ArrayBuffer(44 + dataBytes));
  const writeTag = (offset: number, tag: string) => {
    for (let i = 0; i < tag.length; i++)
      wav.setUint8(offset + i, tag.charCodeAt(i));
  };
  writeTag(0, "RIFF");
  wav.setUint32(4, 36 + dataBytes, true);
  writeTag(8, "WAVE");
  writeTag(12, "fmt ");
  wav.setUint32(16, 16, true);
  wav.setUint16(20, 1, true); // PCM
  wav.setUint16(22, 1, true); // mono
  wav.setUint32(24, WATCH_SAMPLE_RATE, true);
  wav.setUint32(28, WATCH_SAMPLE_RATE * 2, true);
  wav.setUint16(32, 2, true);
  wav.setUint16(34, 16, true);
  writeTag(36, "data");
  wav.setUint32(40, dataBytes, true);
  for (let i = 0; i < samples; i++) {
    let sum = 0;
    for (const channel of channels) sum += channel[i];
    const sample = Math.max(-1, Math.min(1, sum / channels.length));
    wav.setInt16(
      44 + i * 2,
      Math.round(sample * (sample < 0 ? 32768 : 32767)),
      true,
    );
  }
  return new Blob([wav.buffer], { type: "audio/wav" });
}
