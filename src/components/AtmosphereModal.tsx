import { useMemo, useState } from "react";
import type { GasComponent, GasMixture } from "../model/types";
import { gasSpeciesCatalog, getGasSpeciesById } from "../physics/gasCatalog";
import { Modal } from "./Modal";

interface Props {
  gas: GasMixture;
  onGasChange: (patch: Partial<GasMixture>) => void;
  onClose: () => void;
}

interface Row {
  speciesId: string;
  weight: number;
}

export function AtmosphereModal({ gas, onGasChange, onClose }: Props) {
  const [rows, setRows] = useState<Row[]>(() =>
    gas.components.map((component) => ({ speciesId: component.id, weight: Math.round(component.fraction * 1000) / 10 }))
  );
  const [query, setQuery] = useState("");

  const total = rows.reduce((sum, row) => sum + Math.max(row.weight, 0), 0);

  const available = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    const present = new Set(rows.map((row) => row.speciesId));
    return gasSpeciesCatalog.filter(
      (species) => !present.has(species.id) && (!normalized || species.name.toLowerCase().includes(normalized))
    );
  }, [query, rows]);

  function commit(nextRows: Row[]) {
    setRows(nextRows);
    const sum = nextRows.reduce((acc, row) => acc + Math.max(row.weight, 0), 0);
    const components: GasComponent[] = nextRows.map((row) => {
      const species = getGasSpeciesById(row.speciesId);
      return {
        id: species.id,
        name: species.name,
        fraction: sum > 0 ? Math.max(row.weight, 0) / sum : 0,
        molarMassKgPerMol: species.molarMassKgPerMol,
        gamma: species.gamma
      };
    });
    onGasChange({ components, name: "Custom mixture", id: "gas-custom" });
  }

  return (
    <Modal title="Atmosphere" onClose={onClose} footer={<button type="button" onClick={onClose}>Done</button>}>
      <div className="mix-columns">
        <section className="mix-current" aria-label="Gas mixture">
          <h3>Mixture ({rows.length} gas{rows.length === 1 ? "" : "es"})</h3>
          {rows.length === 0 && <p className="modal-empty">Add a gas from the list to build an atmosphere.</p>}
          <ul className="mix-list">
            {rows.map((row) => {
              const percent = total > 0 ? (Math.max(row.weight, 0) / total) * 100 : 0;
              return (
                <li key={row.speciesId} className="mix-row">
                  <span className="mix-name">{getGasSpeciesById(row.speciesId).name}</span>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    aria-label={`${getGasSpeciesById(row.speciesId).name} amount`}
                    value={row.weight}
                    onChange={(event) => commit(rows.map((candidate) => candidate.speciesId === row.speciesId ? { ...candidate, weight: Number(event.target.value) } : candidate))}
                  />
                  <span className="mix-percent">{percent.toFixed(1)}%</span>
                  <button type="button" className="ghost-danger" aria-label={`Remove ${getGasSpeciesById(row.speciesId).name}`} onClick={() => commit(rows.filter((candidate) => candidate.speciesId !== row.speciesId))}>×</button>
                </li>
              );
            })}
          </ul>

          <div className="mix-conditions">
            <label>
              Temperature °C
              <input type="number" step="1" value={gas.temperatureCelsius} onChange={(event) => onGasChange({ temperatureCelsius: Number(event.target.value) })} />
            </label>
            <label>
              Pressure Pa
              <input type="number" min="1" step="100" value={gas.staticPressurePa} onChange={(event) => onGasChange({ staticPressurePa: Number(event.target.value) })} />
            </label>
            <label>
              Humidity (0–1)
              <input type="number" min="0" max="1" step="0.01" value={gas.relativeHumidity} onChange={(event) => onGasChange({ relativeHumidity: Number(event.target.value) })} />
            </label>
          </div>
        </section>

        <section className="mix-catalog" aria-label="Gas catalog">
          <label className="modal-search">
            <span>Add a gas</span>
            <input value={query} placeholder="Search gases…" onChange={(event) => setQuery(event.target.value)} />
          </label>
          <ul className="catalog-list">
            {available.map((species) => (
              <li key={species.id}>
                <button type="button" onClick={() => { commit([...rows, { speciesId: species.id, weight: rows.length === 0 ? 100 : 10 }]); setQuery(""); }}>
                  <span>{species.name}</span>
                  <small>M {(species.molarMassKgPerMol * 1000).toFixed(1)} g/mol · γ {species.gamma}</small>
                </button>
              </li>
            ))}
            {available.length === 0 && <li className="modal-empty">No more gases match.</li>}
          </ul>
        </section>
      </div>
    </Modal>
  );
}
