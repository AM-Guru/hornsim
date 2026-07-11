import type { SceneSettings } from "../model/types";
import { createDefaultScene } from "../model/scene";

interface Props {
  scene: SceneSettings | undefined;
  onChange: (patch: Partial<SceneSettings>) => void;
}

// The microphone/listener in the space: distance, direction, wind, and source
// motion. These shape how the modeled source actually sounds once placed.
export function ListenerPanel({ scene, onChange }: Props) {
  const value = { ...createDefaultScene(), ...(scene ?? {}) };
  return (
    <section className="listener-panel" aria-label="Listener and scene">
      <h2>Listener &amp; scene</h2>
      <label className="slider-control">
        <span>Mic distance <strong>{value.listenerDistanceMeters.toFixed(0)} m</strong></span>
        <input type="range" min="1" max="200" step="1" aria-label="Listener distance m" value={value.listenerDistanceMeters} onChange={(event) => onChange({ listenerDistanceMeters: Number(event.target.value) })} />
      </label>
      <label className="slider-control">
        <span>Mic azimuth <strong>{value.listenerAzimuthDeg.toFixed(0)}°</strong></span>
        <input type="range" min="-90" max="90" step="1" aria-label="Listener azimuth degrees" value={value.listenerAzimuthDeg} onChange={(event) => onChange({ listenerAzimuthDeg: Number(event.target.value) })} />
      </label>
      <label className="slider-control">
        <span>Wind speed <strong>{value.windSpeedMS.toFixed(1)} m/s</strong></span>
        <input type="range" min="0" max="25" step="0.5" aria-label="Wind speed m/s" value={value.windSpeedMS} onChange={(event) => onChange({ windSpeedMS: Number(event.target.value) })} />
      </label>
      <label className="slider-control">
        <span>Wind gustiness <strong>{(value.windGustiness * 100).toFixed(0)}%</strong></span>
        <input type="range" min="0" max="1" step="0.05" aria-label="Wind gustiness" value={value.windGustiness} onChange={(event) => onChange({ windGustiness: Number(event.target.value) })} />
      </label>
      <label className="slider-control">
        <span>Source velocity <strong>{value.sourceVelocityMS.toFixed(0)} m/s{value.sourceVelocityMS > 0 ? " (approaching)" : value.sourceVelocityMS < 0 ? " (receding)" : ""}</strong></span>
        <input type="range" min="-60" max="60" step="1" aria-label="Source velocity m/s" value={value.sourceVelocityMS} onChange={(event) => onChange({ sourceVelocityMS: Number(event.target.value) })} />
      </label>
      <label className="inline-control">
        <input type="checkbox" checked={value.groundReflection} aria-label="Ground reflection" onChange={(event) => onChange({ groundReflection: event.target.checked })} />
        Ground reflection
      </label>
    </section>
  );
}
