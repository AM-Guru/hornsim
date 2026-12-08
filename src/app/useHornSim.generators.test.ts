import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { resolveGenerators } from "../model/generators";
import { validateDesign } from "../model/validation";
import { useHornSim } from "./useHornSim";

describe("useHornSim sound generators", () => {
  it("makes inferred generators explicit on first edit", () => {
    const { result } = renderHook(() => useHornSim());
    act(() => result.current.loadPreset("preset-trumpet"));
    const generator = result.current.design.generators![0];
    expect(generator.kind).toBe("lip-reed");
    act(() => result.current.updateGenerator(generator.id, { supplyPressurePa: 5000 }));
    expect(result.current.design.generators![0].supplyPressurePa).toBe(5000);
  });

  it("adds, retypes and removes generators and switches engine", () => {
    const { result } = renderHook(() => useHornSim());
    const before = result.current.design.generators!.length;
    act(() => result.current.addGenerator("air-jet"));
    const added = result.current.design.generators![before];
    expect(added.jet).toBeDefined();
    act(() => result.current.setGeneratorKind(added.id, "electro-driver"));
    expect(result.current.design.generators![before].driver?.program).toBe("wail");
    act(() => result.current.removeGenerator(added.id));
    expect(result.current.design.generators).toHaveLength(before);
    act(() => result.current.setSynthesisEngine("modal"));
    expect(result.current.design.synthesis?.engine).toBe("modal");
  });

  it("loads train horns with bells cut to their documented notes", () => {
    const { result } = renderHook(() => useHornSim());
    act(() => result.current.loadPreset("preset-nathan-k3la"));
    expect(result.current.design.generators).toHaveLength(3);
    expect(result.current.design.generators!.every((generator) => generator.kind === "diaphragm")).toBe(true);
    expect(validateDesign(result.current.design)).toEqual([]);
  });

  it("manages tone holes and their finger keys", () => {
    const { result } = renderHook(() => useHornSim());
    act(() => result.current.loadPreset("preset-recorder"));
    const count = result.current.design.segments[0].toneHoles!.length;
    act(() => result.current.addToneHole("seg-main"));
    expect(result.current.design.segments[0].toneHoles).toHaveLength(count + 1);
    act(() => result.current.triggerToneHoleKey("1", true));
    expect(result.current.design.segments[0].toneHoles![0].pressed).toBe(true);
    act(() => result.current.removeToneHole("seg-main", "hole-1"));
    expect(result.current.design.segments[0].toneHoles).toHaveLength(count);
  });

  it("cuts an air column to a requested pitch", () => {
    const { result } = renderHook(() => useHornSim());
    act(() => result.current.loadPreset("preset-clarinet"));
    const before = result.current.design.segments[0].lengthMeters;
    let tuned: ReturnType<typeof result.current.tuneGenerator> = null;
    act(() => {
      tuned = result.current.tuneGenerator(result.current.design.generators![0].id, 196);
    });
    expect(Math.abs(tuned!.cents)).toBeLessThan(5);
    expect(result.current.design.segments[0].lengthMeters).toBeLessThan(before);
  });

  it("re-mounts a generator whose segment was removed", () => {
    const { result } = renderHook(() => useHornSim());
    const orphaned = { ...result.current.design, generators: [{ ...result.current.design.generators![0], segmentId: "nope" }] };
    expect(validateDesign(orphaned)).toEqual([]);
    expect(resolveGenerators(orphaned)[0].segmentId).toBe(orphaned.segments[0].id);
  });
});
