import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  AcousticDesign,
  AcousticNode,
  AcousticSegment,
  DopplerSettings,
  Emitter,
  GasMixture,
  Material,
  MechanicalPart,
  MechanicalPartKind,
  SceneSettings,
  SirenRotor,
  SoundGenerator,
  SoundGeneratorKind,
  SynthesisEngine,
  ToneHole,
  SolverSettings,
  Timeline,
  TimelineKeyframe,
  TimelineTrack,
  EmbouchureSettings,
  Valve,
  ValveKind,
  VectorSurface
} from "../model/types";
import { voicePresetPhysically } from "../presets/voicing";
import { createSoundGenerator, getNextGeneratorIndex, resolveGenerators, withKindDefaults } from "../model/generators";
import { tuneGeneratorToFrequency, type TuningResult } from "../physics/engine/tuning";
import { applySealDesign, createDefaultBypass, createValveComponentLayer, setValvePressed, type ValveSealDesign } from "../model/valves";
import { createMechanicalPart, getNextPartIndex, resolveMechanicalParts, setPartPressed } from "../model/mechanicalParts";
import { parseDesignJson, serializeDesignJson } from "../io/designSerialization";
import {
  deleteLocalProject,
  listLocalProjects,
  loadLocalProject,
  saveLocalProject,
  type LocalProjectSummary
} from "../io/localProjects";
import { gasPresetLibrary } from "../physics/gasCatalog";
import { presetDesigns } from "../presets/presets";
import { createDefaultScene } from "../model/scene";
import { runAcousticSimulation } from "../physics/solver";
import { runSimulationDirect, runSimulationWithWorkerFallback } from "./simulationRunner";

function cloneDesign(design: AcousticDesign): AcousticDesign {
  return structuredClone(design);
}

