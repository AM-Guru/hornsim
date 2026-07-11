import { useState } from "react";
import type { AcousticDesign, DopplerSettings, SirenRotor, Timeline, TimelineKeyframe, TimelineTrack } from "../model/types";
import type { SimulationResult } from "../physics/solver";
import { deriveHornVoice } from "../audio/brass";
import { findReferenceForDesign, referenceSampleUrl } from "../audio/referenceSamples";
import { resolveScene } from "../model/scene";
import { FlowFieldVisualizer } from "./FlowFieldVisualizer";
import { SpectrumWaterfall, type SpectrumFrameSource } from "./SpectrumWaterfall";
import { TimelineEditor } from "./TimelineEditor";

type FooterTab = "timeline" | "spectrum" | "visualize" | "response" | "data";

interface Props {
  design: AcousticDesign;
  result: SimulationResult;
  getSpectrumFrame?: SpectrumFrameSource;
  onReferenceAudioPlay?: (element: HTMLAudioElement) => void;
  onTimelineChange: (patch: Partial<Timeline>) => void;
  onTimelineTrackChange: (trackId: string, patch: Partial<TimelineTrack>) => void;
  onTimelineKeyframeChange: (trackId: string, keyframeId: string, patch: Partial<TimelineKeyframe>) => void;
  onAddTimelineKeyframe: (trackId: string, keyframe: TimelineKeyframe) => void;
  onSirenRotorChange: (rotorId: string, patch: Partial<SirenRotor>) => void;
  onDopplerChange: (patch: Partial<DopplerSettings>) => void;
}

const tabs: Array<{ id: FooterTab; label: string }> = [
  { id: "timeline", label: "Timeline" },
  { id: "spectrum", label: "Spectrum" },
  { id: "visualize", label: "Visualize" },
  { id: "response", label: "Response" },
  { id: "data", label: "Data" }
];

