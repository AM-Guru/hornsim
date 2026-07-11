import { createStraightHornDesign } from "../model/factory";
import { runAcousticSimulation, type SimulationResult } from "../physics/solver";
import { runSimulationDirect, runSimulationWithWorkerFallback } from "./simulationRunner";

describe("simulation runner", () => {
  it("runs direct simulations through the shared runner contract", async () => {
    const result = await runSimulationDirect(createStraightHornDesign());

    expect(result.modes.length).toBeGreaterThan(0);
    expect(result.performance.executionMode).toBe("direct");
  });

  it("falls back to direct simulation when worker construction fails", async () => {
    const result = await runSimulationWithWorkerFallback(createStraightHornDesign(), () => {
      throw new Error("worker unavailable");
    });

    expect(result.performance.executionMode).toBe("direct");
    expect(result.warnings).toContain("Worker simulation unavailable; ran direct solver instead.");
  });

  it("preserves hybrid backend metadata through worker execution", async () => {
    const design = createStraightHornDesign();
    design.solverSettings.backend = "fdtd-2d-hybrid";
    design.segments[0].surface.dimensionality = "two-d-axisymmetric";

    const result = await runSimulationWithWorkerFallback(design, () => createSynchronousWorker());

    expect(result.performance.executionMode).toBe("worker");
    expect(result.performance.backend).toBe("fdtd-2d-hybrid");
    expect(result.performance.gridCellCount).toBeGreaterThan(0);
  });

  it("preserves 3D mesh FEM backend metadata through worker execution", async () => {
    const design = createStraightHornDesign();
    design.solverSettings.backend = "mesh-3d-fem";
    design.segments[0].surface.dimensionality = "three-d";
    design.segments[0].surface.extrusionDepthMeters = 0.1;
    design.solverSettings.calibration = {
      enabled: true,
      measuredFirstModeHz: 80,
      datasetId: "cal-trumpet-bb",
      datasetBlend: 1
    };

    const result = await runSimulationWithWorkerFallback(design, () => createSynchronousWorker());

    expect(result.performance.executionMode).toBe("worker");
    expect(result.performance.backend).toBe("mesh-3d-fem");
    expect(result.performance.meshNodeCount).toBeGreaterThan(0);
    expect(result.performance.calibrationDatasetId).toBe("cal-trumpet-bb");
  });
});

function createSynchronousWorker(): Worker {
  const worker = {
    onmessage: null as ((event: MessageEvent<SimulationResult>) => void) | null,
    onerror: null as ((event: ErrorEvent) => void) | null,
    postMessage(design: Parameters<typeof runAcousticSimulation>[0]) {
      queueMicrotask(() => {
        worker.onmessage?.({ data: runAcousticSimulation(design) } as MessageEvent<SimulationResult>);
      });
    },
    terminate() {}
  };
  return worker as unknown as Worker;
}
