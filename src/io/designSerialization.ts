import type { AcousticDesign } from "../model/types";
import { validateDesign } from "../model/validation";

export type ParseDesignResult =
  | { ok: true; design: AcousticDesign }
  | { ok: false; error: string };

export function serializeDesignJson(design: AcousticDesign): string {
  return JSON.stringify(design, null, 2);
}

export function parseDesignJson(json: string): ParseDesignResult {
  try {
    const design = JSON.parse(json) as AcousticDesign;
    const warnings = validateDesign(design);
    if (warnings.length > 0) return { ok: false, error: warnings.join(" ") };
    return { ok: true, design };
  } catch (error) {
    return { ok: false, error: `Invalid JSON: ${error instanceof Error ? error.message : String(error)}` };
  }
}
