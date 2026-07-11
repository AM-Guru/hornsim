import { createStraightHornDesign } from "../model/factory";
import { deriveGasProperties } from "./gases";
import { computePathAcousticModes } from "./transferMatrix";

const gas = deriveGasProperties(createStraightHornDesign().gas);
const options = { maxFrequencyHz: 4000, frequencyStepHz: 1, maxModes: 12 };

describe("transfer-matrix acoustic modes", () => {
  it("puts a straight 1 m open pipe's first resonance near the quarter-wave frequency", () => {
    const design = createStraightHornDesign();
    design.segments[0].lengthMeters = 1;

    const modes = computePathAcousticModes(design, ["seg-main"], gas, options);

    expect(modes.length).toBeGreaterThan(0);
    // Open-closed quarter-wave ~ c/4L ≈ 86 Hz (plus a small end correction).
    expect(modes[0].frequencyHz).toBeGreaterThan(78);
    expect(modes[0].frequencyHz).toBeLessThan(100);
  });

  it("raises the first resonance for a flared bore versus a cylinder", () => {
    const cylinder = createStraightHornDesign();
    cylinder.segments[0].lengthMeters = 1;

    const flared = createStraightHornDesign();
    flared.segments[0].lengthMeters = 1;
    flared.segments[0].surface.controlPoints = [
      { xMeters: 0, yMeters: 0, zMeters: 0, radiusMeters: 0.012 },
      { xMeters: 1, yMeters: 0, zMeters: 0, radiusMeters: 0.09 }
    ];

    const cylinderFirst = computePathAcousticModes(cylinder, ["seg-main"], gas, options)[0].frequencyHz;
    const flaredFirst = computePathAcousticModes(flared, ["seg-main"], gas, options)[0].frequencyHz;

    expect(flaredFirst).toBeGreaterThan(cylinderFirst);
  });

  it("responds to reshaping the bore profile", () => {
    const narrow = createStraightHornDesign();
    narrow.segments[0].surface.controlPoints = [
      { xMeters: 0, yMeters: 0, zMeters: 0, radiusMeters: 0.012 },
      { xMeters: 0.5, yMeters: 0, zMeters: 0, radiusMeters: 0.014 },
      { xMeters: 1, yMeters: 0, zMeters: 0, radiusMeters: 0.09 }
    ];
    const bulged = createStraightHornDesign();
    bulged.segments[0].surface.controlPoints = [
      { xMeters: 0, yMeters: 0, zMeters: 0, radiusMeters: 0.012 },
      { xMeters: 0.5, yMeters: 0, zMeters: 0, radiusMeters: 0.06 },
      { xMeters: 1, yMeters: 0, zMeters: 0, radiusMeters: 0.09 }
    ];

    const narrowModes = computePathAcousticModes(narrow, ["seg-main"], gas, options);
    const bulgedModes = computePathAcousticModes(bulged, ["seg-main"], gas, options);

    // The interior shape change must move at least one resonance audibly.
    const shifted = narrowModes.some((mode, index) => bulgedModes[index] && Math.abs(mode.frequencyHz - bulgedModes[index].frequencyHz) > 2);
    expect(shifted).toBe(true);
  });

  it("gives a lossy rubber bore lower Q than a brass bore", () => {
    const brass = createStraightHornDesign();
    const rubber = createStraightHornDesign();
    rubber.segments[0].materialId = "silicone-rubber";

    const brassModes = computePathAcousticModes(brass, ["seg-main"], gas, options);
    const rubberModes = computePathAcousticModes(rubber, ["seg-main"], gas, options);

    expect(rubberModes[0].qualityFactor).toBeLessThan(brassModes[0].qualityFactor);
  });
});

describe("bypass valve slide loops", () => {
  function designWithBypassValve(openFraction: number, loopLengthMeters: number) {
    const design = createStraightHornDesign();
    design.segments[0].lengthMeters = 1;
    design.valves = [
      {
        id: "valve-bypass",
        label: "Bypass",
        segmentId: "seg-main",
        openFraction,
        travelMeters: 0.015,
        transitionMs: 30,
        keyBinding: "1",
        areaCurve: "linear",
        pressed: openFraction > 0,
        kind: "piston-bypass",
        bypass: {
          positionMeters: 0.5,
          loopLengthMeters,
          loopRadiusMeters: 0.012,
          portRadiusMeters: 0.012,
          casingRadiusMeters: 0.016
        }
      }
    ];
    return design;
  }

  it("keeps the open horn's resonances when the valve is at rest", () => {
    const plain = createStraightHornDesign();
    plain.segments[0].lengthMeters = 1;
    const withValve = designWithBypassValve(0, 0.0595);

    const plainFirst = computePathAcousticModes(plain, ["seg-main"], gas, options)[0].frequencyHz;
    const valvedFirst = computePathAcousticModes(withValve, ["seg-main"], gas, options)[0].frequencyHz;

    // The port bore matches the tube here, so a disengaged valve is inaudible.
    expect(Math.abs(valvedFirst - plainFirst)).toBeLessThanOrEqual(2);
  });

  it("drops every resonance about a semitone when a semitone-sized loop engages", () => {
    const open = designWithBypassValve(0, 0.0595);
    const pressed = designWithBypassValve(1, 0.0595);

    const openModes = computePathAcousticModes(open, ["seg-main"], gas, options);
    const pressedModes = computePathAcousticModes(pressed, ["seg-main"], gas, options);

    // Loop of (2^(1/12)-1)*L lengthens the column by one equal-tempered step.
    for (let index = 0; index < Math.min(3, openModes.length, pressedModes.length); index += 1) {
      const cents = 1200 * Math.log2(pressedModes[index].frequencyHz / openModes[index].frequencyHz);
      expect(cents).toBeLessThan(-60);
      expect(cents).toBeGreaterThan(-140);
    }
  });

  it("glides between the two tunings at partial engagement", () => {
    const open = computePathAcousticModes(designWithBypassValve(0, 0.12), ["seg-main"], gas, options)[0].frequencyHz;
    const half = computePathAcousticModes(designWithBypassValve(0.5, 0.12), ["seg-main"], gas, options)[0].frequencyHz;
    const full = computePathAcousticModes(designWithBypassValve(1, 0.12), ["seg-main"], gas, options)[0].frequencyHz;

    expect(half).toBeLessThan(open);
    expect(half).toBeGreaterThan(full);
  });
});
