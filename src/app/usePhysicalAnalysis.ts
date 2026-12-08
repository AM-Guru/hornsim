import { useEffect, useMemo, useRef, useState } from "react";
import type { AcousticDesign } from "../model/types";
import { resolveSynthesisEngine } from "../model/generators";
import { BoreKernelCache } from "../physics/engine/compile";
import { compileCalibrated, type CalibratedDesign } from "../physics/engine/render";

export interface PhysicalAnalysisState {
  status: "idle" | "pending" | "ready" | "error";
  result: CalibratedDesign | null;
  error: string;
}

// Runs the physical model briefly after each design change and reports what
// it actually sounds: pitch per voice, level, flow and the bore's resonances.
export function usePhysicalAnalysis(design: AcousticDesign, delayMs = 280): PhysicalAnalysisState {
  const [state, setState] = useState<PhysicalAnalysisState>({ status: "idle", result: null, error: "" });
  const cacheRef = useRef<BoreKernelCache | null>(null);
  const enabled = resolveSynthesisEngine(design) === "physical";
  // Air-key state and the timeline cursor are performance gestures, not part
  // of the instrument: they must not trigger a re-solve.
  const signature = useMemo(() => JSON.stringify(design, (key, value) => (key === "airflowPressed" || key === "currentTimeSeconds" ? undefined : value)), [design]);
  const designRef = useRef(design);
  designRef.current = design;

  useEffect(() => {
    if (!enabled) {
      setState({ status: "idle", result: null, error: "" });
      return;
    }
    setState((current) => ({ ...current, status: "pending" }));
    const timer = setTimeout(() => {
      try {
        cacheRef.current ??= new BoreKernelCache();
        const result = compileCalibrated(designRef.current, { cache: cacheRef.current, seconds: 0.6 });
        setState({ status: "ready", result, error: "" });
      } catch (error) {
        setState({ status: "error", result: null, error: error instanceof Error ? error.message : "The physical model failed to solve." });
      }
    }, delayMs);
    return () => clearTimeout(timer);
  }, [signature, enabled, delayMs]);

  return state;
}
