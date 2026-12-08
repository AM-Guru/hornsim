import { useState } from "react";
import type { AcousticSegment, Emitter, Material, SoundGenerator, SoundGeneratorKind, SynthesisEngine, ToneHole, ToneProgram } from "../model/types";
import { SOUND_GENERATOR_DESCRIPTIONS, SOUND_GENERATOR_KINDS, SOUND_GENERATOR_LABELS, SUPPLY_PRESSURE_RANGE, TONE_PROGRAMS } from "../model/generators";
import type { PhysicalAnalysisState } from "../app/usePhysicalAnalysis";
import { frequencyToNote, noteToFrequency } from "../physics/engine/analysis";
import type { RealWorldReference, ReferenceToneMatch } from "../physics/realWorldReferences";
import { ReferenceMatch } from "./ReferenceMatch";

interface Props {
  engine: SynthesisEngine;
  generators: SoundGenerator[];
  segments: AcousticSegment[];
  emitters: Emitter[];
  materials: Material[];
  analysis: PhysicalAnalysisState;
  audioFallback?: boolean;
  // Documented notes of the real horn this design started from, if any.
  referenceMatch?: { reference: RealWorldReference; rows: ReferenceToneMatch[] } | null;
  onSetEngine: (engine: SynthesisEngine) => void;
  onAddGenerator: (kind: SoundGeneratorKind) => void;
  onUpdateGenerator: (generatorId: string, patch: Partial<SoundGenerator>) => void;
  onSetGeneratorKind: (generatorId: string, kind: SoundGeneratorKind) => void;
  onRemoveGenerator: (generatorId: string) => void;
  onTuneGenerator: (generatorId: string, targetHz: number) => { achievedFrequencyHz: number; lengthMeters: number } | null;
  onAddToneHole: (segmentId: string) => void;
  onUpdateToneHole: (segmentId: string, holeId: string, patch: Partial<ToneHole>) => void;
  onRemoveToneHole: (segmentId: string, holeId: string) => void;
}

interface NumberFieldProps {
  label: string;
  value: number;
  // Display units per SI unit (1000 for mm from m).
  scale?: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (value: number) => void;
}

function NumberField({ label, value, scale = 1, min, max, step, onChange }: NumberFieldProps) {
  return (
    <label>
      {label}
      <input
        type="number"
        min={min}
        max={max}
        step={step ?? "any"}
        value={Number((value * scale).toPrecision(6))}
        onChange={(event) => {
          const next = Number(event.target.value);
          if (Number.isFinite(next)) onChange(next / scale);
        }}
      />
    </label>
  );
}

function formatPressure(pascals: number): string {
  return pascals >= 10_000 ? `${(pascals / 1000).toFixed(0)} kPa` : `${pascals.toFixed(0)} Pa`;
}

function formatNote(frequencyHz: number): string {
  const note = frequencyHz > 0 ? frequencyToNote(frequencyHz) : null;
  if (!note) return "no stable pitch";
  return `${note.name} ${note.cents >= 0 ? "+" : "−"}${Math.abs(note.cents).toFixed(0)}¢`;
}