export function useHornSim() {
  const [design, setDesign] = useState<AcousticDesign>(() => cloneDesign(voicePresetPhysically(presetDesigns[0])));
  const [selectedSegmentId, setSelectedSegmentId] = useState(design.segments[0]?.id ?? "");
  const [simulationStatus, setSimulationStatus] = useState<"idle" | "running" | "complete" | "error">("idle");
  const [simulationError, setSimulationError] = useState("");
  const [importError, setImportError] = useState("");
  const [localProjects, setLocalProjects] = useState<LocalProjectSummary[]>(() => listLocalProjects());

  // The simulation is derived from the current design, so every edit — reshaping
  // the bore, swapping a material, retuning a valve — immediately updates the
  // spectrum, response, and data views (and the audio, which re-solves on play).
  const simulation = useMemo(() => runAcousticSimulation(design), [design]);
  const selectedSegment = design.segments.find((segment) => segment.id === selectedSegmentId) ?? design.segments[0];

  function applyDesign(next: AcousticDesign) {
    setDesign(next);
    setSelectedSegmentId(next.segments[0]?.id ?? "");
    setSimulationStatus("idle");
    setSimulationError("");
    setImportError("");
  }

  function loadPreset(presetId: string) {
    const preset = presetDesigns.find((candidate) => candidate.id === presetId);
    if (!preset) return;
    applyDesign(cloneDesign(voicePresetPhysically(preset)));
  }

  function saveCurrentProject(name: string) {
    setLocalProjects(saveLocalProject(name, design, new Date().toISOString()));
  }

  function loadLocalProjectById(projectId: string) {
    const next = loadLocalProject(projectId);
    if (next) applyDesign(cloneDesign(next));
  }

  function deleteLocalProjectById(projectId: string) {
    setLocalProjects(deleteLocalProject(projectId));
  }

  function addCustomMaterial(material: Material, assignToSelected = true) {
    setDesign((current) => ({
      ...current,
      materials: [material, ...current.materials.filter((existing) => existing.id !== material.id)],
      segments: assignToSelected
        ? current.segments.map((segment) => (segment.id === selectedSegmentId ? { ...segment, materialId: material.id } : segment))
        : current.segments
    }));
  }

  function updateSegment(segmentId: string, patch: Partial<AcousticSegment>) {
    setDesign((current) => ({
      ...current,
      segments: current.segments.map((segment) =>
        segment.id === segmentId ? { ...segment, ...patch } : segment
      )
    }));
  }

  function updateSelectedSegment(patch: Partial<AcousticSegment>) {
    updateSegment(selectedSegmentId, patch);
  }

  function updateSelectedSegmentSurface(patch: Partial<VectorSurface>) {
    setDesign((current) => ({
      ...current,
      segments: current.segments.map((segment) =>
        segment.id === selectedSegmentId ? { ...segment, surface: { ...segment.surface, ...patch } } : segment
      )
    }));
  }

  function updateScene(patch: Partial<SceneSettings>) {
    setDesign((current) => ({
      ...current,
      scene: { ...createDefaultScene(), ...(current.scene ?? {}), ...patch }
    }));
  }

  function updateGas(patch: Partial<GasMixture>) {
    setDesign((current) => ({
      ...current,
      gas: { ...current.gas, ...patch }
    }));
  }

  function loadGasPreset(gasId: string) {
    const gasPreset = gasPresetLibrary.find((candidate) => candidate.id === gasId);
    if (!gasPreset) return;
    setDesign((current) => ({
      ...current,
      gas: {
        ...structuredClone(gasPreset),
        temperatureCelsius: current.gas.temperatureCelsius,
        staticPressurePa: current.gas.staticPressurePa,
        relativeHumidity: current.gas.relativeHumidity
      }
    }));
  }

  function updateSolverSettings(patch: Partial<SolverSettings>) {
    setDesign((current) => ({
      ...current,
      solverSettings: {
        ...current.solverSettings,
        ...patch,
        calibration: {
          ...current.solverSettings.calibration,
          ...(patch.calibration ?? {})
        }
      }
    }));
  }

  function updateEmitter(emitterId: string, patch: Partial<Emitter>) {
    setDesign((current) => ({
      ...current,
      emitters: current.emitters.map((emitter) => emitter.id === emitterId ? { ...emitter, ...patch } : emitter)
    }));
  }

  function updateTimeline(patch: Partial<Timeline>) {
    setDesign((current) => ({
      ...current,
      timeline: {
        ...current.timeline,
        ...patch,
        doppler: {
          ...current.timeline.doppler,
          ...(patch.doppler ?? {})
        }
      }
    }));
  }

  function updateTimelineTrack(trackId: string, patch: Partial<TimelineTrack>) {
    setDesign((current) => ({
      ...current,
      timeline: {
        ...current.timeline,
        tracks: current.timeline.tracks.map((track) => track.id === trackId ? { ...track, ...patch } : track)
      }
    }));
  }

  function updateTimelineKeyframe(trackId: string, keyframeId: string, patch: Partial<TimelineKeyframe>) {
    setDesign((current) => ({
      ...current,
      timeline: {
        ...current.timeline,
        tracks: current.timeline.tracks.map((track) => track.id === trackId
          ? {
              ...track,
              keyframes: track.keyframes
                .map((keyframe) => keyframe.id === keyframeId ? { ...keyframe, ...patch } : keyframe)
                .sort((left, right) => left.timeSeconds - right.timeSeconds)
            }
          : track)
      }
    }));
  }

  function addTimelineKeyframe(trackId: string, keyframe: TimelineKeyframe) {
    setDesign((current) => ({
      ...current,
      timeline: {
        ...current.timeline,
        tracks: current.timeline.tracks.map((track) => track.id === trackId
          ? { ...track, keyframes: [...track.keyframes, keyframe].sort((left, right) => left.timeSeconds - right.timeSeconds) }
          : track)
      }
    }));
  }

  function updateSirenRotor(rotorId: string, patch: Partial<SirenRotor>) {
    setDesign((current) => ({
      ...current,
      timeline: {
        ...current.timeline,
        sirenRotors: current.timeline.sirenRotors.map((rotor) => rotor.id === rotorId ? { ...rotor, ...patch } : rotor)
      }
    }));
  }

  function updateDopplerSettings(patch: Partial<DopplerSettings>) {
    setDesign((current) => ({
      ...current,
      timeline: {
        ...current.timeline,
        doppler: { ...current.timeline.doppler, ...patch }
      }
    }));
  }

  function addValve() {
    setDesign((current) => {
      const segment = current.segments.find((candidate) => candidate.id === selectedSegmentId) ?? current.segments[0];
      if (!segment) return current;
      const index = getNextValveIndex(current.valves);
      // A practical default valve is already a two-material component: the
      // host segment's metal for the body and a nitrile gasket for the seat.
      const { materials, gasketMaterialId } = ensureGasketMaterial(current.materials);
      const valve: Valve = {
        id: `valve-${index}`,
        label: `Valve ${index}`,
        segmentId: segment.id,
        openFraction: 0,
        travelMeters: 0.012,
        transitionMs: 90,
        keyBinding: String(((index - 1) % 9) + 1),
        areaCurve: "linear",
        pressed: false,
        kind: "throttle",
        pressTravelFraction: 1,
        components: [
          createValveComponentLayer("body", segment.materialId, index),
          createValveComponentLayer("seal", gasketMaterialId, index)
        ],
        grime: { amount: 0, character: "dust" }
      };
      return { ...current, materials, valves: [...current.valves, valve] };
    });
  }

  function updateValve(valveId: string, patch: Partial<Valve>) {
    setDesign((current) => ({
      ...current,
      valves: current.valves.map((valve) => (valve.id === valveId ? { ...valve, ...patch } : valve))
    }));
  }

  function setValveKind(valveId: string, kind: ValveKind) {
    setDesign((current) => ({
      ...current,
      valves: current.valves.map((valve) => {
        if (valve.id !== valveId) return valve;
        if (kind === "throttle") return { ...valve, kind };
        const host = current.segments.find((segment) => segment.id === valve.segmentId);
        return { ...valve, kind, bypass: valve.bypass ?? createDefaultBypass(host) };
      })
    }));
  }

  function setValveSealDesign(valveId: string, sealDesign: Exclude<ValveSealDesign, "custom">) {
    setDesign((current) => ({
      ...current,
      valves: current.valves.map((valve) => {
        if (valve.id !== valveId) return valve;
        const host = current.segments.find((segment) => segment.id === valve.segmentId) ?? current.segments[0];
        return { ...valve, components: applySealDesign(valve, sealDesign, host?.materialId ?? "brass") };
      })
    }));
  }

  function updateEmbouchure(patch: Partial<EmbouchureSettings>) {
    setDesign((current) => ({
      ...current,
      embouchure: { enabled: false, partialIndex: 1, ...(current.embouchure ?? {}), ...patch }
    }));
  }

  const stepEmbouchurePartial = useCallback((delta: number) => {
    setDesign((current) => {
      if (!current.embouchure?.enabled) return current;
      const partialIndex = Math.max(0, Math.min(23, current.embouchure.partialIndex + delta));
      if (partialIndex === current.embouchure.partialIndex) return current;
      return { ...current, embouchure: { ...current.embouchure, partialIndex } };
    });
  }, []);

  function setValveLayerMaterial(valveId: string, role: "body" | "seal", materialId: string) {
    setDesign((current) => ({
      ...current,
      valves: current.valves.map((valve) => {
        if (valve.id !== valveId) return valve;
        const layers = (valve.components ?? []).filter((layer) => layer.role !== role);
        if (!materialId) return { ...valve, components: layers };
        return { ...valve, components: [...layers, createValveComponentLayer(role, materialId, getNextValveIndex(current.valves))] };
      })
    }));
  }

  function removeValve(valveId: string) {
    setDesign((current) => ({
      ...current,
      valves: current.valves.filter((valve) => valve.id !== valveId),
      timeline: {
        ...current.timeline,
        tracks: current.timeline.tracks.filter((track) => !(track.targetType === "valve-open" && track.targetId === valveId))
      }
    }));
  }

  function addMechanicalPart(kind: MechanicalPartKind) {
    setDesign((current) => {
      const segment = current.segments.find((candidate) => candidate.id === selectedSegmentId) ?? current.segments[0];
      if (!segment) return current;
      const parts = resolveMechanicalParts(current);
      const part = createMechanicalPart(kind, segment.id, getNextPartIndex(parts, kind), segment.materialId);
      return { ...current, mechanicalParts: [...parts, part] };
    });
  }

  function updateMechanicalPart(partId: string, patch: Partial<MechanicalPart>) {
    setDesign((current) => ({
      ...current,
      mechanicalParts: resolveMechanicalParts(current).map((part) => (part.id === partId ? { ...part, ...patch } : part))
    }));
  }

  function removeMechanicalPart(partId: string) {
    setDesign((current) => ({
      ...current,
      mechanicalParts: resolveMechanicalParts(current).filter((part) => part.id !== partId),
      timeline: {
        ...current.timeline,
        tracks: current.timeline.tracks.filter((track) => !(track.targetType === "part-rate" && track.targetId === partId))
      }
    }));
  }

  function addOutletBranch() {
    const branch = createOutletBranchDesign(design, selectedSegmentId);
    if (!branch) return;
    setDesign(branch.design);
    setSelectedSegmentId(branch.selectedSegmentId);
    setImportError("");
  }

  // Generators inferred for older designs become explicit on first edit.
  function editGenerators(edit: (generators: SoundGenerator[], current: AcousticDesign) => SoundGenerator[]) {
    setDesign((current) => ({ ...current, generators: edit(resolveGenerators(current), current) }));
  }

  function addGenerator(kind: SoundGeneratorKind) {
    editGenerators((generators, current) => {
      const segmentId = selectedSegmentId && current.segments.some((segment) => segment.id === selectedSegmentId) ? selectedSegmentId : current.segments[0]?.id;
      if (!segmentId) return generators;
      const emitterId = current.emitters.find((emitter) => emitter.enabled)?.id ?? current.emitters[0]?.id;
      return [...generators, createSoundGenerator(kind, segmentId, getNextGeneratorIndex(generators), emitterId)];
    });
  }

  function updateGenerator(generatorId: string, patch: Partial<SoundGenerator>) {
    editGenerators((generators) => generators.map((generator) => (generator.id === generatorId ? withKindDefaults({ ...generator, ...patch }) : generator)));
  }

  function setGeneratorKind(generatorId: string, kind: SoundGeneratorKind) {
    editGenerators((generators) =>
      generators.map((generator) => {
        if (generator.id !== generatorId || generator.kind === kind) return generator;
        const fresh = createSoundGenerator(kind, generator.segmentId, 1, generator.emitterId);
        return { ...fresh, id: generator.id, label: generator.label, enabled: generator.enabled };
      })
    );
  }

  function removeGenerator(generatorId: string) {
    editGenerators((generators) => generators.filter((generator) => generator.id !== generatorId));
  }

  function setSynthesisEngine(engine: SynthesisEngine) {
    setDesign((current) => ({ ...current, synthesis: { ...current.synthesis, engine } }));
  }

  // Trim the generator's bell or pipe so it sounds the requested frequency.
  function tuneGenerator(generatorId: string, targetHz: number): TuningResult | null {
    const explicit = { ...design, generators: resolveGenerators(design) };
    const tuned = tuneGeneratorToFrequency(explicit, generatorId, targetHz);
    if (tuned) setDesign(tuned.design);
    return tuned;
  }

  function editToneHoles(segmentId: string, edit: (holes: ToneHole[], segment: AcousticSegment) => ToneHole[]) {
    setDesign((current) => ({
      ...current,
      segments: current.segments.map((segment) => (segment.id === segmentId ? { ...segment, toneHoles: edit(segment.toneHoles ?? [], segment) } : segment))
    }));
  }

  function addToneHole(segmentId: string) {
    editToneHoles(segmentId, (holes, segment) => {
      const index = Math.max(0, ...holes.map((hole) => Number(/(\d+)$/.exec(hole.id)?.[1] ?? 0))) + 1;
      const radius = Math.min(segment.inletRadiusMeters, segment.outletRadiusMeters) * 0.6;
      return [
        ...holes,
        { id: `hole-${index}`, label: `Hole ${index}`, positionMeters: segment.lengthMeters * Math.min(0.9, 0.4 + 0.1 * holes.length), radiusMeters: radius, chimneyMeters: 0.003, open: true, keyBinding: String(index % 10), pressed: false }
      ];
    });
  }

  function updateToneHole(segmentId: string, holeId: string, patch: Partial<ToneHole>) {
    editToneHoles(segmentId, (holes) => holes.map((hole) => (hole.id === holeId ? { ...hole, ...patch } : hole)));
  }

  function removeToneHole(segmentId: string, holeId: string) {
    editToneHoles(segmentId, (holes) => holes.filter((hole) => hole.id !== holeId));
  }

  // Tone-hole keys act like fingers: holding the key flips the hole's state.
  const triggerToneHoleKey = useCallback((key: string, pressed: boolean) => {
    setDesign((current) => {
      let changed = false;
      const segments = current.segments.map((segment) => {
        if (!segment.toneHoles?.some((hole) => hole.keyBinding === key && hole.pressed !== pressed)) return segment;
        changed = true;
        return { ...segment, toneHoles: segment.toneHoles.map((hole) => (hole.keyBinding === key ? { ...hole, pressed } : hole)) };
      });
      return changed ? { ...current, segments } : current;
    });
  }, []);

  function exportDesignJson() {
    return serializeDesignJson(design);
  }

  function importDesignJson(json: string) {
    const parsed = parseDesignJson(json);
    if (!parsed.ok) {
      setImportError(parsed.error);
      return;
    }
    applyDesign(cloneDesign(parsed.design));
  }

  const triggerValveKey = useCallback((key: string, pressed: boolean) => {
    setDesign((current) => {
      let changed = false;
      const valves = current.valves.map((valve) => {
        if (valve.keyBinding !== key) return valve;
        changed = true;
        return setValvePressed(valve, pressed);
      });
      return changed ? { ...current, valves } : current;
    });
  }, []);

  const triggerEmitterKey = useCallback((key: string, pressed: boolean) => {
    setDesign((current) => {
      let changed = false;
      const emitters = current.emitters.map((emitter) => {
        if (!matchesKey(emitter.airflowKeyBinding, key)) return emitter;
        changed = true;
        return { ...emitter, airflowPressed: pressed };
      });
      return changed ? { ...current, emitters } : current;
    });
  }, []);

  const triggerPartKey = useCallback((key: string, pressed: boolean) => {
    setDesign((current) => {
      let changed = false;
      const parts = resolveMechanicalParts(current).map((part) => {
        if (!part.keyBinding || part.keyBinding !== key) return part;
        changed = true;
        return setPartPressed(part, pressed);
      });
      return changed ? { ...current, mechanicalParts: parts } : current;
    });
  }, []);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.repeat || isTextEntryTarget(event.target)) return;
      // Lip tension: step the locked partial down/up the mode ladder.
      if (event.key === ",") stepEmbouchurePartial(-1);
      if (event.key === ".") stepEmbouchurePartial(1);
      triggerValveKey(event.key, true);
      triggerEmitterKey(event.key, true);
      triggerPartKey(event.key, true);
    }

    function handleKeyUp(event: KeyboardEvent) {
      if (isTextEntryTarget(event.target)) return;
      triggerValveKey(event.key, false);
      triggerEmitterKey(event.key, false);
      triggerPartKey(event.key, false);
    }

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
    };
  }, [stepEmbouchurePartial, triggerEmitterKey, triggerPartKey, triggerValveKey]);

  // The displayed results are already live (derived from the design). Run
  // simulation re-affirms status and exercises the worker path for heavy runs.
  async function runSimulation() {
    const nextDesign = design;
    setSimulationStatus("running");
    setSimulationError("");
    try {
      const runner = nextDesign.solverSettings.executionMode === "worker" ? runSimulationWithWorkerFallback : runSimulationDirect;
      await runner(nextDesign);
      setSimulationStatus("complete");
      return simulation;
    } catch (error) {
      setSimulationStatus("error");
      setSimulationError(error instanceof Error ? error.message : String(error));
      return simulation;
    }
  }

  return {
    design,
    selectedSegment,
    selectedSegmentId,
    simulation,
    simulationStatus,
    simulationError,
    importError,
    presets: presetDesigns,
    gasPresets: gasPresetLibrary,
    localProjects,
    setSelectedSegmentId,
    loadPreset,
    saveCurrentProject,
    loadLocalProjectById,
    deleteLocalProjectById,
    addCustomMaterial,
    updateScene,
    updateSegment,
    updateSelectedSegment,
    updateSelectedSegmentSurface,
    updateGas,
    loadGasPreset,
    updateSolverSettings,
    updateEmitter,
    updateTimeline,
    updateTimelineTrack,
    updateTimelineKeyframe,
    addTimelineKeyframe,
    updateSirenRotor,
    updateDopplerSettings,
    addOutletBranch,
    addValve,
    updateValve,
    setValveKind,
    setValveSealDesign,
    setValveLayerMaterial,
    removeValve,
    updateEmbouchure,
    stepEmbouchurePartial,
    addMechanicalPart,
    updateMechanicalPart,
    removeMechanicalPart,
    exportDesignJson,
    importDesignJson,
    triggerValveKey,
    triggerEmitterKey,
    triggerPartKey,
    addGenerator,
    updateGenerator,
    setGeneratorKind,
    removeGenerator,
    setSynthesisEngine,
    tuneGenerator,
    addToneHole,
    updateToneHole,
    removeToneHole,
    triggerToneHoleKey,
    runSimulation
  };
}

