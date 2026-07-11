import { createStraightHornDesign } from "../model/factory";
import { computeFlowField } from "./flowField";

describe("flow field", () => {
  it("computes velocity and Reynolds stations along the path", () => {
    const field = computeFlowField(createStraightHornDesign());

    expect(field.stations.length).toBeGreaterThan(0);
    expect(field.totalLengthMeters).toBeGreaterThan(0);
    expect(field.stations.every((station) => Number.isFinite(station.velocityMS) && Number.isFinite(station.reynolds))).toBe(true);
  });

  it("flags a narrow throat driven hard as turbulent", () => {
    const design = createStraightHornDesign();
    design.segments[0].inletRadiusMeters = 0.004;
    design.segments[0].outletRadiusMeters = 0.004;
    design.emitters[0].flowRateM3S = 0.01;

    const field = computeFlowField(design);

    expect(field.peakReynolds).toBeGreaterThan(4000);
    expect(field.overallRegime).toBe("turbulent");
  });
});
