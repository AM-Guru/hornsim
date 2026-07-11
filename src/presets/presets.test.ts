import { presetDesigns } from "./presets";
import { enumerateEmitterOutletPaths } from "../model/topology";
import { validateDesign } from "../model/validation";

describe("preset designs", () => {
  const realWorldTrainHornIds = [
    "preset-nathan-k5la",
    "preset-nathan-p5",
    "preset-nathan-k3la",
    "preset-nathan-k5hl",
    "preset-nathan-k5lla",
    "preset-leslie-s5t",
    "preset-leslie-s3l",
    "preset-wabco-e2",
    "preset-nathan-m5"
  ];

  it("provides the required Wave 1 presets", () => {
    expect(presetDesigns.map((preset) => preset.id)).toEqual(
      expect.arrayContaining(["preset-cone", "preset-vuvuzela", "preset-trumpet", "preset-trombone", "preset-train-horn", "preset-rocket-nozzle", "preset-air-raid-siren"])
    );
  });

  it("keeps every preset model-valid", () => {
    for (const preset of presetDesigns) {
      expect(validateDesign(preset)).toEqual([]);
    }
  });

  it("includes real-world siren and steam-whistle presets with rotors/chimes", () => {
    const byId = new Map(presetDesigns.map((preset) => [preset.id, preset]));
    const sd10 = byId.get("preset-federal-sd10");
    expect(sd10?.presetMetadata?.category).toBe("siren");
    expect(sd10?.timeline.sirenRotors).toHaveLength(2);
    expect(byId.get("preset-federal-thunderbolt")?.presetMetadata?.category).toBe("siren");
    expect(byId.get("preset-tornado-dual")?.presetMetadata?.category).toBe("siren");

    const steamChime = byId.get("preset-steam-chime");
    expect(steamChime?.presetMetadata?.category).toBe("steam-horn");
    expect(steamChime?.segments.length).toBeGreaterThanOrEqual(4);
  });

  it("marks rocket nozzle preset with solver-limit language", () => {
    const rocket = presetDesigns.find((preset) => preset.id === "preset-rocket-nozzle");

    expect(rocket?.description).toContain("unsupported combustion and shock physics");
  });

  it("adds three keyboard-operated piston bypass valves to the trumpet preset", () => {
    const trumpet = presetDesigns.find((preset) => preset.id === "preset-trumpet");

    expect(trumpet?.valves.map((valve) => valve.keyBinding)).toEqual(["1", "2", "3"]);
    expect(trumpet?.valves.every((valve) => valve.segmentId === "seg-trumpet-valve-block")).toBe(true);
    expect(trumpet?.valves.every((valve) => valve.kind === "piston-bypass")).toBe(true);
  });

  it("gives the trumpet its tuned Bb geometry and slide loops of -2/-1/-3 semitones", () => {
    const trumpet = presetDesigns.find((preset) => preset.id === "preset-trumpet");
    const totalLength = trumpet?.segments.reduce((sum, segment) => sum + segment.lengthMeters, 0) ?? 0;

    // Modeled sounding length: the 1D solver's end correction, mouthpiece cup,
    // and Bessel-bell acoustics add the rest of the real ~1.48 m; the slide is
    // pulled in so the open ladder lands on the measured note series.
    expect(totalLength).toBeCloseTo(1.374, 2);
    const loops = trumpet?.valves.map((valve) => valve.bypass?.loopLengthMeters ?? 0) ?? [];
    // Loop lengths and bores are jointly calibrated in the solver (length
    // ratios alone are no longer the semitone measure — the bores carry part
    // of the tuning); valveIntonation.test.ts pins the actual sounded cents.
    expect(loops).toHaveLength(3);
    expect(loops[2]).toBeGreaterThan(loops[0]); // minor third > whole tone
    expect(loops[0]).toBeGreaterThan(loops[1]); // whole tone > semitone
    // Playable out of the box: lips locked onto a partial.
    expect(trumpet?.embouchure?.enabled).toBe(true);
  });

  it("models the train horn preset as a three-outlet branch network", () => {
    const trainHorn = presetDesigns.find((preset) => preset.id === "preset-train-horn");

    expect(trainHorn?.nodes.filter((node) => node.role === "outlet")).toHaveLength(3);
    expect(trainHorn ? enumerateEmitterOutletPaths(trainHorn) : []).toHaveLength(3);
  });

  it("adds a procedural siren preset with rotor and doppler automation", () => {
    const siren = presetDesigns.find((preset) => preset.id === "preset-air-raid-siren");

    expect(siren?.name).toContain("Siren");
    expect(siren?.timeline.sirenRotors[0]).toMatchObject({
      segmentId: "seg-main",
      ports: 12,
      blades: 12,
      keyBinding: "R"
    });
    expect(siren?.timeline.tracks.map((track) => track.targetType)).toEqual(
      expect.arrayContaining(["siren-rpm", "doppler-source-velocity"])
    );
    expect(siren ? validateDesign(siren) : ["missing"]).toEqual([]);
  });

  it("adds sourced real-world train horn presets with metadata", () => {
    expect(presetDesigns.map((preset) => preset.id)).toEqual(expect.arrayContaining(realWorldTrainHornIds));

    for (const presetId of realWorldTrainHornIds) {
      const preset = presetDesigns.find((candidate) => candidate.id === presetId);
      const metadata = preset?.presetMetadata;
      expect(metadata?.category).toBe("train-horn");
      expect(metadata?.manufacturer).toBeTruthy();
      expect(metadata?.model).toBeTruthy();
      expect(metadata?.sourceUrls.length).toBeGreaterThan(0);
      expect(metadata?.vectorSilhouettePath).toMatch(/^M/);
      expect(metadata?.materialComposition).toBeTruthy();
      expect(metadata?.wallThicknessMeters).toBeGreaterThan(0);
      expect(metadata?.dimensions.overallLengthMeters).toBeGreaterThan(0);
      expect(metadata?.dimensions.bellDiameterMeters).toBeGreaterThan(0);
      expect(metadata?.airflow.pressurePa).toBeGreaterThan(0);
      expect(metadata?.airflow.flowRateM3S).toBeGreaterThan(0);
      expect(metadata?.frequencyEstimates.length).toBeGreaterThan(0);
      expect(preset?.segments.length).toBeGreaterThan(1);
      expect(preset ? validateDesign(preset) : ["missing"]).toEqual([]);
    }
  });
});
