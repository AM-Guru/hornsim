import type { AcousticDesign } from "../model/types";
import { BoreKernelCache, compileDesign } from "../physics/engine/compile";
import { compileCalibrated, type CalibratedDesign } from "../physics/engine/render";

interface WorkletNodeLike {
  port: { postMessage(message: unknown): void };
  connect(destination: unknown): unknown;
}

export interface PhysicalAudioHost {
  context: {
    sampleRate: number;
    audioWorklet?: { addModule(url: string): Promise<void> };
    resume?(): unknown;
  };
  output: unknown;
}

type NodeFactory = (context: PhysicalAudioHost["context"]) => WorkletNodeLike;

const defaultNodeFactory: NodeFactory = (context) =>
  new AudioWorkletNode(context as unknown as BaseAudioContext, "hornsim-physical", { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });

async function defaultModuleUrl(): Promise<string> {
  // The dev server's worker wrapper injects client code that cannot run in an
  // AudioWorklet scope, so in development the module is loaded directly; the
  // production build bundles it as a self-contained worklet chunk.
  if (import.meta.env.DEV) return `${import.meta.env.BASE_URL}src/audio/physicalWorklet.ts`;
  return (await import("./physicalWorklet.ts?worker&url")).default;
}

// Live playback of the physical model. The design is compiled on the main
// thread (bore solve + exciter parameters) and streamed to an AudioWorklet
// that integrates it sample by sample; holding a key just opens the air.
export class PhysicalAudioEngine {
  private node: WorkletNodeLike | null = null;
  private loading: Promise<boolean> | null = null;
  private failed = false;
  private readonly cache = new BoreKernelCache();
  private levelGain: number | null = null;
  private readonly held = new Set<string>();
  private lastCalibrated: CalibratedDesign | null = null;

  constructor(
    private readonly getHost: () => PhysicalAudioHost | null,
    private readonly createNode: NodeFactory = defaultNodeFactory,
    private readonly resolveModuleUrl: () => Promise<string> = defaultModuleUrl
  ) {}

  get unavailable(): boolean {
    return this.failed;
  }

  get calibrated(): CalibratedDesign | null {
    return this.lastCalibrated;
  }

  isActive(group: string): boolean {
    return this.held.has(group);
  }

  hasActiveVoices(): boolean {
    return this.held.size > 0;
  }

  private ensure(): Promise<boolean> {
    if (this.node) return Promise.resolve(true);
    if (this.failed) return Promise.resolve(false);
    this.loading ??= (async () => {
      const host = this.getHost();
      if (!host?.context.audioWorklet) {
        this.failed = true;
        return false;
      }
      try {
        await host.context.audioWorklet.addModule(await this.resolveModuleUrl());
        const node = this.createNode(host.context);
        node.connect(host.output);
        this.node = node;
        return true;
      } catch {
        this.failed = true;
        return false;
      }
    })();
    return this.loading;
  }

  private send(design: AcousticDesign, recalibrate: boolean): void {
    const host = this.getHost();
    if (!host || !this.node) return;
    const sampleRate = host.context.sampleRate;
    if (recalibrate || this.levelGain === null) {
      const calibrated = compileCalibrated(design, { sampleRate, cache: this.cache, seconds: 0.5 });
      this.levelGain = calibrated.levelGain;
      this.lastCalibrated = calibrated;
      this.node.port.postMessage({ type: "instrument", instrument: calibrated.instrument });
      return;
    }
    const compiled = compileDesign(design, { sampleRate, cache: this.cache, levelGain: this.levelGain });
    this.node.port.postMessage({ type: "instrument", instrument: compiled.instrument });
  }

  // Open the air for a gate group (an emitter id, or "*" for every voice).
  // Resolves false when the worklet cannot run, so the caller can fall back.
  async start(group: string, design: AcousticDesign): Promise<boolean> {
    this.held.add(group);
    const ready = await this.ensure();
    if (!ready) {
      this.held.delete(group);
      return false;
    }
    this.getHost()?.context.resume?.();
    // Released again while the worklet was loading.
    if (!this.held.has(group)) return true;
    this.send(design, this.held.size === 1);
    this.node!.port.postMessage({ type: "gate", group, on: true });
    return true;
  }

  // Re-solve after an edit while sound is held: the note bends, it does not restart.
  update(design: AcousticDesign): void {
    if (!this.node || this.held.size === 0) return;
    this.send(design, false);
  }

  release(group: string): void {
    this.held.delete(group);
    this.node?.port.postMessage({ type: "gate", group, on: false });
  }
}
