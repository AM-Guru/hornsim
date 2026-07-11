import type { PreviewPlan } from "./synthesis";
import { createWavBlob, encodeWav, renderPreviewPlanToPcm } from "./wav";

const plan: PreviewPlan = {
  durationSeconds: 1,
  masterGain: 0.5,
  brightness: 0.5,
  rumbleLevel: 0,
  modulationRateHz: 0,
  modulationDepth: 0,
  noiseLevel: 0,
  partials: [
    { frequencyHz: 440, gain: 1, decaySeconds: 1 },
    { frequencyHz: 880, gain: 0.25, decaySeconds: 0.5 }
  ]
};

describe("wav export", () => {
  it("renders a preview plan to deterministic finite mono samples", () => {
    const pcm = renderPreviewPlanToPcm(plan, 8000);

    expect(pcm).toHaveLength(8000);
    expect([...pcm].every((sample) => Number.isFinite(sample) && sample >= -1 && sample <= 1)).toBe(true);
    expect(renderPreviewPlanToPcm(plan, 8000)).toEqual(pcm);
  });

  it("encodes PCM into a RIFF WAVE buffer", () => {
    const wav = encodeWav(new Float32Array([0, 1, -1]), 8000);
    const bytes = new Uint8Array(wav);

    expect(text(bytes, 0, 4)).toBe("RIFF");
    expect(text(bytes, 8, 12)).toBe("WAVE");
    expect(text(bytes, 12, 16)).toBe("fmt ");
    expect(text(bytes, 36, 40)).toBe("data");
    expect(new DataView(wav).getUint32(40, true)).toBe(6);
  });

  it("creates a wav blob for browser download", () => {
    const blob = createWavBlob(plan, 8000);

    expect(blob.type).toBe("audio/wav");
    expect(blob.size).toBe(44 + 8000 * 2);
  });
});

function text(bytes: Uint8Array, start: number, end: number): string {
  return String.fromCharCode(...bytes.slice(start, end));
}
