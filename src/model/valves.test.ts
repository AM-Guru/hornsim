import type { Material, Valve } from "./types";
import { createStraightHornDesign } from "./factory";
import { materialLibrary } from "../physics/materials";
import {
  VALVE_SEAL_DESIGNS,
  applySealDesign,
  computeEngagedLoopLengthMeters,
  computeValveAreaScale,
  computeValveClosureWeight,
  computeValveSeal,
  createDefaultBypass,
  createValveComponentLayer,
  resolvePressTravelFraction,
  resolveSealDesign,
  setValvePressed
} from "./valves";

const valve: Valve = {
  id: "valve-1",
  label: "Valve 1",
  segmentId: "seg-main",
  openFraction: 0,
  travelMeters: 0.012,
  transitionMs: 80,
  keyBinding: "1",
  areaCurve: "linear",
  pressed: false
};

describe("valve helpers", () => {
  it("maps linear open fraction to area scale", () => {
    expect(computeValveAreaScale({ ...valve, openFraction: 0.25 })).toBeCloseTo(0.25);
  });

  it("maps equal-percentage valves more gradually near closed", () => {
    expect(computeValveAreaScale({ ...valve, areaCurve: "equal-percentage", openFraction: 0.25 })).toBeLessThan(0.25);
  });

  it("sets pressed valves fully open and released valves fully closed", () => {
    expect(setValvePressed(valve, true).openFraction).toBe(1);
    expect(setValvePressed(valve, false).openFraction).toBe(0);
  });

  it("maps a key press to the configured travel fraction", () => {
    expect(resolvePressTravelFraction(valve)).toBe(1);
    const halfTravel = { ...valve, pressTravelFraction: 0.5 };
    expect(setValvePressed(halfTravel, true).openFraction).toBe(0.5);
    expect(setValvePressed(halfTravel, false).openFraction).toBe(0);
  });

  it("seals tightly with a rubber gasket and leaks metal-on-metal", () => {
    const materials: Material[] = [
      { id: "steel", name: "Steel", category: "metal", densityKgM3: 7850, youngsModulusPa: 2e11, poissonRatio: 0.29, dampingLossFactor: 0.001, thermalConductivityWmK: 50 },
      { id: "nitrile", name: "Nitrile", category: "rubber", densityKgM3: 1000, youngsModulusPa: 1e7, poissonRatio: 0.49, dampingLossFactor: 0.12, thermalConductivityWmK: 0.25 }
    ];
    const gasketed = {
      ...valve,
      components: [createValveComponentLayer("body", "steel", 1), createValveComponentLayer("seal", "nitrile", 1)]
    };
    const metalOnMetal = { ...valve, components: [createValveComponentLayer("body", "steel", 1)] };

    expect(computeValveSeal(gasketed, materials).leakFraction).toBeLessThan(computeValveSeal(metalOnMetal, materials).leakFraction);
    // A sloppy fit exposes the construction's full leak path; lapping it in
    // closes most of it.
    expect(computeValveSeal({ ...metalOnMetal, sealFit: 0 }, materials).leakFraction).toBeGreaterThan(0.2);
    expect(computeValveSeal({ ...metalOnMetal, sealFit: 1 }, materials).leakFraction).toBeLessThan(
      computeValveSeal({ ...metalOnMetal, sealFit: 0 }, materials).leakFraction * 0.2
    );
  });
});

describe("bypass valves", () => {
  const bypassValve: Valve = {
    ...valve,
    kind: "piston-bypass",
    bypass: {
      positionMeters: 0.5,
      loopLengthMeters: 0.1,
      loopRadiusMeters: 0.006,
      portRadiusMeters: 0.0056,
      casingRadiusMeters: 0.0084
    }
  };

  it("never chokes the horn at rest or fully pressed, but dips at half-valve", () => {
    expect(computeValveAreaScale({ ...bypassValve, openFraction: 0 })).toBe(1);
    expect(computeValveAreaScale({ ...bypassValve, openFraction: 1 })).toBe(1);
    expect(computeValveAreaScale({ ...bypassValve, openFraction: 0.5 })).toBeLessThan(0.7);
  });

  it("splices in loop length proportional to engagement", () => {
    expect(computeEngagedLoopLengthMeters({ ...bypassValve, openFraction: 0 })).toBe(0);
    expect(computeEngagedLoopLengthMeters({ ...bypassValve, openFraction: 0.5 })).toBeCloseTo(0.05);
    expect(computeEngagedLoopLengthMeters({ ...bypassValve, openFraction: 1 })).toBeCloseTo(0.1);
    // Throttle valves never add tubing.
    expect(computeEngagedLoopLengthMeters({ ...valve, openFraction: 1 })).toBe(0);
  });

  it("only hisses around the piston mid-transition, unlike a shut throttle", () => {
    expect(computeValveClosureWeight({ ...valve, openFraction: 0 })).toBe(1);
    expect(computeValveClosureWeight({ ...bypassValve, openFraction: 0 })).toBeLessThan(0.2);
    expect(computeValveClosureWeight({ ...bypassValve, openFraction: 1 })).toBeLessThan(0.2);
    expect(computeValveClosureWeight({ ...bypassValve, openFraction: 0.5 })).toBeGreaterThan(0.9);
  });

  it("builds a sensible default bypass from the host segment", () => {
    const host = createStraightHornDesign().segments[0];
    const bypass = createDefaultBypass(host);
    expect(bypass.positionMeters).toBeCloseTo(host.lengthMeters / 2);
    expect(bypass.loopRadiusMeters).toBeCloseTo((host.inletRadiusMeters + host.outletRadiusMeters) / 2);
    expect(bypass.portRadiusMeters).toBeLessThan(bypass.casingRadiusMeters);
  });
});

describe("seal designs", () => {
  const materials = materialLibrary;

  it("maps named constructions to component layers and back", () => {
    for (const design of VALVE_SEAL_DESIGNS) {
      const layers = applySealDesign(valve, design.id, "brass");
      expect(resolveSealDesign({ ...valve, components: layers })).toBe(design.id);
    }
  });

  it("orders leak by construction: oil film < cork plug < metal-on-metal < sloppy fit", () => {
    const leakFor = (designId: Parameters<typeof applySealDesign>[1]) =>
      computeValveSeal({ ...valve, components: applySealDesign(valve, designId, "brass") }, materials).leakFraction;

    expect(leakFor("oil-film")).toBeLessThan(leakFor("cork-plug"));
    expect(leakFor("cork-plug")).toBeLessThan(leakFor("metal-on-metal"));
    expect(leakFor("rubber-gasket")).toBeLessThan(leakFor("metal-on-metal"));
  });
});
