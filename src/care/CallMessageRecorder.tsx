import { useEffect, useRef, useState } from "react";
import { getMedia, putMedia, removeMedia } from "../memory/media";
import {
  CALL_MESSAGE_SECONDS,
  callMessageKey,
  encodeWatchMessage,
} from "./callMessages";

type Capture = { recorder: MediaRecorder; timer: number };

export function CallMessageRecorder({ contactId }: { contactId: string }) {
  const mediaKey = callMessageKey(contactId);
  const capture = useRef<Capture | null>(null);
  const mounted = useRef(false);
  const preview = useRef<HTMLAudioElement>(null);
  const [recording, setRecording] = useState<Blob>();
  const [url, setUrl] = useState<string>();
  const [status, setStatus] = useState<"busy" | "recording" | "ready">("busy");
  const [error, setError] = useState("");
  const busy = status === "busy";
  const recordingNow = status === "recording";

  function releaseMicrophone() {
    const current = capture.current;
    capture.current = null;
    if (!current) return;
    window.clearTimeout(current.timer);
    current.recorder.stream.getTracks().forEach((track) => track.stop());
  }

  useEffect(() => {
    mounted.current = true;
    void getMedia(mediaKey)
      .then((saved) => {
        if (mounted.current) setRecording(saved);
      })
      .catch(() => {
        if (mounted.current) setError("Could not open the saved message.");
      })
      .finally(() => {
        if (mounted.current) setStatus("ready");
      });
    return () => {
      mounted.current = false;
      releaseMicrophone();
    };
  }, [mediaKey]);

  useEffect(() => {
    if (!recording) {
      setUrl(undefined);
      return;
    }
    const nextUrl = URL.createObjectURL(recording);
    setUrl(nextUrl);
    return () => URL.revokeObjectURL(nextUrl);
  }, [recording]);

  useEffect(() => {
    const audio = preview.current;
    return () => audio?.pause();
  }, [status, url]);

  function stopRecording() {
    const recorder = capture.current?.recorder;
    if (recorder?.state === "recording") {
      setStatus("busy");
      recorder.stop();
    }
  }

  async function startRecording() {
    setError("");
    if (
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder !== "function"
    ) {
      setError("Microphone recording is unavailable in this browser.");
      return;
    }
    setStatus("busy");
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const recorder = new MediaRecorder(stream);
      const parts: Blob[] = [];
      recorder.ondataavailable = ({ data }) => {
        if (data.size) parts.push(data);
      };
      recorder.onerror = () => {
        if (capture.current?.recorder !== recorder) return;
        releaseMicrophone();
        setError("Could not finish recording. Try again.");
        setStatus("ready");
      };
      recorder.onstop = async () => {
        if (capture.current?.recorder !== recorder) return;
        releaseMicrophone();
        setStatus("busy");
        try {
          const wav = await encodeWatchMessage(
            new Blob(parts, { type: recorder.mimeType || parts[0]?.type }),
          );
          if (!mounted.current) return;
          await putMedia(mediaKey, wav);
          if (mounted.current) setRecording(wav);
        } catch {
          if (mounted.current)
            setError("Could not save the message. Try recording again.");
        } finally {
          if (mounted.current) setStatus("ready");
        }
      };
      recorder.start();
      capture.current = {
        recorder,
        timer: window.setTimeout(stopRecording, CALL_MESSAGE_SECONDS * 1000),
      };
      setStatus("recording");
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      if (!mounted.current) return;
      setError(
        "Could not use the microphone. Check its permission and try again.",
      );
      setStatus("ready");
    }
  }

  async function deleteRecording() {
    setError("");
    setStatus("busy");
    try {
      await removeMedia(mediaKey);
      if (mounted.current) setRecording(undefined);
    } catch {
      if (mounted.current) setError("Could not delete the message. Try again.");
    } finally {
      if (mounted.current) setStatus("ready");
    }
  }

  function downloadRecording() {
    if (!url) return;
    const link = document.createElement("a");
    link.href = url;
    link.download = `${contactId}.wav`;
    link.click();
  }

  return (
    <div className="cph-fm-recording">
      <p className="cph-fm-note" role="status">
        {recordingNow
          ? "Recording… Up to 15 seconds."
          : "Record up to 15 seconds."}
      </p>
      {url && status === "ready" && (
        <audio
          ref={preview}
          controls
          src={url}
          aria-label="Play recorded message"
        />
      )}
      {error && (
        <p className="cph-fm-error" role="alert">
          {error}
        </p>
      )}
      <div className="cph-fm-actions">
        {recordingNow ? (
          <button type="button" className="cph-fm-save" onClick={stopRecording}>
            Stop recording
          </button>
        ) : (
          <button
            type="button"
            className="cph-fm-save"
            disabled={busy}
            onClick={startRecording}
          >
            {recording ? "Re-record" : "Start recording"}
          </button>
        )}
        {recording && (
          <button
            type="button"
            className="cph-fm-cancel"
            disabled={status !== "ready"}
            onClick={deleteRecording}
          >
            Delete recording
          </button>
        )}
      </div>
      {url &&
        status === "ready" &&
        ["jamie", "sam", "mei"].includes(contactId) && (
          <button
            type="button"
            className="cph-fm-download"
            onClick={downloadRecording}
          >
            Download for the watch
          </button>
        )}
    </div>
  );
}