// Playing keys must not fire while the user is typing in a field.
function isTextEntryTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement || target.isContentEditable;
}

function getNextValveIndex(valves: Valve[]): number {
  const indexes = valves
    .map((valve) => /^valve-(\d+)$/.exec(valve.id)?.[1])
    .filter((value): value is string => Boolean(value))
    .map((value) => Number(value));
  return Math.max(0, ...indexes) + 1;
}

// The default gasket material for new valves; added to the design's library
// the first time a valve needs it.
function ensureGasketMaterial(materials: Material[]): { materials: Material[]; gasketMaterialId: string } {
  const existing = materials.find((material) => material.category === "rubber");
  if (existing) return { materials, gasketMaterialId: existing.id };
  const nitrile: Material = {
    id: "nitrile-rubber-gasket",
    name: "Nitrile rubber (gasket)",
    category: "rubber",
    densityKgM3: 1000,
    youngsModulusPa: 1e7,
    poissonRatio: 0.49,
    dampingLossFactor: 0.12,
    thermalConductivityWmK: 0.25
  };
  return { materials: [...materials, nitrile], gasketMaterialId: nitrile.id };
}

function matchesKey(binding: string, key: string): boolean {
  return binding === key || (binding === " " && key === "Space");
}

function createOutletBranchDesign(design: AcousticDesign, selectedSegmentId: string): { design: AcousticDesign; selectedSegmentId: string } | null {
  const selectedSegment = design.segments.find((segment) => segment.id === selectedSegmentId) ?? design.segments[0];
  if (!selectedSegment) return null;

  const fromNode = design.nodes.find((node) => node.id === selectedSegment.fromNodeId);
  const toNode = design.nodes.find((node) => node.id === selectedSegment.toNodeId);
  if (!fromNode || !toNode) return null;

  const index = getNextBranchIndex(design);
  const junctionId = `node-branch-${index}`;
  const newOutletId = `node-branch-${index}-out`;
  const branchAId = `seg-branch-${index}-a`;
  const branchBId = `seg-branch-${index}-b`;
  const midpointX = (fromNode.x + toNode.x) / 2;
  const midpointY = (fromNode.y + toNode.y) / 2;
  const midpointRadius = (selectedSegment.inletRadiusMeters + selectedSegment.outletRadiusMeters) / 2;
  const junction: AcousticNode = {
    id: junctionId,
    label: `Branch ${index}`,
    role: "junction",
    x: midpointX,
    y: midpointY
  };
  const branchOutlet: AcousticNode = {
    id: newOutletId,
    label: `Branch outlet ${index}`,
    role: "outlet",
    x: Math.min(600, toNode.x + 70),
    y: Math.min(240, toNode.y + 70)
  };
  const trunk: AcousticSegment = {
    ...selectedSegment,
    id: `seg-branch-${index}-trunk`,
    label: `Branch ${index} trunk`,
    toNodeId: junctionId,
    lengthMeters: selectedSegment.lengthMeters * 0.55,
    outletRadiusMeters: midpointRadius
  };
  const branchA: AcousticSegment = {
    ...selectedSegment,
    id: branchAId,
    label: `Branch ${index} A`,
    fromNodeId: junctionId,
    lengthMeters: selectedSegment.lengthMeters * 0.45,
    inletRadiusMeters: midpointRadius
  };
  const branchB: AcousticSegment = {
    ...selectedSegment,
    id: branchBId,
    label: `Branch ${index} B`,
    fromNodeId: junctionId,
    toNodeId: newOutletId,
    lengthMeters: selectedSegment.lengthMeters * 0.55,
    inletRadiusMeters: midpointRadius,
    outletRadiusMeters: selectedSegment.outletRadiusMeters * 0.9
  };

  return {
    design: {
      ...design,
      nodes: [...design.nodes, junction, branchOutlet],
      segments: design.segments.flatMap((segment) => segment.id === selectedSegment.id ? [trunk, branchA, branchB] : [segment]),
      valves: design.valves.map((valve) => valve.segmentId === selectedSegment.id ? { ...valve, segmentId: trunk.id } : valve)
    },
    selectedSegmentId: branchAId
  };
}

function getNextBranchIndex(design: AcousticDesign): number {
  const indexes = design.segments
    .map((segment) => /^seg-branch-(\d+)-/.exec(segment.id)?.[1])
    .filter((value): value is string => Boolean(value))
    .map((value) => Number(value));
  return Math.max(0, ...indexes) + 1;
}