export function Footer(props: Props) {
  const [activeTab, setActiveTab] = useState<FooterTab>("timeline");

  return (
    <section className="footer-dock" aria-label="Analysis dock">
      <div className="footer-tabs" role="tablist" aria-label="Analysis views">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            role="tab"
            type="button"
            aria-selected={activeTab === tab.id}
            id={`footer-tab-${tab.id}`}
            aria-controls={`footer-panel-${tab.id}`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div className="footer-panel" role="tabpanel" id={`footer-panel-${activeTab}`} aria-labelledby={`footer-tab-${activeTab}`}>
        {activeTab === "timeline" && (
          <TimelineEditor
            design={props.design}
            onTimelineChange={props.onTimelineChange}
            onTrackChange={props.onTimelineTrackChange}
            onKeyframeChange={props.onTimelineKeyframeChange}
            onAddKeyframe={props.onAddTimelineKeyframe}
            onSirenRotorChange={props.onSirenRotorChange}
            onDopplerChange={props.onDopplerChange}
          />
        )}
        {activeTab === "spectrum" && (
          <SpectrumWaterfall design={props.design} result={props.result} getSpectrumFrame={props.getSpectrumFrame} />
        )}
        {activeTab === "visualize" && <FlowFieldVisualizer design={props.design} />}
        {activeTab === "response" && <ResponseGraph result={props.result} design={props.design} />}
        {activeTab === "data" && <DataPanel design={props.design} result={props.result} onReferenceAudioPlay={props.onReferenceAudioPlay} />}
      </div>
    </section>
  );
}

const RESPONSE_GRID_HZ = [50, 100, 200, 500, 1000, 2000, 4000];

// The response reads like the Cross-section blueprint: a quiet grid, one lit
// curve, and direct-manipulation inspection — hover any frequency to get a
// crosshair with its magnitude and the harmonic series above it highlighted.
function ResponseGraph({ result, design }: { result: SimulationResult; design: AcousticDesign }) {
  const width = 720;
  const height = 200;
  const [hoverHz, setHoverHz] = useState<number | null>(null);
  const samples = result.frequencyResponse;
  const minHz = Math.max(samples[0]?.frequencyHz ?? 20, 20);
  const maxHz = samples[samples.length - 1]?.frequencyHz ?? 4000;
  const logSpan = Math.log(maxHz / minHz);
  // Log frequency axis: equal musical intervals get equal width, so the low
  // resonances stop cramming into the left edge.
  const hzToX = (hz: number) => (Math.log(Math.max(hz, minHz) / minHz) / logSpan) * width;
  const xToHz = (x: number) => minHz * Math.exp((x / width) * logSpan);
  const dbToY = (db: number) => height - 18 - Math.max(0, Math.min(height - 26, ((Math.max(-60, Math.min(20, db)) + 60) / 80) * (height - 26)));

  const voice = deriveHornVoice(result, design, 1);
  const maxGain = Math.max(...voice.partials.map((partial) => partial.gain), 1e-6);
  const markers = voice.partials.filter((partial) => partial.frequencyHz >= minHz && partial.frequencyHz <= maxHz);

  const magnitudeAt = (hz: number): number | null => {
    if (samples.length === 0) return null;
    let nearest = samples[0];
    for (const sample of samples) {
      if (Math.abs(Math.log(sample.frequencyHz / hz)) < Math.abs(Math.log(nearest.frequencyHz / hz))) nearest = sample;
    }
    return nearest.magnitudeDb;
  };

  const hoverHarmonics = hoverHz
    ? Array.from({ length: 12 }, (_, index) => hoverHz * (index + 1)).filter((hz) => hz <= maxHz).slice(1)
    : [];
  const hoverDb = hoverHz ? magnitudeAt(hoverHz) : null;

  const curvePoints = samples.map((sample) => `${hzToX(sample.frequencyHz)},${dbToY(sample.magnitudeDb)}`).join(" ");
  const areaPoints = `${hzToX(minHz)},${height - 18} ${curvePoints} ${hzToX(maxHz)},${height - 18}`;

  return (
    <section className="viz-panel response-graph" aria-label="Frequency response graph">
      <div className="viz-head">
        <h3>Frequency response</h3>
        <span className="viz-note">hover to inspect a frequency and its harmonic series</span>
      </div>
      <div className="response-plot">
        <svg
          className="viz-svg"
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="none"
          role="img"
          aria-label="Frequency response curve with spectrum grid"
          onMouseMove={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            const x = ((event.clientX - rect.left) / Math.max(rect.width, 1)) * width;
            setHoverHz(Math.min(maxHz, Math.max(minHz, xToHz(x))));
          }}
          onMouseLeave={() => setHoverHz(null)}
        >
          <defs>
            <linearGradient id="response-area" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="rgba(255, 110, 166, 0.22)" />
              <stop offset="100%" stopColor="rgba(255, 110, 166, 0)" />
            </linearGradient>
          </defs>
          {[0, -20, -40].map((db) => (
            <line key={`db${db}`} className="response-grid-line" x1={0} y1={dbToY(db)} x2={width} y2={dbToY(db)} />
          ))}
          {RESPONSE_GRID_HZ.filter((hz) => hz >= minHz && hz <= maxHz).map((hz) => (
            <line key={hz} className="response-grid-line" x1={hzToX(hz)} y1={0} x2={hzToX(hz)} y2={height - 18} />
          ))}
          {markers.map((partial, index) => {
            const x = hzToX(partial.frequencyHz);
            const barHeight = (partial.gain / maxGain) * (height - 44);
            return <line key={index} className="spectrum-bar" x1={x} y1={height - 18} x2={x} y2={height - 18 - barHeight} strokeWidth={1.6} />;
          })}
          <polygon points={areaPoints} fill="url(#response-area)" />
          <polyline fill="none" stroke="#ff6ea6" strokeWidth="2" points={curvePoints} />
          {hoverHz && (
            <g className="response-hover" pointerEvents="none">
              {hoverHarmonics.map((hz, index) => (
                <line key={index} className="response-harmonic" x1={hzToX(hz)} y1={0} x2={hzToX(hz)} y2={height - 18} />
              ))}
              <line className="response-crosshair" x1={hzToX(hoverHz)} y1={0} x2={hzToX(hoverHz)} y2={height - 18} />
            </g>
          )}
        </svg>
        {/* Labels live in HTML so they stay crisp — the SVG stretches to fill
            the panel, and stretched text is what made the old labels messy. */}
        {[0, -20, -40].map((db) => (
          <span key={`dbl${db}`} className="response-label response-label-db" style={{ top: `${(dbToY(db) / height) * 100}%` }}>
            {db} dB
          </span>
        ))}
        {RESPONSE_GRID_HZ.filter((hz) => hz >= minHz && hz <= maxHz).map((hz) => (
          <span key={`hzl${hz}`} className="response-label response-label-hz" style={{ left: `${(hzToX(hz) / width) * 100}%` }}>
            {hz >= 1000 ? `${hz / 1000} kHz` : `${hz}`}
          </span>
        ))}
      </div>
      <div className="blueprint-legend response-readout">
        <span><span className="bp-swatch response-swatch-curve" /> response (dB)</span>
        <span><span className="bp-swatch response-swatch-partial" /> voiced partials</span>
        {hoverHz ? (
          <span className="response-hover-readout">
            {hoverHz.toFixed(0)} Hz{hoverDb !== null ? ` · ${hoverDb.toFixed(1)} dB` : ""}
            {hoverHarmonics.length > 0 ? ` · harmonics ${hoverHarmonics.slice(0, 5).map((hz) => hz.toFixed(0)).join(", ")}${hoverHarmonics.length > 5 ? "…" : ""} Hz` : ""}
          </span>
        ) : (
          <span className="curve-hint">Move the mouse across the band to read a frequency, its magnitude, and its harmonic ladder.</span>
        )}
      </div>
    </section>
  );
}

