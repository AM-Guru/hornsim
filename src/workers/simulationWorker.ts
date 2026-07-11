import type { AcousticDesign } from "../model/types";
import { runAcousticSimulation } from "../physics/solver";

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<AcousticDesign>) => void) | null;
  postMessage: (message: unknown) => void;
};

workerScope.onmessage = (event: MessageEvent<AcousticDesign>) => {
  workerScope.postMessage(runAcousticSimulation(event.data));
};