function ImpedanceCurve({ frequencies, magnitude, markerHz }: { frequencies: Float32Array; magnitude: Float32Array; markerHz: number }) {
  if (frequencies.length < 2) return null;
  const width = 260;
  const height = 64;
  const maxHz = frequencies[frequencies.length - 1];
  let peak = 1e-12;
  for (const value of magnitude) peak = Math.max(peak, value);
  const points: string[] = [];
  for (let i = 0; i < frequencies.length; i += 1) {
    const db = 20 * Math.log10(Math.max(magnitude[i] / peak, 1e-3));
    points.push(`${((frequencies[i] / maxHz) * width).toFixed(1)},${((-db / 60) * height).toFixed(1)}`);
  }
  const markerX = (Math.min(markerHz, maxHz) / maxHz) * width;
  return (
    <svg className="impedance-curve" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Input impedance of the air column up to ${maxHz.toFixed(0)} hertz, with the sounding pitch marked`}>
      <polyline points={points.join(" ")} fill="none" stroke="currentColor" strokeWidth="1.2" />
      {markerHz > 0 && <line x1={markerX} x2={markerX} y1={0} y2={height} className="impedance-marker" />}
    </svg>
  );
}

export function GeneratorPanel(props: Props) {
  const { engine, generators, segments, emitters, materials, analysis } = props;
  const [newKind, setNewKind] = useState<SoundGeneratorKind>("diaphragm");
  const [tuneNotes, setTuneNotes] = useState<Record<string, string>>({});
  const [tuneMessages, setTuneMessages] = useState<Record<string, string>>({});
  const result = analysis.result;

  function tune(generator: SoundGenerator) {
    const text = (tuneNotes[generator.id] ?? "").trim();
    const numeric = Number(text);
    const targetHz = Number.isFinite(numeric) && numeric > 0 ? numeric : noteToFrequency(text);
    if (!(targetHz > 0)) {
      setTuneMessages((current) => ({ ...current, [generator.id]: "Enter a note such as A4 or a frequency in Hz." }));
      return;
    }
    const tuned = props.onTuneGenerator(generator.id, targetHz);
    setTuneMessages((current) => ({
      ...current,
      [generator.id]: tuned ? `Cut to ${(tuned.lengthMeters * 1000).toFixed(0)} mm: resonance ${tuned.achievedFrequencyHz.toFixed(1)} Hz.` : "This generator's air column could not be tuned."
    }));
  }

  return (
    <form className="solver-controls generator-panel" aria-label="Sound generators" onSubmit={(event) => event.preventDefault()}>
      <h2>Sound generators</h2>
      <label>
        Sound engine
        <select value={engine} onChange={(event) => props.onSetEngine(event.target.value as SynthesisEngine)}>
          <option value="physical">Physical model (pitch from the geometry)</option>
          <option value="modal">Modal voicing (documented chord)</option>
        </select>
      </label>
      {engine === "modal" && <p>The modal voice plays each preset's documented tones. Switch to the physical model to hear what the geometry, materials and generator actually produce.</p>}
      {engine === "physical" && props.audioFallback && <p role="status">This browser cannot run the live physical model (no AudioWorklet); playback uses the modal voice. Analysis and WAV export still use the physical model.</p>}
      {engine === "physical" && (
        <>
          <p className="generator-summary" role="status" aria-live="polite">
            {analysis.status === "error" && analysis.error}
            {analysis.status !== "error" && !result && "Solving the air column…"}
            {result && `${result.analysis.splDb.toFixed(0)} dB SPL at 1 m${analysis.status === "pending" ? " (updating…)" : ""}`}
          </p>
          {result?.warnings.map((warning) => <p key={warning} role="alert">{warning}</p>)}
          {props.referenceMatch && <ReferenceMatch reference={props.referenceMatch.reference} rows={props.referenceMatch.rows} />}
          {generators.map((generator) => {
            const report = result?.reports.find((candidate) => candidate.generatorId === generator.id);
            const voice = result?.analysis.voices.find((candidate) => candidate.generatorId === generator.id);
            const range = SUPPLY_PRESSURE_RANGE[generator.kind];
            const segment = segments.find((candidate) => candidate.id === generator.segmentId);
            const pressureDriven = generator.kind !== "electro-driver" && generator.kind !== "klaxon";
            const patch = (value: Partial<SoundGenerator>) => props.onUpdateGenerator(generator.id, value);
            return (
              <fieldset key={generator.id} className="generator-card">
                <legend>{generator.label}</legend>
                <label className="inline-control">
                  <input type="checkbox" checked={generator.enabled} onChange={(event) => patch({ enabled: event.target.checked })} />
                  Enabled
                </label>
                <label>
                  Mechanism
                  <select value={generator.kind} onChange={(event) => props.onSetGeneratorKind(generator.id, event.target.value as SoundGeneratorKind)}>
                    {SOUND_GENERATOR_KINDS.map((kind) => <option key={kind} value={kind}>{SOUND_GENERATOR_LABELS[kind]}</option>)}
                  </select>
                </label>
                <p>{SOUND_GENERATOR_DESCRIPTIONS[generator.kind]}</p>
                <label>
                  Mounted on
                  <select value={generator.segmentId} onChange={(event) => patch({ segmentId: event.target.value })}>
                    {segments.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.label}</option>)}
                  </select>
                </label>
                <label>
                  Sounded by
                  <select value={generator.emitterId ?? ""} onChange={(event) => patch({ emitterId: event.target.value || undefined })}>
                    <option value="">Any air key</option>
                    {emitters.map((emitter) => <option key={emitter.id} value={emitter.id}>{emitter.label}</option>)}
                  </select>
                </label>
                {pressureDriven && (
                  <label>
                    Supply pressure ({formatPressure(generator.supplyPressurePa)} gauge)
                    <input
                      type="range"
                      min={Math.log10(Math.max(range.min, 1))}
                      max={Math.log10(range.max)}
                      step="0.01"
                      value={Math.log10(Math.max(generator.supplyPressurePa, 1))}
                      onChange={(event) => patch({ supplyPressurePa: Math.round(10 ** Number(event.target.value)) })}
                    />
                  </label>
                )}
                {generator.kind !== "electro-driver" && (
                  <NumberField label="Flow turbulence (×)" value={generator.flowNoise} min={0} max={4} step={0.1} onChange={(value) => patch({ flowNoise: Math.max(0, value) })} />
                )}

                {generator.kind === "diaphragm" && generator.diaphragm && (
                  <>
                    <NumberField label="Diaphragm radius (mm)" value={generator.diaphragm.radiusMeters} scale={1000} min={5} step={1} onChange={(value) => patch({ diaphragm: { ...generator.diaphragm!, radiusMeters: value } })} />
                    <NumberField label="Diaphragm thickness (mm)" value={generator.diaphragm.thicknessMeters} scale={1000} min={0.05} step={0.05} onChange={(value) => patch({ diaphragm: { ...generator.diaphragm!, thicknessMeters: value } })} />
                    <label>
                      Diaphragm material
                      <select value={generator.diaphragm.materialId} onChange={(event) => patch({ diaphragm: { ...generator.diaphragm!, materialId: event.target.value } })}>
                        {materials.map((material) => <option key={material.id} value={material.id}>{material.name}</option>)}
                      </select>
                    </label>
                    <NumberField label="Nozzle radius (mm)" value={generator.diaphragm.nozzleRadiusMeters} scale={1000} min={2} step={0.5} onChange={(value) => patch({ diaphragm: { ...generator.diaphragm!, nozzleRadiusMeters: value } })} />
                    <label className="inline-control">
                      <input type="checkbox" checked={generator.diaphragm.autoTune} onChange={(event) => patch({ diaphragm: { ...generator.diaphragm!, autoTune: event.target.checked } })} />
                      Size and tension the diaphragm to suit the bell
                    </label>
                    {generator.diaphragm.autoTune && (
                      <NumberField label="Diaphragm tuning (× bell resonance)" value={generator.diaphragm.tuneRatio} min={0.3} max={2} step={0.01} onChange={(value) => patch({ diaphragm: { ...generator.diaphragm!, tuneRatio: value } })} />
                    )}
                  </>
                )}
                {generator.kind === "lip-reed" && generator.lips && (
                  <>
                    <NumberField label="Lip tension (× chosen resonance)" value={generator.lips.tensionRatio} min={0.5} max={1.5} step={0.01} onChange={(value) => patch({ lips: { ...generator.lips!, tensionRatio: value } })} />
                    <NumberField label="Free lip frequency (Hz, when the embouchure is not locked)" value={generator.lips.frequencyHz} min={20} step={1} onChange={(value) => patch({ lips: { ...generator.lips!, frequencyHz: value } })} />
                    <NumberField label="Lip rest opening (mm)" value={generator.lips.restOpeningMeters} scale={1000} min={0} step={0.05} onChange={(value) => patch({ lips: { ...generator.lips!, restOpeningMeters: value } })} />
                    <NumberField label="Lip aperture width (mm)" value={generator.lips.widthMeters} scale={1000} min={2} step={0.5} onChange={(value) => patch({ lips: { ...generator.lips!, widthMeters: value } })} />
                    <NumberField label="Lip resonance quality (Q)" value={generator.lips.quality} min={0.5} max={30} step={0.5} onChange={(value) => patch({ lips: { ...generator.lips!, quality: value } })} />
                  </>
                )}
                {generator.kind === "cane-reed" && generator.reed && (
                  <>
                    <NumberField label="Reed resonance (Hz)" value={generator.reed.resonanceHz} min={100} step={10} onChange={(value) => patch({ reed: { ...generator.reed!, resonanceHz: value } })} />
                    <NumberField label="Closing pressure (kPa)" value={generator.reed.closingPressurePa} scale={0.001} min={0.1} step={0.1} onChange={(value) => patch({ reed: { ...generator.reed!, closingPressurePa: value } })} />
                    <NumberField label="Reed tip opening (mm)" value={generator.reed.restOpeningMeters} scale={1000} min={0.05} step={0.05} onChange={(value) => patch({ reed: { ...generator.reed!, restOpeningMeters: value } })} />
                    <NumberField label="Reed width (mm)" value={generator.reed.widthMeters} scale={1000} min={2} step={0.5} onChange={(value) => patch({ reed: { ...generator.reed!, widthMeters: value } })} />
                    <NumberField label="Reed damping quality (Q)" value={generator.reed.quality} min={0.5} max={30} step={0.5} onChange={(value) => patch({ reed: { ...generator.reed!, quality: value } })} />
                  </>
                )}
                {generator.kind === "air-jet" && generator.jet && (
                  <>
                    <NumberField label="Flue slit height (mm)" value={generator.jet.flueHeightMeters} scale={1000} min={0.1} step={0.1} onChange={(value) => patch({ jet: { ...generator.jet!, flueHeightMeters: value } })} />
                    <NumberField label="Mouth width (mm)" value={generator.jet.mouthWidthMeters} scale={1000} min={1} step={1} onChange={(value) => patch({ jet: { ...generator.jet!, mouthWidthMeters: value } })} />
                    <label className="inline-control">
                      <input type="checkbox" checked={Boolean(generator.jet.autoVoice)} onChange={(event) => patch({ jet: { ...generator.jet!, autoVoice: event.target.checked } })} />
                      Voice the mouth to the pipe automatically
                    </label>
                    {!generator.jet.autoVoice && (
                      <NumberField label="Cut-up: flue to edge (mm)" value={generator.jet.cutUpMeters} scale={1000} min={0.5} step={0.5} onChange={(value) => patch({ jet: { ...generator.jet!, cutUpMeters: value } })} />
                    )}
                  </>
                )}
                {generator.kind === "siren-chopper" && generator.chopper && (
                  <>
                    <p>Rotor speed and port count are set per rotor in the Timeline tab.</p>
                    <NumberField label="Rotor radius (mm)" value={generator.chopper.rotorRadiusMeters} scale={1000} min={10} step={5} onChange={(value) => patch({ chopper: { ...generator.chopper!, rotorRadiusMeters: value } })} />
                    <NumberField label="Total port area (cm²)" value={generator.chopper.portAreaM2} scale={10000} min={0.1} step={1} onChange={(value) => patch({ chopper: { ...generator.chopper!, portAreaM2: value } })} />
                    <NumberField label="Rotor port duty (0–1)" value={generator.chopper.rotorDuty} min={0.1} max={0.9} step={0.05} onChange={(value) => patch({ chopper: { ...generator.chopper!, rotorDuty: value } })} />
                    <NumberField label="Stator port duty (0–1)" value={generator.chopper.statorDuty} min={0.1} max={0.9} step={0.05} onChange={(value) => patch({ chopper: { ...generator.chopper!, statorDuty: value } })} />
                    <NumberField label="Leak past closed ports (0–0.5)" value={generator.chopper.leakFraction} min={0} max={0.5} step={0.01} onChange={(value) => patch({ chopper: { ...generator.chopper!, leakFraction: value } })} />
                    <label className="inline-control">
                      <input type="checkbox" checked={generator.chopper.selfBlowing} onChange={(event) => patch({ chopper: { ...generator.chopper!, selfBlowing: event.target.checked } })} />
                      Rotor is its own blower (pressure follows speed²)
                    </label>
                  </>
                )}
                {generator.kind === "electro-driver" && generator.driver && (
                  <>
                    <label>
                      Tone program
                      <select value={generator.driver.program} onChange={(event) => patch({ driver: { ...generator.driver!, program: event.target.value as ToneProgram } })}>
                        {TONE_PROGRAMS.map((program) => <option key={program} value={program}>{program}</option>)}
                      </select>
                    </label>
                    <NumberField label="Low tone (Hz)" value={generator.driver.lowFrequencyHz} min={20} step={1} onChange={(value) => patch({ driver: { ...generator.driver!, lowFrequencyHz: value } })} />
                    <NumberField label="High tone (Hz)" value={generator.driver.highFrequencyHz} min={20} step={1} onChange={(value) => patch({ driver: { ...generator.driver!, highFrequencyHz: value } })} />
                    <NumberField label="Cycle rate (Hz)" value={generator.driver.cycleRateHz} min={0.02} step={0.05} onChange={(value) => patch({ driver: { ...generator.driver!, cycleRateHz: value } })} />
                    <label>
                      Amplifier waveform
                      <select value={generator.driver.waveform} onChange={(event) => patch({ driver: { ...generator.driver!, waveform: event.target.value as "sine" | "square" } })}>
                        <option value="square">Square (class-D siren amplifier)</option>
                        <option value="sine">Sine</option>
                      </select>
                    </label>
                    <NumberField label="Amplifier output (V)" value={generator.driver.amplifierVolts} min={1} step={1} onChange={(value) => patch({ driver: { ...generator.driver!, amplifierVolts: value } })} />
                    <NumberField label="Driver resonance (Hz)" value={generator.driver.resonanceHz} min={50} step={10} onChange={(value) => patch({ driver: { ...generator.driver!, resonanceHz: value } })} />
                    <NumberField label="Driver diaphragm radius (mm)" value={generator.driver.diaphragmRadiusMeters} scale={1000} min={5} step={1} onChange={(value) => patch({ driver: { ...generator.driver!, diaphragmRadiusMeters: value } })} />
                  </>
                )}
                {generator.kind === "klaxon" && generator.klaxon && (
                  <>
                    <NumberField label="Wheel teeth" value={generator.klaxon.teeth} min={2} step={1} onChange={(value) => patch({ klaxon: { ...generator.klaxon!, teeth: Math.max(2, Math.round(value)) } })} />
                    <NumberField label="Motor speed (rpm)" value={generator.klaxon.rpm} min={100} step={50} onChange={(value) => patch({ klaxon: { ...generator.klaxon!, rpm: value } })} />
                    <NumberField label="Tooth height (mm)" value={generator.klaxon.toothHeightMeters} scale={1000} min={0.05} step={0.05} onChange={(value) => patch({ klaxon: { ...generator.klaxon!, toothHeightMeters: value } })} />
                    <NumberField label="Diaphragm radius (mm)" value={generator.klaxon.diaphragmRadiusMeters} scale={1000} min={5} step={1} onChange={(value) => patch({ klaxon: { ...generator.klaxon!, diaphragmRadiusMeters: value } })} />
                    <NumberField label="Diaphragm thickness (mm)" value={generator.klaxon.diaphragmThicknessMeters} scale={1000} min={0.05} step={0.05} onChange={(value) => patch({ klaxon: { ...generator.klaxon!, diaphragmThicknessMeters: value } })} />
                    <label>
                      Diaphragm material
                      <select value={generator.klaxon.materialId} onChange={(event) => patch({ klaxon: { ...generator.klaxon!, materialId: event.target.value } })}>
                        {materials.map((material) => <option key={material.id} value={material.id}>{material.name}</option>)}
                      </select>
                    </label>
                  </>
                )}
                {generator.kind === "turbulent-jet" && generator.turbulentJet && (
                  <NumberField label="Orifice radius (mm)" value={generator.turbulentJet.orificeRadiusMeters} scale={1000} min={0.5} step={0.5} onChange={(value) => patch({ turbulentJet: { orificeRadiusMeters: value } })} />
                )}

                {report && voice && (
                  <div className="generator-readout">
                    <dl>
                      <div><dt>Sounds</dt><dd>{voice.soundingFrequencyHz > 0 && voice.clarity > 0.5 ? `${voice.soundingFrequencyHz.toFixed(1)} Hz · ${formatNote(voice.soundingFrequencyHz)}` : "noise / no stable pitch"}</dd></div>
                      <div><dt>Level</dt><dd>{voice.splDb.toFixed(0)} dB SPL at 1 m</dd></div>
                      <div><dt>Air use</dt><dd>{(voice.meanFlowM3S * 1000).toFixed(2)} L/s</dd></div>
                      <div><dt>Throat pressure</dt><dd>{formatPressure(voice.peakThroatPressurePa)} peak</dd></div>
                      <div><dt>Air-column resonances</dt><dd>{report.resonances.slice(0, 6).map((resonance) => resonance.frequencyHz.toFixed(0)).join(", ") || "none"} Hz</dd></div>
                      {report.wallModesHz.length > 0 && <div><dt>Wall modes</dt><dd>{report.wallModesHz.slice(0, 4).map((mode) => mode.toFixed(0)).join(", ")} Hz</dd></div>}
                    </dl>
                    <ImpedanceCurve frequencies={report.curveFrequenciesHz} magnitude={report.curveMagnitude} markerHz={voice.clarity > 0.5 ? voice.soundingFrequencyHz : 0} />
                  </div>
                )}

                <div className="generator-tune">
                  <label>
                    Tune {segment?.label ?? "air column"} to note or Hz
                    <input type="text" placeholder="e.g. A4 or 311" value={tuneNotes[generator.id] ?? ""} onChange={(event) => setTuneNotes((current) => ({ ...current, [generator.id]: event.target.value }))} />
                  </label>
                  <button type="button" onClick={() => tune(generator)}>Cut to pitch</button>
                  {tuneMessages[generator.id] && <p role="status">{tuneMessages[generator.id]}</p>}
                </div>

                {segment && (generator.kind === "lip-reed" || generator.kind === "cane-reed" || generator.kind === "air-jet") && (
                  <div className="tone-holes">
                    <h3>Tone holes on {segment.label}</h3>
                    {(segment.toneHoles ?? []).map((hole) => (
                      <fieldset key={hole.id} className="tone-hole">
                        <legend>{hole.label}</legend>
                        <NumberField label="Position from inlet (mm)" value={hole.positionMeters} scale={1000} min={0} step={1} onChange={(value) => props.onUpdateToneHole(segment.id, hole.id, { positionMeters: value })} />
                        <NumberField label="Hole radius (mm)" value={hole.radiusMeters} scale={1000} min={0.5} step={0.5} onChange={(value) => props.onUpdateToneHole(segment.id, hole.id, { radiusMeters: value })} />
                        <label className="inline-control">
                          <input type="checkbox" checked={hole.open} onChange={(event) => props.onUpdateToneHole(segment.id, hole.id, { open: event.target.checked })} />
                          Open at rest
                        </label>
                        <label>
                          Finger key
                          <input type="text" maxLength={1} value={hole.keyBinding} onChange={(event) => props.onUpdateToneHole(segment.id, hole.id, { keyBinding: event.target.value })} />
                        </label>
                        <button type="button" onClick={() => props.onRemoveToneHole(segment.id, hole.id)}>Remove {hole.label}</button>
                      </fieldset>
                    ))}
                    <button type="button" onClick={() => props.onAddToneHole(segment.id)}>Add tone hole</button>
                  </div>
                )}
                <button type="button" onClick={() => props.onRemoveGenerator(generator.id)}>Remove {generator.label}</button>
              </fieldset>
            );
          })}
          <div className="generator-add">
            <label>
              New generator
              <select value={newKind} onChange={(event) => setNewKind(event.target.value as SoundGeneratorKind)}>
                {SOUND_GENERATOR_KINDS.map((kind) => <option key={kind} value={kind}>{SOUND_GENERATOR_LABELS[kind]}</option>)}
              </select>
            </label>
            <button type="button" onClick={() => props.onAddGenerator(newKind)}>Add to selected component</button>
          </div>
        </>
      )}
    </form>
  );
}
