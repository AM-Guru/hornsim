import { presetDesigns } from "../presets/presets";
import { setValvePressed } from "../model/valves";
import { runAcousticSimulation } from "../physics/solver";

// Valve 3 is combination tubing in practice (1+2 replaces it alone), so tune
// its loop for the six combo notes across both registers.
const COMBO_NOTES = [
  { fingering: [2, 3], low: 185.0, mid: 277.18 }, // F#3 / C#4
  { fingering: [1, 3], low: 174.61, mid: 261.63 }, // F3 / C4
  { fingering: [1, 2, 3], low: 164.81, mid: 246.94 } // E3 / B3
];

function range(from: number, to: number, step: number): number[] {
  const out: number[] = [];
  for (let v = from; v <= to + 1e-9; v += step) out.push(Number(v.toFixed(5)));
  return out;
}

it("tunes valve 3 for the combination notes", () => {
  const base = structuredClone(presetDesigns.find((preset) => preset.id === "preset-trumpet")!);
  base.emitters[0].airflowPressed = true;
  let best = { score: 1e18, length: 0, radius: 0, detail: "" };
  for (const length of range(0.26, 0.34, 0.008)) {
    for (const radius of range(0.005, 0.0064, 0.0002)) {
      let score = 0;
      const cents: string[] = [];
      for (const note of COMBO_NOTES) {
        const design = structuredClone(base);
        design.valves = design.valves.map((valve, index) => {
          const pressed = setValvePressed(valve, note.fingering.includes(index + 1));
          if (index !== 2) return pressed;
          return { ...pressed, bypass: { ...pressed.bypass!, loopLengthMeters: length, loopRadiusMeters: radius } };
        });
        const result = runAcousticSimulation(design);
        const near = (hz: number) => result.modes.reduce((a, b) => (Math.abs(Math.log(b.frequencyHz / hz)) < Math.abs(Math.log(a.frequencyHz / hz)) ? b : a));
        const lowCents = 1200 * Math.log2(near(note.low).frequencyHz / note.low);
        const midCents = 1200 * Math.log2(near(note.mid).frequencyHz / note.mid);
        score += lowCents * lowCents + midCents * midCents;
        cents.push(`${lowCents.toFixed(0)}/${midCents.toFixed(0)}`);
      }
      if (score < best.score) best = { score, length, radius, detail: cents.join(" ") };
    }
  }
  console.log(`valve 3 combo-tuned: L=${(best.length * 1000).toFixed(0)}mm r=${(best.radius * 1000).toFixed(1)}mm → cents(low/mid) ${best.detail}`);
  expect(true).toBe(true);
}, 600000);
