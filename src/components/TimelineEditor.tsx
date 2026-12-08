import { useState } from "react";
import type {
  AcousticDesign,
  ControlCurve,
  DopplerSettings,
  SirenRotor,
  Timeline,
  TimelineKeyframe,
  TimelineTrack
} from "../model/types";
import { evaluateTimeline } from "../model/timeline";

import { applySignalPattern, signalPatternsFor, type SignalPatternId } from "../model/signalPatterns";

interface Props {
  design: AcousticDesign;
  onTimelineChange: (patch: Partial<Timeline>) => void;
  onTrackChange: (trackId: string, patch: Partial<TimelineTrack>) => void;
  onKeyframeChange: (trackId: string, keyframeId: string, patch: Partial<TimelineKeyframe>) => void;
  onAddKeyframe: (trackId: string, keyframe: TimelineKeyframe) => void;
  onSirenRotorChange: (rotorId: string, patch: Partial<SirenRotor>) => void;
  onDopplerChange: (patch: Partial<DopplerSettings>) => void;
}

const curveOptions: ControlCurve[] = ["linear", "ease-in", "ease-out", "ease-in-out", "quick-start", "soft-stop"];

export function TimelineEditor({
  design,
  onTimelineChange,
  onTrackChange,
  onKeyframeChange,
  onAddKeyframe,
  onSirenRotorChange,
  onDopplerChange
}: Props) {
  const timeline = design.timeline;
  const evaluation = evaluateTimeline(design, timeline.currentTimeSeconds);
  const firstRotorFrequency = Object.values(evaluation.sirenRotorFrequenciesHz)[0] ?? 0;
  const patterns = signalPatternsFor(design);
  const [patternId, setPatternId] = useState<SignalPatternId>("grade-crossing");
  const [patternMessage, setPatternMessage] = useState("");
  const pattern = patterns.find((candidate) => candidate.id === patternId) ?? patterns[0];

  function applyPattern() {
    const patch = pattern ? applySignalPattern(design, pattern.id) : null;
    if (!patch) return;
    onTimelineChange(patch);
    setPatternMessage(`${pattern.label} written to the timeline (${patch.durationSeconds} s). Play or export a WAV to hear it.`);
  }

  function addKeyframe(track: TimelineTrack) {
    const value = evaluation.trackValues[track.id] ?? track.keyframes.at(-1)?.value ?? 0;
    onAddKeyframe(track.id, {
      id: `kf-${track.id}-${Math.round(timeline.currentTimeSeconds * 1000)}-${track.keyframes.length + 1}`,
      timeSeconds: timeline.currentTimeSeconds,
      value,
      curve: "linear"
    });
  }

  return (
    <section className="timeline-editor" aria-label="Timeline editor">
      <header className="timeline-transport">
        <label>
          Current time seconds
          <input
            min={0}
            max={timeline.durationSeconds}
            step={0.05}
            type="number"
            value={timeline.currentTimeSeconds}
            onChange={(event) => onTimelineChange({ currentTimeSeconds: event.target.valueAsNumber })}
          />
        </label>
        <label>
          Duration seconds
          <input
            min={0.1}
            step={0.1}
            type="number"
            value={timeline.durationSeconds}
            onChange={(event) => onTimelineChange({ durationSeconds: event.target.valueAsNumber })}
          />
        </label>
        <label className="inline-control">
          <input
            checked={timeline.loop}
            type="checkbox"
            onChange={(event) => onTimelineChange({ loop: event.target.checked })}
          />
          Loop playback
        </label>
        <div className="timeline-pattern">
          <label>
            Signal pattern
            <select value={pattern?.id ?? ""} onChange={(event) => setPatternId(event.target.value as SignalPatternId)}>
              {patterns.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.label}</option>)}
            </select>
          </label>
          <button type="button" onClick={applyPattern}>Apply pattern</button>
          <p>{pattern?.description}</p>
          {patternMessage && <p role="status">{patternMessage}</p>}
        </div>
        <div className="timeline-summary" aria-live="polite">
          <span>Rotor pass frequency {firstRotorFrequency.toFixed(1)} Hz</span>
          <span>
            Doppler shifted frequency {evaluation.doppler.shiftedFrequencyHz.toFixed(1)} Hz x{evaluation.doppler.ratio.toFixed(3)}
          </span>
          <span>{evaluation.doppler.cents.toFixed(1)} cents</span>
        </div>
      </header>

      <div className="timeline-body">
        <section className="timeline-lanes" aria-label="Timeline lanes">
          {timeline.tracks.map((track) => (
            <article className="timeline-lane" key={track.id}>
              <div className="timeline-lane-header">
                <label className="inline-control">
                  <input
                    checked={track.enabled}
                    type="checkbox"
                    onChange={(event) => onTrackChange(track.id, { enabled: event.target.checked })}
                  />
                  {track.label}
                </label>
                <span>{formatTargetType(track.targetType)}</span>
                <button type="button" onClick={() => addKeyframe(track)}>
                  Add keyframe {track.label}
                </button>
              </div>
              <div className="timeline-lane-grid" aria-label={`${track.label} lane`}>
                {track.keyframes.map((keyframe, index) => (
                  <button
                    aria-label={`${track.label} keyframe ${index + 1}`}
                    className="timeline-key"
                    key={keyframe.id}
                    style={{ left: `${(keyframe.timeSeconds / Math.max(timeline.durationSeconds, 0.1)) * 100}%` }}
                    type="button"
                  />
                ))}
              </div>
              <details className="advanced-group timeline-keyframe-details">
                <summary>Edit keyframes ({track.keyframes.length})</summary>
                <div className="timeline-keyframe-table">
                {track.keyframes.map((keyframe, index) => (
                  <div className="timeline-keyframe-row" key={keyframe.id}>
                    <label>
                      {track.label} keyframe {index + 1} time
                      <input
                        min={0}
                        step={0.05}
                        type="number"
                        value={keyframe.timeSeconds}
                        onChange={(event) => onKeyframeChange(track.id, keyframe.id, { timeSeconds: event.target.valueAsNumber })}
                      />
                    </label>
                    <label>
                      {track.label} keyframe {index + 1} value
                      <input
                        step={0.01}
                        type="number"
                        value={keyframe.value}
                        onChange={(event) => onKeyframeChange(track.id, keyframe.id, { value: event.target.valueAsNumber })}
                      />
                    </label>
                    <label>
                      {track.label} keyframe {index + 1} curve
                      <select
                        value={keyframe.curve}
                        onChange={(event) => onKeyframeChange(track.id, keyframe.id, { curve: event.target.value as ControlCurve })}
                      >
                        {curveOptions.map((curve) => <option key={curve} value={curve}>{curve}</option>)}
                      </select>
                    </label>
                  </div>
                ))}
                </div>
              </details>
            </article>
          ))}
        </section>

        <section className="timeline-side" aria-label="Siren and Doppler controls">
          <section className="siren-rotors" aria-label="Siren rotor controls">
            <header>
              <h2>Siren rotors</h2>
            </header>
            {timeline.sirenRotors.length === 0 && <p>No siren rotors</p>}
            {timeline.sirenRotors.map((rotor) => (
              <article className="siren-rotor" key={rotor.id}>
                <header>
                  <h3>{rotor.label}</h3>
                  <span>Key {formatKey(rotor.keyBinding)}</span>
                </header>
                <label className="inline-control">
                  <input
                    checked={rotor.enabled}
                    type="checkbox"
                    onChange={(event) => onSirenRotorChange(rotor.id, { enabled: event.target.checked })}
                  />
                  Enabled
                </label>
                <label>
                  {rotor.label} rpm
                  <input
                    min={0}
                    step={10}
                    type="number"
                    value={rotor.rpm}
                    onChange={(event) => onSirenRotorChange(rotor.id, { rpm: event.target.valueAsNumber })}
                  />
                </label>
                <label>
                  Ports
                  <input
                    min={1}
                    step={1}
                    type="number"
                    value={rotor.ports}
                    onChange={(event) => onSirenRotorChange(rotor.id, { ports: event.target.valueAsNumber })}
                  />
                </label>
                <label>
                  Blades
                  <input
                    min={1}
                    step={1}
                    type="number"
                    value={rotor.blades}
                    onChange={(event) => onSirenRotorChange(rotor.id, { blades: event.target.valueAsNumber })}
                  />
                </label>
                <label>
                  Rotor key binding
                  <input
                    aria-keyshortcuts={formatKey(rotor.keyBinding)}
                    maxLength={1}
                    value={rotor.keyBinding}
                    onChange={(event) => onSirenRotorChange(rotor.id, { keyBinding: event.target.value.slice(-1).toUpperCase() })}
                  />
                </label>
                <label>
                  Rotor acceleration ms
                  <input
                    min={0}
                    step={10}
                    type="number"
                    value={rotor.accelerationMs}
                    onChange={(event) => onSirenRotorChange(rotor.id, { accelerationMs: event.target.valueAsNumber })}
                  />
                </label>
                <label>
                  Rotor stop ms
                  <input
                    min={0}
                    step={10}
                    type="number"
                    value={rotor.stopMs}
                    onChange={(event) => onSirenRotorChange(rotor.id, { stopMs: event.target.valueAsNumber })}
                  />
                </label>
                <label>
                  Motion curve
                  <select
                    value={rotor.motionCurve}
                    onChange={(event) => onSirenRotorChange(rotor.id, { motionCurve: event.target.value as ControlCurve })}
                  >
                    {curveOptions.map((curve) => <option key={curve} value={curve}>{curve}</option>)}
                  </select>
                </label>
              </article>
            ))}
          </section>

          <details className="advanced-group">
            <summary>Doppler preview settings</summary>
            <section className="doppler-controls" aria-label="Doppler controls">
            <header>
              <h2>Doppler</h2>
            </header>
            <label className="inline-control">
              <input
                checked={timeline.doppler.enabled}
                type="checkbox"
                onChange={(event) => onDopplerChange({ enabled: event.target.checked })}
              />
              Enable Doppler preview
            </label>
            <label>
              Reference frequency Hz
              <input
                min={1}
                step={1}
                type="number"
                value={timeline.doppler.referenceFrequencyHz}
                onChange={(event) => onDopplerChange({ referenceFrequencyHz: event.target.valueAsNumber })}
              />
            </label>
            <label>
              Source velocity m/s
              <input
                step={1}
                type="number"
                value={timeline.doppler.sourceVelocityMS}
                onChange={(event) => onDopplerChange({ sourceVelocityMS: event.target.valueAsNumber })}
              />
            </label>
            <label>
              Observer velocity m/s
              <input
                step={1}
                type="number"
                value={timeline.doppler.observerVelocityMS}
                onChange={(event) => onDopplerChange({ observerVelocityMS: event.target.valueAsNumber })}
              />
            </label>
          </section>
          </details>
        </section>
      </div>
    </section>
  );
}

function formatTargetType(targetType: TimelineTrack["targetType"]): string {
  return targetType.replaceAll("-", " ");
}

function formatKey(key: string): string {
  return key === " " ? "Space" : key;
}
