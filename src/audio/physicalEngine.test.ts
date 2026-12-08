import { describe, expect, it } from "vitest";
import { createStraightHornDesign } from "../model/factory";
import { createSoundGenerator } from "../model/generators";
import { PhysicalAudioEngine, type PhysicalAudioHost } from "./physicalEngine";

function reedPipe() {
  const design = createStraightHornDesign();
  design.segments[0] = { ...design.segments[0], lengthMeters: 0.5, inletRadiusMeters: 0.0075, outletRadiusMeters: 0.0075 };
  design.generators = [createSoundGenerator("cane-reed", "seg-main", 1, "em-main")];
  return design;
}

function fakeHost(withWorklet = true) {
  const modules: string[] = [];
  const host: PhysicalAudioHost = {
    context: { sampleRate: 48000, audioWorklet: withWorklet ? { addModule: async (url: string) => void modules.push(url) } : undefined },
    output: {}
  };
  const messages: Array<{ type: string; [key: string]: unknown }> = [];
  const connections: unknown[] = [];
  const node = { port: { postMessage: (message: unknown) => void messages.push(message as { type: string }) }, connect: (target: unknown) => void connections.push(target) };
  return { host, modules, messages, connections, node };
}

describe("PhysicalAudioEngine", () => {
  it("loads the worklet, streams a compiled instrument at the context rate and opens the gate", async () => {
    const fake = fakeHost();
    const engine = new PhysicalAudioEngine(() => fake.host, () => fake.node, async () => "worklet.js");
    expect(await engine.start("em-main", reedPipe())).toBe(true);
    expect(fake.modules).toEqual(["worklet.js"]);
    expect(fake.connections).toEqual([fake.host.output]);
    expect(fake.messages.map((message) => message.type)).toEqual(["instrument", "gate"]);
    const instrument = fake.messages[0].instrument as { sampleRate: number; voices: Array<{ gateGroup: string }> };
    expect(instrument.sampleRate).toBe(48000);
    expect(instrument.voices[0].gateGroup).toBe("em-main");
    expect(fake.messages[1]).toMatchObject({ group: "em-main", on: true });
    expect(engine.isActive("em-main")).toBe(true);
    expect(engine.calibrated?.analysis.voices[0].soundingFrequencyHz).toBeGreaterThan(100);
  });

  it("re-solves on edits while held and closes the gate on release", async () => {
    const fake = fakeHost();
    const engine = new PhysicalAudioEngine(() => fake.host, () => fake.node, async () => "worklet.js");
    const design = reedPipe();
    await engine.start("*", design);
    engine.update({ ...design, segments: [{ ...design.segments[0], lengthMeters: 0.4 }] });
    engine.release("*");
    engine.update(design);
    expect(fake.messages.map((message) => message.type)).toEqual(["instrument", "gate", "instrument", "gate"]);
    expect(fake.messages[3]).toMatchObject({ group: "*", on: false });
    expect(engine.hasActiveVoices()).toBe(false);
  });

  it("reports failure when the browser has no AudioWorklet so the caller can fall back", async () => {
    const fake = fakeHost(false);
    const engine = new PhysicalAudioEngine(() => fake.host, () => fake.node, async () => "worklet.js");
    expect(await engine.start("*", reedPipe())).toBe(false);
    expect(engine.unavailable).toBe(true);
    expect(fake.messages).toHaveLength(0);
  });
});
