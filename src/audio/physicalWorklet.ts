// AudioWorklet host for the physical-model runtime. It runs the same
// sample-by-sample simulation the offline renderer uses, on the audio thread.
import { InstrumentRuntime, type CompiledInstrument } from "../physics/engine/runtime";

type HornMessage =
  | { type: "instrument"; instrument: CompiledInstrument }
  | { type: "gate"; group: string; on: boolean }
  | { type: "supply"; group: string; scale: number }
  | { type: "reset" };

declare const AudioWorkletProcessor: { prototype: { port: MessagePort }; new (): { port: MessagePort } };
declare function registerProcessor(name: string, processor: unknown): void;

class HornSimProcessor extends AudioWorkletProcessor {
  private runtime: InstrumentRuntime | null = null;
  private pendingGates = new Map<string, boolean>();

  constructor() {
    super();
    this.port.onmessage = (event: MessageEvent<HornMessage>) => {
      const message = event.data;
      if (message.type === "instrument") {
        if (this.runtime) {
          this.runtime.update(message.instrument);
        } else {
          this.runtime = new InstrumentRuntime(message.instrument);
          for (const [group, on] of this.pendingGates) this.runtime.setGate(group, on);
          this.pendingGates.clear();
        }
      } else if (message.type === "gate") {
        if (this.runtime) this.runtime.setGate(message.group, message.on);
        else this.pendingGates.set(message.group, message.on);
      } else if (message.type === "supply") {
        this.runtime?.setSupplyScale(message.group, message.scale);
      } else if (message.type === "reset") {
        this.runtime = null;
        this.pendingGates.clear();
      }
    };
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    const output = outputs[0];
    if (!output || output.length === 0) return true;
    const left = output[0];
    const right = output[1] ?? output[0];
    if (!this.runtime || !this.runtime.isActive()) return true;
    this.runtime.processStereo(left, right);
    return true;
  }
}

registerProcessor("hornsim-physical", HornSimProcessor);
