import { useEffect, useRef, useState } from "react";
import { useMouthMotion, mouthPose, posePath } from "../presentation/lipSync";
export function SproutMouth({
  worried,
  reduced,
}: {
  worried: boolean;
  reduced: boolean;
}) {
  const motion = useMouthMotion();
  const [systemReduced, setSystemReduced] = useState(
    () => matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const path = useRef<SVGPathElement>(null);
  const current = useRef(mouthPose("X", worried));
  useEffect(() => {
    const query = matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setSystemReduced(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  const shape =
    motion.active && !reduced && !systemReduced ? motion.shape : "X";
  useEffect(() => {
    const target = mouthPose(shape, worried),
      from = [...current.current];
    if (reduced || systemReduced) {
      current.current = target;
      path.current?.setAttribute("d", posePath(target));
      return;
    }
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 75),
        ease = 1 - Math.pow(1 - t, 3);
      current.current = from.map((n, i) => n + (target[i] - n) * ease);
      path.current?.setAttribute("d", posePath(current.current));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [shape, worried, reduced, systemReduced]);
  return (
    <svg
      className="soft-sprout-mouth"
      viewBox="0 0 40 34"
      data-mouth={shape}
      aria-hidden="true"
    >
      <path
        ref={path}
        d={posePath(current.current)}
        fill="#2b4031"
        stroke="#2b4031"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}
