import type { SolverSettings } from "../model/types";
import { calibrationDatasets, getCalibrationDataset } from "../physics/calibrationDatasets";

interface Props {
  settings: SolverSettings;
  status: string;
  error: string;
  onChange: (patch: Partial<SolverSettings>) => void;
  onRun?: () => void;
}

export function SolverControls({ settings, status, error, onChange, onRun }: Props) {
  const selectedDataset = getCalibrationDataset(settings.calibration.datasetId);
  return (
    <form className="solver-controls" aria-label="Solver controls">
      <h2>Solver</h2>
      <label>
        Solver backend
        <select value={settings.backend} onChange={(event) => onChange({ backend: event.target.value as SolverSettings["backend"] })}>
          <option value="webster-1d">Webster 1D</option>
          <option value="fdtd-2d-hybrid">2D FDTD hybrid</option>
          <option value="mesh-3d-fem">3D mesh FEM</option>
        </select>
      </label>
      <label>
        Accuracy mode
        <select value={settings.accuracyMode} onChange={(event) => onChange({ accuracyMode: event.target.value as SolverSettings["accuracyMode"] })}>
          <option value="fast">Fast</option>
          <option value="balanced">Balanced</option>
          <option value="high">High</option>
        </select>
      </label>
      <label>
        Execution mode
        <select value={settings.executionMode} onChange={(event) => onChange({ executionMode: event.target.value as SolverSettings["executionMode"] })}>
          <option value="direct">Direct</option>
          <option value="worker">Worker</option>
        </select>
      </label>
      <label className="inline-control">
        <input
          type="checkbox"
          checked={settings.calibration.enabled}
          onChange={(event) => onChange({ calibration: { ...settings.calibration, enabled: event.target.checked } })}
        />
        Enable calibration
      </label>
      <label>
        Measured first mode Hz
        <input
          type="number"
          min="1"
          step="1"
          value={settings.calibration.measuredFirstModeHz}
          onChange={(event) => onChange({ calibration: { ...settings.calibration, measuredFirstModeHz: Number(event.target.value) } })}
        />
      </label>
      <label>
        Calibration dataset
        <select
          value={settings.calibration.datasetId ?? ""}
          onChange={(event) => onChange({ calibration: { ...settings.calibration, datasetId: event.target.value } })}
        >
          <option value="">Manual first mode</option>
          {calibrationDatasets.map((dataset) => (
            <option key={dataset.id} value={dataset.id}>{dataset.label}</option>
          ))}
        </select>
      </label>
      <label>
        Dataset blend
        <input
          type="number"
          min="0"
          max="1"
          step="0.05"
          value={settings.calibration.datasetBlend ?? 0}
          onChange={(event) => onChange({ calibration: { ...settings.calibration, datasetBlend: Number(event.target.value) } })}
        />
      </label>
      {selectedDataset && (
        <p>
          {selectedDataset.sourceLabel}. {selectedDataset.sourceConfidence}.
        </p>
      )}
      <div className="solver-run-row">
        <button type="button" onClick={() => onRun?.()}>Run simulation</button>
        <span>status {status}</span>
      </div>
      <p className="curve-hint">Results update live as you edit — Run re-solves through the selected execution mode (worker check).</p>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
