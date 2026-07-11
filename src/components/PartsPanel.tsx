import { useState, type KeyboardEvent } from "react";
import type { AcousticSegment, GrimeCharacter, Material, MechanicalPart, MechanicalPartKind } from "../model/types";
import {
  MECHANICAL_PART_KINDS,
  MECHANICAL_PART_KIND_LABELS,
  isMovingPartKind,
  isReciprocatingPartKind,
  isRotaryPartKind
} from "../model/mechanicalParts";
import { computeCavityResonanceHz, isPartEngaged } from "../physics/mechanics";
import { GRIME_CHARACTERS, resolveGrime } from "../model/grime";

interface Props {
  parts: MechanicalPart[];
  segments: AcousticSegment[];
  materials: Material[];
  speedOfSoundMS: number;
  onAddPart: (kind: MechanicalPartKind) => void;
  onUpdatePart: (partId: string, patch: Partial<MechanicalPart>) => void;
  onRemovePart: (partId: string) => void;
  onTriggerPartKey: (key: string, pressed: boolean) => void;
}

// Mount moving and flow-shaping parts inside the design: fans, turbines,
// pistons, compression chambers, whistle balls, deflectors, and cavities.
export function PartsPanel({ parts, segments, materials, speedOfSoundMS, onAddPart, onUpdatePart, onRemovePart, onTriggerPartKey }: Props) {
  const [kindToAdd, setKindToAdd] = useState<MechanicalPartKind>("fan");
  return (
    <section className="valve-controls parts-panel" aria-label="Mechanical parts">
      <header className="panel-header">
        <h2>Parts</h2>
        <label className="inline-control">
          <select aria-label="Part kind to add" value={kindToAdd} onChange={(event) => setKindToAdd(event.target.value as MechanicalPartKind)}>
            {MECHANICAL_PART_KINDS.map((kind) => <option key={kind} value={kind}>{MECHANICAL_PART_KIND_LABELS[kind]}</option>)}
          </select>
          <button type="button" onClick={() => onAddPart(kindToAdd)}>+ Add</button>
        </label>
      </header>
      {parts.length === 0 ? (
        <p>No mounted parts — add a fan, whistle ball, cavity, or deflector to the selected component.</p>
      ) : (
        <div className="valve-list">
          {parts.map((part) => (
            <PartRow
              key={part.id}
              part={part}
              segments={segments}
              materials={materials}
              speedOfSoundMS={speedOfSoundMS}
              onUpdatePart={onUpdatePart}
              onRemovePart={onRemovePart}
              onTriggerPartKey={onTriggerPartKey}
            />
          ))}
        </div>
      )}
    </section>
  );
}

interface PartRowProps {
  part: MechanicalPart;
  segments: AcousticSegment[];
  materials: Material[];
  speedOfSoundMS: number;
  onUpdatePart: (partId: string, patch: Partial<MechanicalPart>) => void;
  onRemovePart: (partId: string) => void;
  onTriggerPartKey: (key: string, pressed: boolean) => void;
}

