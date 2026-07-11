import type { KeyboardEvent } from "react";
import type { AcousticSegment, GrimeCharacter, Material, Valve, ValveAreaCurve, ValveKind } from "../model/types";
import {
  VALVE_SEAL_DESIGNS,
  computeValveSeal,
  isBypassValve,
  resolvePressTravelFraction,
  resolveSealDesign,
  resolveSealFit,
  resolveValveKind,
  type ValveSealDesign
} from "../model/valves";
import { GRIME_CHARACTERS, resolveGrime } from "../model/grime";

interface Props {
  valves: Valve[];
  segments: AcousticSegment[];
  materials: Material[];
  onTriggerValveKey: (key: string, pressed: boolean) => void;
  onUpdateValve: (valveId: string, patch: Partial<Valve>) => void;
  onSetValveKind: (valveId: string, kind: ValveKind) => void;
  onSetValveSealDesign: (valveId: string, sealDesign: Exclude<ValveSealDesign, "custom">) => void;
  onSetValveLayerMaterial: (valveId: string, role: "body" | "seal", materialId: string) => void;
  onAddValve: () => void;
  onRemoveValve: (valveId: string) => void;
}

const areaCurves: ValveAreaCurve[] = ["linear", "equal-percentage", "quick-opening"];

const valveKindLabels: Record<ValveKind, string> = {
  throttle: "Throttle (gates flow)",
  "piston-bypass": "Piston bypass (adds slide loop)",
  "rotary-bypass": "Rotary bypass (adds slide loop)"
};

export function ValveControls({
  valves,
  segments,
  materials,
  onTriggerValveKey,
  onUpdateValve,
  onSetValveKind,
  onSetValveSealDesign,
  onSetValveLayerMaterial,
  onAddValve,
  onRemoveValve
}: Props) {
  const totalBoreMeters = segments.reduce((sum, segment) => sum + segment.lengthMeters, 0);
  return (
    <section className="valve-controls" aria-label="Valve controls">
      <header className="panel-header">
        <h2>Valves</h2>
        <button type="button" onClick={onAddValve}>+ Add valve</button>
      </header>
      {valves.length === 0 ? (
        <p className="panel-empty">No valves yet — add one to gate airflow or splice in a slide loop.</p>
      ) : (
        <div className="valve-list">
          {valves.map((valve) => (
            <ValveRow
              key={valve.id}
              valve={valve}
              segments={segments}
              materials={materials}
              totalBoreMeters={totalBoreMeters}
              onTriggerValveKey={onTriggerValveKey}
              onUpdateValve={onUpdateValve}
              onSetValveKind={onSetValveKind}
              onSetValveSealDesign={onSetValveSealDesign}
              onSetValveLayerMaterial={onSetValveLayerMaterial}
              onRemoveValve={onRemoveValve}
            />
          ))}
        </div>
      )}
    </section>
  );
}

interface ValveRowProps {
  valve: Valve;
  segments: AcousticSegment[];
  materials: Material[];
  totalBoreMeters: number;
  onTriggerValveKey: (key: string, pressed: boolean) => void;
  onUpdateValve: (valveId: string, patch: Partial<Valve>) => void;
  onSetValveKind: (valveId: string, kind: ValveKind) => void;
  onSetValveSealDesign: (valveId: string, sealDesign: Exclude<ValveSealDesign, "custom">) => void;
  onSetValveLayerMaterial: (valveId: string, role: "body" | "seal", materialId: string) => void;
  onRemoveValve: (valveId: string) => void;
}

