import type { ControlCurve } from "./types";

export function evaluateControlCurve(curve: ControlCurve, progress: number): number {
  const t = clamp01(progress);
  switch (curve) {
    case "linear":
      return t;
    case "ease-in":
      return t * t;
    case "ease-out":
      return 1 - (1 - t) * (1 - t);
    case "ease-in-out":
      return t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2;
    case "quick-start":
      return Math.sqrt(t);
    case "soft-stop":
      return 1 - (1 - t) ** 3;
  }
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}