function PartRow({ part, segments, materials, speedOfSoundMS, onUpdatePart, onRemovePart, onTriggerPartKey }: PartRowProps) {
  const grime = resolveGrime(part.grime);
  const keyLabel = part.keyBinding ? formatKeyLabel(part.keyBinding) : "—";
  const engaged = isPartEngaged(part);
  const statusText = !part.enabled
    ? "Disabled — silent."
    : !isMovingPartKind(part.kind)
      ? "Always in the airstream."
      : part.keyBinding
        ? engaged
          ? `Running — key ${formatKeyLabel(part.keyBinding)} held.`
          : `Idle — runs while key ${formatKeyLabel(part.keyBinding)} is held (clear the key to free-run).`
        : "Free-running with the airflow.";
  return (
    <details className="valve-row part-row row-card">
      <summary>
        <h3>{part.label}</h3>
        <span className={`summary-stat${engaged && part.enabled ? " running" : ""}`}>{engaged && part.enabled ? "● running" : "○ idle"}</span>
        <span className="key-chip">{MECHANICAL_PART_KIND_LABELS[part.kind]}{isMovingPartKind(part.kind) && part.keyBinding ? ` · Key ${keyLabel}` : ""}</span>
      </summary>
      <p className={`part-status${engaged && part.enabled ? " running" : ""}`}>{statusText}</p>
      <label className="inline-control">
        <input
          type="checkbox"
          checked={part.enabled}
          onChange={(event) => onUpdatePart(part.id, { enabled: event.target.checked })}
        />
        Enabled
      </label>
      <label>
        Mounted on
        <select aria-label={`${part.label} segment`} value={part.segmentId} onChange={(event) => onUpdatePart(part.id, { segmentId: event.target.value })}>
          {segments.map((segment) => <option key={segment.id} value={segment.id}>{segment.label}</option>)}
        </select>
      </label>
      <label>
        Material
        <select aria-label={`${part.label} material`} value={part.materialId} onChange={(event) => onUpdatePart(part.id, { materialId: event.target.value })}>
          {materials.slice(0, 60).map((material) => <option key={material.id} value={material.id}>{material.name}</option>)}
        </select>
      </label>

      {isRotaryPartKind(part.kind) && (
        <>
          <label>
            Blades
            <input
              type="number"
              min="1"
              step="1"
              aria-label={`${part.label} blade count`}
              value={part.bladeCount}
              onChange={(event) => onUpdatePart(part.id, { bladeCount: Number(event.target.value) })}
            />
          </label>
          <label className="slider-control">
            <span>Speed <strong>{part.rpm.toFixed(0)} rpm</strong> · pass tone {((part.rpm / 60) * Math.max(part.bladeCount, 1)).toFixed(0)} Hz</span>
            <input
              type="range"
              min="0"
              max={part.kind === "turbine" ? 30000 : 6000}
              step="50"
              aria-label={`${part.label} rpm`}
              value={part.rpm}
              onChange={(event) => onUpdatePart(part.id, { rpm: Number(event.target.value) })}
            />
          </label>
        </>
      )}

      {isReciprocatingPartKind(part.kind) && (
        <>
          <label className="slider-control">
            <span>Cycle rate <strong>{part.cycleRateHz.toFixed(1)} Hz</strong></span>
            <input
              type="range"
              min="0"
              max="30"
              step="0.5"
              aria-label={`${part.label} cycle rate`}
              value={part.cycleRateHz}
              onChange={(event) => onUpdatePart(part.id, { cycleRateHz: Number(event.target.value) })}
            />
          </label>
          <label className="slider-control">
            <span>Stroke <strong>{(part.strokeMeters * 1000).toFixed(0)} mm</strong></span>
            <input
              type="range"
              min="0.005"
              max="0.2"
              step="0.005"
              aria-label={`${part.label} stroke`}
              value={part.strokeMeters}
              onChange={(event) => onUpdatePart(part.id, { strokeMeters: Number(event.target.value) })}
            />
          </label>
        </>
      )}

      {part.kind === "ball-whistle" && (
        <>
          <label>
            Ball diameter mm
            <input
              type="number"
              min="1"
              step="0.5"
              aria-label={`${part.label} ball diameter mm`}
              value={part.ballDiameterMeters * 1000}
              onChange={(event) => onUpdatePart(part.id, { ballDiameterMeters: Number(event.target.value) / 1000 })}
            />
          </label>
          <label>
            Chamber diameter mm
            <input
              type="number"
              min="2"
              step="0.5"
              aria-label={`${part.label} chamber diameter mm`}
              value={part.chamberDiameterMeters * 1000}
              onChange={(event) => onUpdatePart(part.id, { chamberDiameterMeters: Number(event.target.value) / 1000 })}
            />
          </label>
        </>
      )}

      {part.kind === "deflector" && (
        <label className="slider-control">
          <span>Blocked <strong>{Math.round(part.blockedFraction * 100)}%</strong></span>
          <input
            type="range"
            min="0"
            max="0.95"
            step="0.05"
            aria-label={`${part.label} blocked fraction`}
            value={part.blockedFraction}
            onChange={(event) => onUpdatePart(part.id, { blockedFraction: Number(event.target.value) })}
          />
        </label>
      )}

      {part.kind === "cavity" && (
        <>
          <label>
            Cavity volume cm³
            <input
              type="number"
              min="1"
              step="1"
              aria-label={`${part.label} cavity volume cm3`}
              value={Math.round(part.cavityVolumeM3 * 1e6)}
              onChange={(event) => onUpdatePart(part.id, { cavityVolumeM3: Number(event.target.value) / 1e6 })}
            />
          </label>
          <label>
            Neck radius mm
            <input
              type="number"
              min="0.5"
              step="0.5"
              aria-label={`${part.label} neck radius mm`}
              value={part.neckRadiusMeters * 1000}
              onChange={(event) => onUpdatePart(part.id, { neckRadiusMeters: Number(event.target.value) / 1000 })}
            />
          </label>
          <label>
            Neck length mm
            <input
              type="number"
              min="1"
              step="0.5"
              aria-label={`${part.label} neck length mm`}
              value={part.neckLengthMeters * 1000}
              onChange={(event) => onUpdatePart(part.id, { neckLengthMeters: Number(event.target.value) / 1000 })}
            />
          </label>
          <p className="valve-seal-note">Helmholtz resonance ≈ {computeCavityResonanceHz(part, speedOfSoundMS).toFixed(0)} Hz</p>
        </>
      )}

      {isMovingPartKind(part.kind) && (
        <>
          <label>
            Part key (optional)
            <input
              aria-label={`${part.label} key binding`}
              aria-keyshortcuts={keyLabel}
              readOnly
              value={part.keyBinding ? keyLabel : ""}
              placeholder="Free-runs — press a key to bind"
              onKeyDown={(event) => {
                const nextKey = keyFromKeyboardEvent(event);
                if (nextKey === null) return;
                event.preventDefault();
                onUpdatePart(part.id, { keyBinding: nextKey });
              }}
            />
          </label>
          <label className="slider-control">
            <span>Spin-up <strong>{part.accelerationMs} ms</strong></span>
            <input
              type="range"
              min="0"
              max="3000"
              step="50"
              aria-label={`${part.label} spin-up ms`}
              value={part.accelerationMs}
              onChange={(event) => onUpdatePart(part.id, { accelerationMs: Number(event.target.value) })}
            />
          </label>
          <label className="slider-control">
            <span>Spin-down <strong>{part.stopMs} ms</strong></span>
            <input
              type="range"
              min="0"
              max="5000"
              step="50"
              aria-label={`${part.label} spin-down ms`}
              value={part.stopMs}
              onChange={(event) => onUpdatePart(part.id, { stopMs: Number(event.target.value) })}
            />
          </label>
        </>
      )}

      <label className="slider-control">
        <span>Grime <strong>{Math.round(grime.amount * 100)}%</strong></span>
        <input
          type="range"
          min="0"
          max="1"
          step="0.05"
          aria-label={`${part.label} grime`}
          value={grime.amount}
          onChange={(event) => onUpdatePart(part.id, { grime: { ...grime, amount: Number(event.target.value) } })}
        />
      </label>
      <label>
        Grime type
        <select
          aria-label={`${part.label} grime type`}
          value={grime.character}
          onChange={(event) => onUpdatePart(part.id, { grime: { ...grime, character: event.target.value as GrimeCharacter } })}
        >
          {GRIME_CHARACTERS.map((character) => <option key={character} value={character}>{character}</option>)}
        </select>
      </label>

      <div className="valve-actions">
        {isMovingPartKind(part.kind) && part.keyBinding && (
          <button
            type="button"
            aria-pressed={part.pressed}
            onPointerDown={() => onTriggerPartKey(part.keyBinding, true)}
            onPointerUp={() => onTriggerPartKey(part.keyBinding, false)}
            onPointerCancel={() => onTriggerPartKey(part.keyBinding, false)}
            onPointerLeave={() => {
              if (part.pressed) onTriggerPartKey(part.keyBinding, false);
            }}
          >
            Hold {keyLabel}
          </button>
        )}
        <button type="button" className="danger" onClick={() => onRemovePart(part.id)}>Remove</button>
      </div>
    </details>
  );
}

function formatKeyLabel(key: string): string {
  return key === " " ? "Space" : key.toUpperCase();
}

function keyFromKeyboardEvent(event: KeyboardEvent<HTMLInputElement>): string | null {
  if (event.key === "Tab") return null;
  if (event.key === "Backspace" || event.key === "Delete") return ""; // unbind: part free-runs
  if (event.key === " " || event.code === "Space") return " ";
  return event.key.length === 1 ? event.key : null;
}