function ValveRow({
  valve,
  segments,
  materials,
  totalBoreMeters,
  onTriggerValveKey,
  onUpdateValve,
  onSetValveKind,
  onSetValveSealDesign,
  onSetValveLayerMaterial,
  onRemoveValve
}: ValveRowProps) {
  const openPercent = Math.round(valve.openFraction * 100);
  const travelPercent = Math.round(resolvePressTravelFraction(valve) * 100);
  const seal = computeValveSeal(valve, materials);
  const sealDesign = resolveSealDesign(valve);
  const sealFit = resolveSealFit(valve);
  const grime = resolveGrime(valve.grime);
  const bodyMaterialId = valve.components?.find((layer) => layer.role === "body")?.materialId ?? "";
  const sealMaterialId = valve.components?.find((layer) => layer.role === "seal")?.materialId ?? "";
  const keyLabel = formatKeyLabel(valve.keyBinding);
  const bypass = isBypassValve(valve) ? valve.bypass : undefined;
  const hostSegment = segments.find((segment) => segment.id === valve.segmentId);
  const patchBypass = (patch: Partial<NonNullable<Valve["bypass"]>>) => {
    if (!valve.bypass) return;
    onUpdateValve(valve.id, { bypass: { ...valve.bypass, ...patch } });
  };
  return (
    <details className="valve-row row-card" key={valve.id}>
      <summary>
        <h3>{valve.label}</h3>
        <span className="summary-stat">{bypass ? "Engaged" : "Open"} {openPercent}%</span>
        <span className="key-chip">Key {keyLabel}</span>
      </summary>
      <div className="valve-meter" aria-label={`${valve.label} open ${openPercent}%`}>
        <span style={{ width: `${openPercent}%` }} />
      </div>
      <div className="valve-stats">
        <span>{valveKindLabels[resolveValveKind(valve)]}</span>
        <span>{valve.transitionMs} ms</span>
      </div>

      <fieldset className="control-group">
        <legend>Play</legend>
        <label>
          Valve key
          <input
            aria-label={`${valve.label} key binding`}
            aria-keyshortcuts={keyLabel}
            readOnly
            value={keyLabel}
            onKeyDown={(event) => {
              const nextKey = keyFromKeyboardEvent(event);
              if (!nextKey) return;
              event.preventDefault();
              onUpdateValve(valve.id, { keyBinding: nextKey });
            }}
          />
        </label>
        <label className="slider-control">
          <span>Press travel <strong>{travelPercent}%</strong></span>
          <input
            type="range"
            min="0"
            max="1"
            step="0.05"
            aria-label={`${valve.label} press travel`}
            value={resolvePressTravelFraction(valve)}
            onChange={(event) => onUpdateValve(valve.id, { pressTravelFraction: Number(event.target.value) })}
          />
        </label>
        <label className="slider-control">
          <span>Speed <strong>{valve.transitionMs} ms</strong></span>
          <input
            type="range"
            min="10"
            max="1000"
            step="10"
            aria-label={`${valve.label} transition ms`}
            value={valve.transitionMs}
            onChange={(event) => onUpdateValve(valve.id, { transitionMs: Number(event.target.value) })}
          />
        </label>
      </fieldset>

      <fieldset className="control-group">
        <legend>Placement</legend>
        <label>
          Mounted on
          <select
            aria-label={`${valve.label} segment`}
            value={valve.segmentId}
            onChange={(event) => onUpdateValve(valve.id, { segmentId: event.target.value })}
          >
            {segments.map((segment) => <option key={segment.id} value={segment.id}>{segment.label}</option>)}
          </select>
        </label>
        {bypass && hostSegment && (
          <label className="slider-control">
            <span>Position <strong>{Math.round(bypass.positionMeters * 1000)} mm</strong> from inlet</span>
            <input
              type="range"
              min="0"
              max={hostSegment.lengthMeters}
              step={hostSegment.lengthMeters / 200}
              aria-label={`${valve.label} position meters`}
              value={Math.min(bypass.positionMeters, hostSegment.lengthMeters)}
              onChange={(event) => patchBypass({ positionMeters: Number(event.target.value) })}
            />
          </label>
        )}
      </fieldset>

      <fieldset className="control-group">
        <legend>Mechanism</legend>
        <label>
          Valve type
          <select
            aria-label={`${valve.label} valve type`}
            value={resolveValveKind(valve)}
            onChange={(event) => onSetValveKind(valve.id, event.target.value as ValveKind)}
          >
            {(Object.keys(valveKindLabels) as ValveKind[]).map((kind) => (
              <option key={kind} value={kind}>{valveKindLabels[kind]}</option>
            ))}
          </select>
        </label>
        {!bypass && (
          <label>
            Area curve
            <select
              aria-label={`${valve.label} area curve`}
              value={valve.areaCurve}
              onChange={(event) => onUpdateValve(valve.id, { areaCurve: event.target.value as ValveAreaCurve })}
            >
              {areaCurves.map((curve) => <option key={curve} value={curve}>{curve}</option>)}
            </select>
          </label>
        )}
        {bypass && (
          <>
            <MillimeterField
              label="Slide loop length"
              ariaLabel={`${valve.label} loop length mm`}
              valueMeters={bypass.loopLengthMeters}
              maxMm={2000}
              onChangeMeters={(meters) => patchBypass({ loopLengthMeters: meters })}
            />
            <MillimeterField
              label="Loop bore radius"
              ariaLabel={`${valve.label} loop radius mm`}
              valueMeters={bypass.loopRadiusMeters}
              maxMm={100}
              onChangeMeters={(meters) => patchBypass({ loopRadiusMeters: meters })}
            />
            <MillimeterField
              label="Port radius"
              ariaLabel={`${valve.label} port radius mm`}
              valueMeters={bypass.portRadiusMeters}
              maxMm={100}
              onChangeMeters={(meters) => patchBypass({ portRadiusMeters: meters })}
            />
            <MillimeterField
              label="Casing radius"
              ariaLabel={`${valve.label} casing radius mm`}
              valueMeters={bypass.casingRadiusMeters}
              maxMm={100}
              onChangeMeters={(meters) => patchBypass({ casingRadiusMeters: meters })}
            />
            <label>
              Slide loop material
              <select
                aria-label={`${valve.label} loop material`}
                value={bypass.loopMaterialId ?? ""}
                onChange={(event) => patchBypass({ loopMaterialId: event.target.value || undefined })}
              >
                <option value="">(host segment)</option>
                {materials.slice(0, 60).map((material) => <option key={material.id} value={material.id}>{material.name}</option>)}
              </select>
            </label>
            <p className="control-note">
              Pressed, this loop lowers the resonance ladder ≈ {totalBoreMeters > 0 ? (12 * Math.log2(1 + bypass.loopLengthMeters / totalBoreMeters)).toFixed(2) : "0"} semitones.
            </p>
          </>
        )}
      </fieldset>

      <fieldset className="control-group">
        <legend>Seal</legend>
        <label>
          Construction
          <select
            aria-label={`${valve.label} seal construction`}
            value={sealDesign}
            onChange={(event) => {
              const next = event.target.value as ValveSealDesign;
              if (next !== "custom") onSetValveSealDesign(valve.id, next);
            }}
          >
            {VALVE_SEAL_DESIGNS.map((design) => <option key={design.id} value={design.id}>{design.label}</option>)}
            {sealDesign === "custom" && <option value="custom">Custom layers</option>}
          </select>
        </label>
        <label>
          Body material
          <select
            aria-label={`${valve.label} body material`}
            value={bodyMaterialId}
            onChange={(event) => onSetValveLayerMaterial(valve.id, "body", event.target.value)}
          >
            <option value="">(host segment)</option>
            {materials.slice(0, 60).map((material) => <option key={material.id} value={material.id}>{material.name}</option>)}
          </select>
        </label>
        {sealDesign !== "single-piece" && (
          <label>
            Seal insert
            <select
              aria-label={`${valve.label} seal material`}
              value={sealMaterialId}
              onChange={(event) => onSetValveLayerMaterial(valve.id, "seal", event.target.value)}
            >
              <option value="">None (metal-on-metal)</option>
              {materials.slice(0, 60).map((material) => <option key={material.id} value={material.id}>{material.name}</option>)}
            </select>
          </label>
        )}
        <label className="slider-control">
          <span>Seat fit <strong>{Math.round(sealFit * 100)}%</strong> · leak {Math.round(seal.leakFraction * 100)}%</span>
          <input
            type="range"
            min="0"
            max="1"
            step="0.05"
            aria-label={`${valve.label} seal fit`}
            value={sealFit}
            onChange={(event) => onUpdateValve(valve.id, { sealFit: Number(event.target.value) })}
          />
        </label>
        <p className="control-note">{seal.description}</p>
      </fieldset>

      <fieldset className="control-group">
        <legend>Wear</legend>
        <label className="slider-control">
          <span>Grime <strong>{Math.round(grime.amount * 100)}%</strong></span>
          <input
            type="range"
            min="0"
            max="1"
            step="0.05"
            aria-label={`${valve.label} grime`}
            value={grime.amount}
            onChange={(event) => onUpdateValve(valve.id, { grime: { ...grime, amount: Number(event.target.value) } })}
          />
        </label>
        <label>
          Grime type
          <select
            aria-label={`${valve.label} grime type`}
            value={grime.character}
            onChange={(event) => onUpdateValve(valve.id, { grime: { ...grime, character: event.target.value as GrimeCharacter } })}
          >
            {GRIME_CHARACTERS.map((character) => <option key={character} value={character}>{character}</option>)}
          </select>
        </label>
      </fieldset>

      <div className="valve-actions">
        <button
          type="button"
          aria-pressed={valve.pressed}
          onPointerDown={() => onTriggerValveKey(valve.keyBinding, true)}
          onPointerUp={() => onTriggerValveKey(valve.keyBinding, false)}
          onPointerCancel={() => onTriggerValveKey(valve.keyBinding, false)}
          onPointerLeave={() => {
            if (valve.pressed) onTriggerValveKey(valve.keyBinding, false);
          }}
        >
          Hold {keyLabel}
        </button>
        <button type="button" className="danger" onClick={() => onRemoveValve(valve.id)}>Remove</button>
      </div>
    </details>
  );
}

interface MillimeterFieldProps {
  label: string;
  ariaLabel: string;
  valueMeters: number;
  maxMm: number;
  onChangeMeters: (meters: number) => void;
}

function MillimeterField({ label, ariaLabel, valueMeters, maxMm, onChangeMeters }: MillimeterFieldProps) {
  return (
    <label>
      {label} (mm)
      <input
        type="number"
        aria-label={ariaLabel}
        min="0"
        max={maxMm}
        step="1"
        value={Math.round(valueMeters * 1000)}
        onChange={(event) => onChangeMeters(Math.max(0, Number(event.target.value)) / 1000)}
      />
    </label>
  );
}

function formatKeyLabel(key: string): string {
  return key === " " ? "Space" : key.toUpperCase();
}

function keyFromKeyboardEvent(event: KeyboardEvent<HTMLInputElement>): string | null {
  if (event.key === "Tab") return null;
  if (event.key === " " || event.code === "Space") return " ";
  return event.key.length === 1 ? event.key : null;
}
