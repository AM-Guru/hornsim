import { useCallback, useEffect, useRef, useState } from "react";
import { useHornSim } from "./app/useHornSim";
import { AirflowAudioEngine, createSustainedAirflowPlan } from "./audio/airflow";
import { createPreviewPlan } from "./audio/synthesis";
import { createWavBlob } from "./audio/wav";
import { runAcousticSimulation } from "./physics/solver";
import { AppShell } from "./components/AppShell";
import { AssemblyTools } from "./components/AssemblyTools";
import { AtmosphereModal } from "./components/AtmosphereModal";
import { EmitterControls } from "./components/EmitterControls";
import { Footer } from "./components/Footer";
import { Inspector } from "./components/Inspector";
import { AtmosphereIcon, ExportIcon, LibraryIcon, MaterialsIcon } from "./components/icons";
import { ListenerPanel } from "./components/ListenerPanel";
import { MaterialsModal } from "./components/MaterialsModal";
import { ObjectTree } from "./components/ObjectTree";
import { PartsPanel } from "./components/PartsPanel";
import { PlayHoldButton } from "./components/PlayHoldButton";
import { PresetsModal } from "./components/PresetsModal";
import { RailSection } from "./components/RailSection";
import { SegmentEditorModal } from "./components/SegmentEditorModal";
import { SolverControls } from "./components/SolverControls";
import { ValveControls } from "./components/ValveControls";
import { WorkArea } from "./components/WorkArea";
import { resolveMechanicalParts } from "./model/mechanicalParts";

type ActiveModal = "presets" | "atmosphere" | "materials" | null;

