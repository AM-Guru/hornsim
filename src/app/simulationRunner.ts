import type { AcousticDesign } from "../model/types";
import { runAcousticSimulation, type SimulationResult } from "../physics/solver";

type WorkerFactory = () => Worker;

export function runSimulationDirect(design: AcousticDesign): Promise<SimulationResult> {
  return Promise.resolve(runAcousticSimulation({
    ...design,
    solverSettings: { ...design.solverSettings, executionMode: "direct" }
  }));
}

export function createSimulationWorker(): Worker {
  return new Worker(new URL("../workers/simulationWorker.ts", import.meta.url), { type: "module" });
}

export async function runSimulationWithWorkerFallback(
  design: AcousticDesign,
  workerFactory: WorkerFactory = createSimulationWorker
): Promise<SimulationResult> {
  try {
    return await runSimulationWorker(design, workerFactory);
  } catch {
    const fallback = await runSimulationDirect(design);
    return {
      ...fallback,
      warnings: [...fallback.warnings, "Worker simulation unavailable; ran direct solver instead."]
    };
  }
}

function runSimulationWorker(design: AcousticDesign, workerFactory: WorkerFactory): Promise<SimulationResult> {
  const worker = workerFactory();
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      worker.terminate();
      reject(new Error("Worker simulation timed out"));
    }, 15000);

    worker.onmessage = (event: MessageEvent<SimulationResult>) => {
      window.clearTimeout(timeout);
      worker.terminate();
      resolve(event.data);
    };
    worker.onerror = (event) => {
      window.clearTimeout(timeout);
      worker.terminate();
      reject(event instanceof ErrorEvent ? event.error : new Error("Worker simulation failed"));
    };
    worker.postMessage({
      ...design,
      solverSettings: { ...design.solverSettings, executionMode: "worker" }
    });
  });
}
