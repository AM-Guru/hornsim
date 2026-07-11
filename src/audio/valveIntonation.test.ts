import { presetDesigns } from "../presets/presets";
import { setValvePressed } from "../model/valves";
import { runAcousticSimulation } from "../physics/solver";

// The valve system's control experiment: a real Bb trumpet's fingerings
// produce known equal-temperament pitches, so the fingering chart itself is
// the control data. Every standard fingering is engaged and the solved
// resonance nearest the target note is measured in cents, in BOTH the 2nd-
// and 3rd-mode registers. The loop lengths and bores in the preset are the
// joint compromise this table calibrated (like real valve-slide design:
// single valves land tightest, triple combinations carry the residual).
const CHART: Array<{ name: string; fingering: number[]; lowHz: number; midHz: number }> = [
  { name: "A3/E4", fingering: [2], lowHz: 220.0, midHz: 329.63 },
  { name: "Ab3/Eb4", fingering: [1], lowHz: 207.65, midHz: 311.13 },
  { name: "G3/D4", fingering: [1, 2], lowHz: 196.0, midHz: 293.66 },
  { name: "F#3/C#4", fingering: [2, 3], lowHz: 185.0, midHz: 277.18 },
  { name: "F3/C4", fingering: [1, 3], lowHz: 174.61, midHz: 261.63 },
  { name: "E3/B3", fingering: [1, 2, 3], lowHz: 164.81, midHz: 246.94 }
];

describe("valve intonation vs the Bb fingering chart", () => {
  const base = structuredClone(presetDesigns.find((preset) => preset.id === "preset-trumpet")!);
  base.emitters[0].airflowPressed = true;

  const rows = CHART.map((row) => {
    const design = structuredClone(base);
    design.valves = design.valves.map((valve, index) => setValvePressed(valve, row.fingering.includes(index + 1)));
    const result = runAcousticSimulation(design);
    const near = (hz: number) => result.modes.reduce((a, b) => (Math.abs(Math.log(b.frequencyHz / hz)) < Math.abs(Math.log(a.frequencyHz / hz)) ? b : a));
    return {
      ...row,
      lowCents: 1200 * Math.log2(near(row.lowHz).frequencyHz / row.lowHz),
      midCents: 1200 * Math.log2(near(row.midHz).frequencyHz / row.midHz)
    };
  });

  it("prints the chromatic valve table", () => {
    for (const row of rows) {
      console.log(`${row.name.padEnd(8)} (${row.fingering.join("+")})`.padEnd(20) + `low ${row.lowCents.toFixed(0)}c · mid ${row.midCents.toFixed(0)}c`);
    }
    expect(rows).toHaveLength(6);
  });

  it("keeps single-valve notes within ±30 cents in both registers", () => {
    for (const row of rows.filter((candidate) => candidate.fingering.length === 1)) {
      expect(Math.abs(row.lowCents)).toBeLessThan(30);
      expect(Math.abs(row.midCents)).toBeLessThan(30);
    }
  });

  it("keeps every combination within ±50 cents in both registers", () => {
    // Real uncompensated trumpets carry ~+38c on 1+3 and ~+49c on 1+2+3;
    // this pins our compromise at the same order.
    for (const row of rows) {
      expect(Math.abs(row.lowCents)).toBeLessThan(50);
      expect(Math.abs(row.midCents)).toBeLessThan(50);
    }
  });

  it("lowers pitch monotonically as the fingering chart descends", () => {
    const design = structuredClone(base);
    const lows = rows.map((row) => row.lowHz * 2 ** (row.lowCents / 1200));
    expect([...lows].sort((a, b) => b - a)).toEqual(lows);
    expect(design.valves).toHaveLength(3);
  });
});
