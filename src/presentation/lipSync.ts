import { create } from "zustand";
export type MouthShape = "A" | "B" | "C" | "D" | "E" | "F" | "G" | "H" | "X";
export interface MouthCue {
  start: number;
  end: number;
  value: string;
}
export const useMouthMotion = create<{ shape: MouthShape; active: boolean }>(
  () => ({ shape: "X", active: false }),
);
export function mouthShapeAt(cues: MouthCue[], time: number): MouthShape {
  const cue = cues.find((c) => time >= c.start && time < c.end);
  return cue && /^[A-HX]$/.test(cue.value) ? (cue.value as MouthShape) : "X";
}
// A shared cubic topology lets the lips blend between actual phonetic cues.
export function mouthPose(shape: MouthShape, worried = false): number[] {
  if (shape === "X")
    return worried
      ? [9, 16, 15, 9, 25, 9, 31, 16, 25, 9.3, 15, 9.3]
      : [9, 12, 15, 20, 25, 20, 31, 12, 25, 20.3, 15, 20.3];
  const poses: Record<Exclude<MouthShape, "X">, number[]> = {
    A: [10, 15, 16, 16, 24, 16, 30, 15, 24, 16.6, 16, 16.6],
    B: [8, 13, 14, 11, 26, 11, 32, 13, 26, 20, 14, 20],
    C: [9, 12, 14, 9, 26, 9, 31, 12, 27, 26, 13, 26],
    D: [9, 10, 15, 7, 25, 7, 31, 10, 29, 31, 11, 31],
    E: [12, 11, 16, 7, 24, 7, 28, 11, 26, 26, 14, 26],
    F: [14, 12, 17, 7, 23, 7, 26, 12, 25, 25, 15, 25],
    G: [8, 13, 15, 12, 25, 12, 32, 13, 26, 20, 14, 20],
    H: [9, 12, 15, 10, 25, 10, 31, 12, 27, 25, 13, 25],
  };
  return poses[shape];
}
export function posePath(p: number[]) {
  return `M${p[0]} ${p[1]}C${p[2]} ${p[3]},${p[4]} ${p[5]},${p[6]} ${p[7]}C${p[8]} ${p[9]},${p[10]} ${p[11]},${p[0]} ${p[1]}Z`;
}