function DataPanel({ design, result, onReferenceAudioPlay }: { design: AcousticDesign; result: SimulationResult; onReferenceAudioPlay?: (element: HTMLAudioElement) => void }) {
  const firstRotorFrequency = Object.values(result.timelinePreview.sirenRotorFrequenciesHz)[0] ?? 0;
  // The voiced tones you actually hear (documented chord / chopper, Doppler-
  // shifted by the scene), so the readout matches playback.
  const voiced = voicedTones(result, design);
  const scene = { ...design.scene };
  return (
    <section className="viz-panel data-panel" aria-label="Simulation data">
      <div className="data-grid">
        <Metric label="Voiced tone" value={voiced[0] ? `${voiced[0].toFixed(0)} Hz` : "—"} />
        <Metric label="First mode" value={result.modes[0] ? `${result.modes[0].frequencyHz.toFixed(1)} Hz` : "—"} />
        <Metric label="Atmosphere" value={design.gas.name} />
        <Metric label="Speed of sound" value={`${result.gasProperties.speedOfSoundMS.toFixed(1)} m/s`} />
        <Metric label="Gas density" value={`${result.gasProperties.densityKgM3.toFixed(3)} kg/m³`} />
        <Metric label="Backend" value={formatBackend(result.performance.backend)} />
        <Metric label="Calibration" value={`×${result.performance.calibrationFactor.toFixed(3)}`} />
        <Metric label="Mic distance" value={`${(scene.listenerDistanceMeters ?? 15).toFixed(0)} m`} />
        <Metric label="Siren pass" value={`${firstRotorFrequency.toFixed(1)} Hz`} />
        <Metric label="Source velocity" value={`${(scene.sourceVelocityMS ?? 0).toFixed(0)} m/s`} />
      </div>
      <div className="data-chord" aria-label="Chord frequencies">
        <span className="data-chord-label">Voiced chord</span>
        {voiced.map((frequency, index) => (
          <span key={index} className="data-chip">{frequency.toFixed(0)} Hz</span>
        ))}
      </div>
      <ReferencePlayer design={design} onReferenceAudioPlay={onReferenceAudioPlay} />
      <ul className="data-notes">
        {[...result.warnings, ...result.assumptions].map((message) => <li key={message}>{message}</li>)}
      </ul>
    </section>
  );
}

function ReferencePlayer({ design, onReferenceAudioPlay }: { design: AcousticDesign; onReferenceAudioPlay?: (element: HTMLAudioElement) => void }) {
  const sample = findReferenceForDesign(design);
  if (!sample) return null;
  return (
    <section className="reference-player" aria-label="Reference recording">
      <div className="reference-head">
        <strong>Compare with a real recording</strong>
        <span>Play this, then hold ▶ Play to A/B against your HornSim output — the Spectrum tab measures both through the same analyzer.</span>
      </div>
      <audio
        controls
        preload="none"
        src={referenceSampleUrl(sample)}
        aria-label={`Reference recording ${sample.displayName}`}
        onPlay={(event) => onReferenceAudioPlay?.(event.currentTarget)}
      />
      <small className="reference-attribution">
        {sample.displayName} · {sample.attribution} · {sample.license} · <a href={sample.sourceUrl} target="_blank" rel="noreferrer">source</a>
      </small>
    </section>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="data-metric">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

// The distinct fundamental tones actually voiced (chopper tones, else documented
// chord, else physical fundamentals), Doppler-shifted by the scene.
function voicedTones(result: SimulationResult, design: AcousticDesign): number[] {
  const scene = resolveScene(design.scene);
  const c = Math.max(result.gasProperties.speedOfSoundMS ?? 343, 1);
  const vSource = Math.max(-0.9 * c, Math.min(0.9 * c, scene.sourceVelocityMS));
  const ratio = c / (c - vSource);
  const rotors = (design.timeline?.sirenRotors ?? [])
    .filter((rotor) => rotor.enabled && rotor.rpm > 0)
    .map((rotor) => (rotor.rpm / 60) * Math.max(rotor.ports, rotor.blades, 1));
  const documented = design.presetMetadata?.frequencyEstimates?.map((estimate) => estimate.frequencyHz).filter((frequency) => frequency > 0) ?? [];
  const base = rotors.length > 0 ? rotors : documented.length > 0 ? documented : result.modes.slice(0, 6).map((mode) => mode.frequencyHz);
  return base.map((frequency) => frequency * ratio).sort((left, right) => left - right);
}

function formatBackend(backend: SimulationResult["performance"]["backend"]): string {
  if (backend === "fdtd-2d-hybrid") return "2D FDTD hybrid";
  if (backend === "mesh-3d-fem") return "3D mesh FEM";
  return "Webster 1D";
}
