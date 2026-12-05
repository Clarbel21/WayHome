import { useState } from "react";
import { useStore } from "../store";
import type { MomoState } from "./Momo";
import "./soft-sprout.css";
import { SproutMouth } from "./SproutMouth";

/** A rendered plant portrait; the face remains live, so it follows speech. */
export function SoftSprout({
  state = "idle",
  worried = false,
}: {
  state?: MomoState;
  worried?: boolean;
}) {
  const reduced = useStore((s) => s.settings.reducedMotion);
  const [missing, setMissing] = useState(false);
  return (
    <span
      className={`soft-sprout ${reduced ? "is-still" : ""} ${missing ? "is-fallback" : ""}`}
      data-expression={state}
      data-worried={worried || state === "concerned"}
      aria-hidden="true"
    >
      <span className="soft-sprout-portrait">
        {!missing && (
          <img
            src={`${import.meta.env.BASE_URL}story/sprout-portrait-v1.png`}
            alt=""
            draggable={false}
            onError={() => setMissing(true)}
          />
        )}
        {missing && (
          <span className="soft-sprout-fallback">
            <i />
            <i />
          </span>
        )}
        <span className="soft-sprout-face">
          <i className="soft-sprout-brow left" />
          <i className="soft-sprout-brow right" />
          <i className="soft-sprout-eye left" />
          <i className="soft-sprout-eye right" />
          <SproutMouth
            worried={worried || state === "concerned"}
            reduced={reduced}
          />
        </span>
      </span>
    </span>
  );
}