export default function App() {
  const hornSim = useHornSim();
  const airflowEngineRef = useRef<AirflowAudioEngine | null>(null);
  const [modal, setModal] = useState<ActiveModal>(null);
  const [editingSegmentId, setEditingSegmentId] = useState<string | null>(null);

  const selectedMaterial = hornSim.design.materials.find((material) => material.id === hornSim.selectedSegment?.materialId);
  const editingSegment = editingSegmentId ? hornSim.design.segments.find((segment) => segment.id === editingSegmentId) : undefined;

  function handleExportWav() {
    const result = runAcousticSimulation(hornSim.design);
    downloadBlob(createWavBlob(createPreviewPlan(result, hornSim.design), 44100), "hornsim-preview.wav");
  }

  const getAirflowEngine = useCallback(() => {
    const contextHost = globalThis as typeof globalThis & { webkitAudioContext?: new () => AudioContext };
    const AudioContextConstructor = contextHost.AudioContext ?? contextHost.webkitAudioContext;
    if (!AudioContextConstructor) return null;
    airflowEngineRef.current ??= new AirflowAudioEngine(() => new AudioContextConstructor());
    return airflowEngineRef.current;
  }, []);

  const handlePreviewStart = useCallback(() => {
    const airflowEngine = getAirflowEngine();
    const emitter = hornSim.design.emitters.find((candidate) => candidate.enabled) ?? hornSim.design.emitters[0];
    if (!airflowEngine || !emitter) return;
    // Solve the current design now so edits (bore shape, backend, material,
    // airflow) are reflected without requiring a manual Run.
    const result = runAcousticSimulation(hornSim.design);
    airflowEngine.start("preview", createSustainedAirflowPlan(result, hornSim.design, emitter.id));
  }, [getAirflowEngine, hornSim.design]);

  const handlePreviewStop = useCallback(() => {
    getAirflowEngine()?.release("preview");
  }, [getAirflowEngine]);

  // While a voice is sounding, feed every design change (valve keys, part
  // throttles, grime, bore edits) back into it: the already-derived live
  // simulation becomes a fresh plan and the engine glides to it mid-note.
  useEffect(() => {
    const airflowEngine = airflowEngineRef.current;
    if (!airflowEngine) return;
    const emitter = hornSim.design.emitters.find((candidate) => candidate.enabled) ?? hornSim.design.emitters[0];
    if (!emitter) return;
    if (airflowEngine.isActive("preview")) {
      airflowEngine.update("preview", createSustainedAirflowPlan(hornSim.simulation, hornSim.design, emitter.id));
    }
    for (const candidate of hornSim.design.emitters) {
      if (airflowEngine.isActive(candidate.id)) {
        airflowEngine.update(candidate.id, createSustainedAirflowPlan(hornSim.simulation, hornSim.design, candidate.id));
      }
    }
  }, [hornSim.simulation, hornSim.design]);

  const handleTriggerEmitterKey = useCallback((key: string, pressed: boolean) => {
    hornSim.triggerEmitterKey(key, pressed);
    const emitter = hornSim.design.emitters.find((candidate) => matchesEmitterKey(candidate.airflowKeyBinding, key));
    const airflowEngine = getAirflowEngine();
    if (!emitter || !airflowEngine) return;
    if (pressed) {
      const result = runAcousticSimulation(hornSim.design);
      airflowEngine.start(emitter.id, createSustainedAirflowPlan(result, hornSim.design, emitter.id));
      return;
    }
    airflowEngine.release(emitter.id);
  }, [getAirflowEngine, hornSim]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.repeat || isTextEntryTarget(event.target)) return;
      if (hornSim.design.emitters.some((emitter) => matchesEmitterKey(emitter.airflowKeyBinding, event.key))) {
        handleTriggerEmitterKey(event.key, true);
      }
    }

    function handleKeyUp(event: KeyboardEvent) {
      if (isTextEntryTarget(event.target)) return;
      if (hornSim.design.emitters.some((emitter) => matchesEmitterKey(emitter.airflowKeyBinding, event.key))) {
        handleTriggerEmitterKey(event.key, false);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
    };
  }, [handleTriggerEmitterKey, hornSim.design.emitters]);

  return (
    <>
      <AppShell
        toolbar={
          <>
            <button type="button" className="toolbar-button" onClick={() => setModal("presets")}><LibraryIcon /> Presets</button>
            <button type="button" className="toolbar-button" onClick={() => setModal("atmosphere")}><AtmosphereIcon /> Atmosphere</button>
            <button type="button" className="toolbar-button" onClick={() => setModal("materials")}><MaterialsIcon /> Materials</button>
            <span className="toolbar-divider" aria-hidden="true" />
            <PlayHoldButton onPlayStart={handlePreviewStart} onPlayStop={handlePreviewStop} />
            <button type="button" className="toolbar-button" onClick={handleExportWav}><ExportIcon /> Export WAV</button>
          </>
        }
        objectTree={
          <div className="left-rail">
            <ObjectTree
              design={hornSim.design}
              selectedSegmentId={hornSim.selectedSegmentId}
              onSelectSegment={hornSim.setSelectedSegmentId}
            />
            <RailSection title="Assembly">
              <AssemblyTools onAddOutletBranch={hornSim.addOutletBranch} />
            </RailSection>
          </div>
        }
        canvas={
          <WorkArea
            design={hornSim.design}
            selectedSegment={hornSim.selectedSegment}
            selectedSegmentId={hornSim.selectedSegmentId}
            onSelectSegment={hornSim.setSelectedSegmentId}
            onSurfaceChange={hornSim.updateSelectedSegmentSurface}
            onEditSegment={(segmentId) => {
              hornSim.setSelectedSegmentId(segmentId);
              setEditingSegmentId(segmentId);
            }}
          />
        }
        inspector={
          <>
            <RailSection title="Player & airflow">
              <EmitterControls
                emitters={hornSim.design.emitters}
                embouchure={hornSim.design.embouchure}
                modeFrequenciesHz={hornSim.simulation.modes.map((mode) => mode.frequencyHz)}
                onUpdateEmitter={hornSim.updateEmitter}
                onTriggerEmitterKey={handleTriggerEmitterKey}
                onUpdateEmbouchure={hornSim.updateEmbouchure}
                onStepEmbouchurePartial={hornSim.stepEmbouchurePartial}
              />
            </RailSection>
            <RailSection title="Valves">
              <ValveControls
                valves={hornSim.design.valves}
                segments={hornSim.design.segments}
                materials={hornSim.design.materials}
                onTriggerValveKey={hornSim.triggerValveKey}
                onUpdateValve={hornSim.updateValve}
                onSetValveKind={hornSim.setValveKind}
                onSetValveSealDesign={hornSim.setValveSealDesign}
                onSetValveLayerMaterial={hornSim.setValveLayerMaterial}
                onAddValve={hornSim.addValve}
                onRemoveValve={hornSim.removeValve}
              />
            </RailSection>
            <RailSection title="Mechanical parts">
              <PartsPanel
                parts={resolveMechanicalParts(hornSim.design)}
                segments={hornSim.design.segments}
                materials={hornSim.design.materials}
                speedOfSoundMS={hornSim.simulation.gasProperties.speedOfSoundMS}
                onAddPart={hornSim.addMechanicalPart}
                onUpdatePart={hornSim.updateMechanicalPart}
                onRemovePart={hornSim.removeMechanicalPart}
                onTriggerPartKey={hornSim.triggerPartKey}
              />
            </RailSection>
            <RailSection title="Component inspector">
              <Inspector
                segment={hornSim.selectedSegment}
                materialName={selectedMaterial?.name ?? hornSim.selectedSegment?.materialId ?? "—"}
                onChange={hornSim.updateSelectedSegment}
                onSurfaceChange={hornSim.updateSelectedSegmentSurface}
                onOpenMaterials={() => setModal("materials")}
              />
            </RailSection>
            <RailSection title="Listener & scene">
              <ListenerPanel scene={hornSim.design.scene} onChange={hornSim.updateScene} />
            </RailSection>
            <RailSection title="Solver">
              <SolverControls
                settings={hornSim.design.solverSettings}
                status={hornSim.simulationStatus}
                error={hornSim.simulationError}
                onChange={hornSim.updateSolverSettings}
                onRun={hornSim.runSimulation}
              />
            </RailSection>
          </>
        }
        footer={
          <Footer
            design={hornSim.design}
            result={hornSim.simulation}
            getSpectrumFrame={(target) => airflowEngineRef.current?.getSpectrumFrame(target) ?? null}
            onReferenceAudioPlay={(element) => getAirflowEngine()?.attachMediaElement(element)}
            onTimelineChange={hornSim.updateTimeline}
            onTimelineTrackChange={hornSim.updateTimelineTrack}
            onTimelineKeyframeChange={hornSim.updateTimelineKeyframe}
            onAddTimelineKeyframe={hornSim.addTimelineKeyframe}
            onSirenRotorChange={hornSim.updateSirenRotor}
            onDopplerChange={hornSim.updateDopplerSettings}
          />
        }
      />

      {modal === "presets" && (
        <PresetsModal
          presets={hornSim.presets}
          localProjects={hornSim.localProjects}
          activeDesignId={hornSim.design.id}
          activeDesignName={hornSim.design.name}
          designJson={hornSim.exportDesignJson()}
          importError={hornSim.importError}
          onLoadPreset={hornSim.loadPreset}
          onLoadLocalProject={hornSim.loadLocalProjectById}
          onDeleteLocalProject={hornSim.deleteLocalProjectById}
          onSaveProject={hornSim.saveCurrentProject}
          onImportJson={hornSim.importDesignJson}
          onClose={() => setModal(null)}
        />
      )}
      {modal === "atmosphere" && (
        <AtmosphereModal gas={hornSim.design.gas} onGasChange={hornSim.updateGas} onClose={() => setModal(null)} />
      )}
      {modal === "materials" && (
        <MaterialsModal
          materials={hornSim.design.materials}
          currentMaterialId={hornSim.selectedSegment?.materialId ?? ""}
          selectedSegmentLabel={hornSim.selectedSegment?.label ?? "component"}
          onAssignMaterial={(materialId) => hornSim.updateSelectedSegment({ materialId })}
          onAddCustomMaterial={hornSim.addCustomMaterial}
          onClose={() => setModal(null)}
        />
      )}
      {editingSegment && (
        <SegmentEditorModal
          segment={editingSegment}
          materials={hornSim.design.materials}
          onChange={(patch) => hornSim.updateSegment(editingSegment.id, patch)}
          onSurfaceChange={hornSim.updateSelectedSegmentSurface}
          onOpenMaterials={() => { setEditingSegmentId(null); setModal("materials"); }}
          onClose={() => setEditingSegmentId(null)}
        />
      )}
    </>
  );
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function matchesEmitterKey(binding: string, key: string): boolean {
  return binding === key || (binding === " " && key === "Space");
}

function isTextEntryTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement || target.isContentEditable;
}
