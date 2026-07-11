import type { KeyboardEvent } from "react";
import type { ControlCurve, EmbouchureSettings, Emitter, EnvelopePoint } from "../model/types";

interface Props {
  emitters: Emitter[];
  embouchure?: EmbouchureSettings;
  // Solved resonance frequencies, so the locked partial reads as a pitch.
  modeFrequenciesHz: number[];
  onUpdateEmitter: (emitterId: string, patch: Partial<Emitter>) => void;
  onTriggerEmitterKey: (key: string, pressed: boolean) => void;
  onUpdateEmbouchure: (patch: Partial<EmbouchureSettings>) => void;
  onStepEmbouchurePartial: (delta: number) => void;
}

const curveOptions: ControlCurve[] = ["linear", "ease-in", "ease-out", "ease-in-out", "quick-start", "soft-stop"];

export function EmitterControls({ emitters, embouchure, modeFrequenciesHz, onUpdateEmitter, onTriggerEmitterKey, onUpdateEmbouchure, onStepEmbouchurePartial }: Props) {
  const partialIndex = Math.min(Math.max(0, embouchure?.partialIndex ?? 1), Math.max(0, modeFrequenciesHz.length - 1));
  const lockedFrequency = modeFrequenciesHz[partialIndex];
  return (
    <section className="emitter-controls" aria-label="Emitter controls">
      <h2>Airflow</h2>
      <article className="emitter-row embouchure-row" aria-label="Embouchure controls">
        <header>
          <h3>Embouchure</h3>
          <span>Keys , and .</span>
        </header>
        <label className="inline-control">
          <input
            type="checkbox"
            checked={embouchure?.enabled ?? false}
            onChange={(event) => onUpdateEmbouchure({ enabled: event.target.checked })}
          />
          Lock lips onto one resonance (brass playing)
        </label>
        {embouchure?.enabled && (
          <div className="embouchure-partial">
            <button type="button" aria-label="Embouchure partial down" onClick={() => onStepEmbouchurePartial(-1)}>− partial</button>
            <span aria-live="polite">
              Partial {partialIndex + 1}
              {lockedFrequency ? ` · ${lockedFrequency.toFixed(1)} Hz` : ""}
            </span>
            <button type="button" aria-label="Embouchure partial up" onClick={() => onStepEmbouchurePartial(1)}>+ partial</button>
          </div>
        )}
      </article>
      {emitters.map((emitter) => {
        const keyLabel = formatKeyLabel(emitter.airflowKeyBinding);
        return (
          <article className="emitter-row" key={emitter.id}>
            <header>
              <h3>{emitter.label}</h3>
              <span>Key {keyLabel}</span>
            </header>
            <label className="inline-control">
              <input
                type="checkbox"
                checked={emitter.continuous}
                onChange={(event) => onUpdateEmitter(emitter.id, { continuous: event.target.checked })}
              />
              Continuous airflow
            </label>
            <label className="slider-control">
              <span>Pressure <strong>{emitter.pressurePa.toFixed(0)} Pa</strong></span>
              <input
                type="range"
                min="0"
                max="6000"
                step="10"
                aria-label="Emitter pressure Pa"
                value={emitter.pressurePa}
                onChange={(event) => onUpdateEmitter(emitter.id, { pressurePa: Number(event.target.value) })}
              />
            </label>
            <label className="slider-control">
              <span>Airflow <strong>{(emitter.flowRateM3S * 1000).toFixed(1)} L/s</strong></span>
              <input
                type="range"
                min="0"
                max="0.2"
                step="0.001"
                aria-label="Emitter airflow rate"
                value={emitter.flowRateM3S}
                onChange={(event) => onUpdateEmitter(emitter.id, { flowRateM3S: Number(event.target.value) })}
              />
            </label>
            <label>
              Airflow key
              <input
                aria-keyshortcuts={keyLabel}
                readOnly
                value={keyLabel}
                onKeyDown={(event) => {
                  const nextKey = keyFromKeyboardEvent(event);
                  if (!nextKey) return;
                  event.preventDefault();
                  onUpdateEmitter(emitter.id, { airflowKeyBinding: nextKey });
                }}
              />
            </label>
            <details className="advanced-group">
              <summary>Advanced (curves &amp; envelopes)</summary>
              <label>
                Acceleration curve
                <select value={emitter.accelerationCurve} onChange={(event) => onUpdateEmitter(emitter.id, { accelerationCurve: event.target.value as ControlCurve })}>
                  {curveOptions.map((curve) => <option key={curve} value={curve}>{curve}</option>)}
                </select>
              </label>
              <label>
                Stop curve
                <select value={emitter.stopCurve} onChange={(event) => onUpdateEmitter(emitter.id, { stopCurve: event.target.value as ControlCurve })}>
                  {curveOptions.map((curve) => <option key={curve} value={curve}>{curve}</option>)}
                </select>
              </label>
              <label>
                Attack envelope points
                <textarea
                  value={JSON.stringify(emitter.attackEnvelope, null, 2)}
                  onChange={(event) => {
                    const points = parseEnvelopePoints(event.target.value);
                    if (points) onUpdateEmitter(emitter.id, { attackEnvelope: points });
                  }}
                />
              </label>
              <label>
                Release envelope points
                <textarea
                  value={JSON.stringify(emitter.releaseEnvelope, null, 2)}
                  onChange={(event) => {
                    const points = parseEnvelopePoints(event.target.value);
                    if (points) onUpdateEmitter(emitter.id, { releaseEnvelope: points });
                  }}
                />
              </label>
            </details>
            <div className="emitter-actions">
              <button
                type="button"
                aria-pressed={emitter.airflowPressed}
                onPointerDown={() => onTriggerEmitterKey(emitter.airflowKeyBinding, true)}
                onPointerUp={() => onTriggerEmitterKey(emitter.airflowKeyBinding, false)}
                onPointerCancel={() => onTriggerEmitterKey(emitter.airflowKeyBinding, false)}
                onPointerLeave={() => {
                  if (emitter.airflowPressed) onTriggerEmitterKey(emitter.airflowKeyBinding, false);
                }}
                aria-keyshortcuts={keyLabel}
              >
                Airflow {keyLabel}
              </button>
            </div>
          </article>
        );
      })}
    </section>
  );
}

function formatKeyLabel(key: string): string {
  return key === " " ? "Space" : key.toUpperCase();
}

function keyFromKeyboardEvent(event: KeyboardEvent<HTMLInputElement>): string | null {
  if (event.key === "Tab") return null;
  if (event.key === " " || event.code === "Space") return " ";
  if (event.key === "Backspace" || event.key === "Delete") return " ";
  return event.key.length === 1 ? event.key : null;
}

function parseEnvelopePoints(value: string): EnvelopePoint[] | null {
  try {
    const parsed = JSON.parse(value);
    if (!Array.isArray(parsed)) return null;
    if (!parsed.every(isEnvelopePoint)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function isEnvelopePoint(value: unknown): value is EnvelopePoint {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate.timeMs === "number" && typeof candidate.value === "number";
}
