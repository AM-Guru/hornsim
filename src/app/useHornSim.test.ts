import { act, renderHook } from "@testing-library/react";
import { useHornSim } from "./useHornSim";

describe("useHornSim", () => {
  it("starts with a preset and simulation result", () => {
    const { result } = renderHook(() => useHornSim());

    expect(result.current.design.name).toBeTruthy();
    expect(result.current.simulation.modes.length).toBeGreaterThan(0);
  });

  it("selects a preset and reruns simulation", () => {
    const { result } = renderHook(() => useHornSim());

    act(() => result.current.loadPreset("preset-vuvuzela"));

    expect(result.current.design.id).toBe("preset-vuvuzela");
    expect(result.current.simulation.modes[0].frequencyHz).toBeGreaterThan(100);
  });

  it("updates the selected segment length", () => {
    const { result } = renderHook(() => useHornSim());

    act(() => result.current.updateSelectedSegment({ lengthMeters: 2 }));

    expect(result.current.design.segments[0].lengthMeters).toBe(2);
  });

  it("opens and closes keyboard-bound valves", () => {
    const { result } = renderHook(() => useHornSim());

    act(() => result.current.loadPreset("preset-trumpet"));
    expect(result.current.design.valves[0].openFraction).toBe(0);

    act(() => result.current.triggerValveKey("1", true));
    expect(result.current.design.valves[0]).toMatchObject({ pressed: true, openFraction: 1 });

    act(() => result.current.triggerValveKey("1", false));
    expect(result.current.design.valves[0]).toMatchObject({ pressed: false, openFraction: 0 });
  });

  it("updates gas environment and gas preset", () => {
    const { result } = renderHook(() => useHornSim());

    act(() => result.current.updateGas({ relativeHumidity: 0.8 }));
    expect(result.current.design.gas.relativeHumidity).toBe(0.8);

    act(() => result.current.loadGasPreset("gas-helium"));
    expect(result.current.design.gas.id).toBe("gas-helium");
  });

  it("updates selected segment material", () => {
    const { result } = renderHook(() => useHornSim());

    act(() => result.current.updateSelectedSegment({ materialId: "steel" }));

    expect(result.current.design.segments[0].materialId).toBe("steel");
  });

  it("adds an outlet branch and selects the new segment", () => {
    const { result } = renderHook(() => useHornSim());

    act(() => result.current.addOutletBranch());

    expect(result.current.design.nodes.filter((node) => node.role === "outlet")).toHaveLength(2);
    expect(result.current.design.segments).toHaveLength(3);
    expect(result.current.selectedSegmentId).toMatch(/^seg-branch-/);
  });

  it("exports and imports the current design JSON", () => {
    const { result } = renderHook(() => useHornSim());

    act(() => result.current.addOutletBranch());
    const exported = result.current.exportDesignJson();

    act(() => result.current.loadPreset("preset-vuvuzela"));
    act(() => result.current.importDesignJson(exported));

    expect(result.current.design.segments).toHaveLength(3);
    expect(result.current.importError).toBe("");
  });

  it("updates solver settings and exposes async run status", async () => {
    const { result } = renderHook(() => useHornSim());

    act(() => result.current.updateSolverSettings({ accuracyMode: "high" }));
    expect(result.current.design.solverSettings.accuracyMode).toBe("high");

    await act(async () => {
      await result.current.runSimulation();
    });

    expect(result.current.simulationStatus).toBe("complete");
    expect(result.current.simulation.performance.accuracyMode).toBe("high");
  });

  it("updates selected segment vector surface metadata", () => {
    const { result } = renderHook(() => useHornSim());

    act(() => result.current.updateSelectedSegmentSurface({
      dimensionality: "three-d",
      radialSegments: 12,
      interpolation: "catmull-rom",
      extrusionDepthMeters: 0.18,
      bevelRadiusMeters: 0.003,
      curveTension: 0.8
    }));

    expect(result.current.design.segments[0].surface).toMatchObject({
      dimensionality: "three-d",
      radialSegments: 12,
      interpolation: "catmull-rom",
      extrusionDepthMeters: 0.18,
      bevelRadiusMeters: 0.003,
      curveTension: 0.8
    });
  });

  it("updates airflow settings and triggers airflow keyboard state", () => {
    const { result } = renderHook(() => useHornSim());

    act(() => result.current.updateEmitter("em-main", {
      continuous: false,
      airflowKeyBinding: "a",
      attackEnvelope: [{ timeMs: 0, value: 0 }, { timeMs: 250, value: 1 }],
      releaseEnvelope: [{ timeMs: 0, value: 1 }, { timeMs: 180, value: 0 }]
    }));
    act(() => result.current.triggerEmitterKey("a", true));

    expect(result.current.design.emitters[0]).toMatchObject({
      continuous: false,
      airflowKeyBinding: "a",
      airflowPressed: true,
      attackEnvelope: [{ timeMs: 0, value: 0 }, { timeMs: 250, value: 1 }],
      releaseEnvelope: [{ timeMs: 0, value: 1 }, { timeMs: 180, value: 0 }]
    });
  });

  it("updates timeline tracks siren rotors and doppler settings", () => {
    const { result } = renderHook(() => useHornSim());
    const pressureTrackId = result.current.design.timeline.tracks[0].id;

    act(() => result.current.updateTimeline({ durationSeconds: 8, currentTimeSeconds: 1.25, loop: true }));
    act(() => result.current.addTimelineKeyframe(pressureTrackId, {
      id: "kf-test-pressure",
      timeSeconds: 1.25,
      value: 0.7,
      curve: "ease-out"
    }));
    act(() => result.current.updateTimelineKeyframe(pressureTrackId, "kf-test-pressure", { value: 0.8 }));

    expect(result.current.design.timeline).toMatchObject({ durationSeconds: 8, currentTimeSeconds: 1.25, loop: true });
    expect(result.current.design.timeline.tracks[0].keyframes).toContainEqual({
      id: "kf-test-pressure",
      timeSeconds: 1.25,
      value: 0.8,
      curve: "ease-out"
    });

    act(() => result.current.loadPreset("preset-air-raid-siren"));
    const rotorId = result.current.design.timeline.sirenRotors[0].id;
    act(() => result.current.updateSirenRotor(rotorId, { rpm: 3600, keyBinding: "S" }));
    act(() => result.current.updateDopplerSettings({ enabled: true, sourceVelocityMS: 22 }));

    expect(result.current.design.timeline.sirenRotors[0]).toMatchObject({ rpm: 3600, keyBinding: "S" });
    expect(result.current.design.timeline.doppler).toMatchObject({ enabled: true, sourceVelocityMS: 22 });
  });
});
