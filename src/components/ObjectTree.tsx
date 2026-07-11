import type { AcousticDesign } from "../model/types";

interface Props {
  design: AcousticDesign;
  selectedSegmentId: string;
  onSelectSegment: (segmentId: string) => void;
}

// The left rail lists the parts of the current design so any component can be
// selected and edited. The preset gallery now lives in the Design library modal.
export function ObjectTree({ design, selectedSegmentId, onSelectSegment }: Props) {
  return (
    <nav className="object-tree" aria-label="Design components">
      <h2>{design.name}</h2>
      <p className="object-tree-desc">{design.description}</p>
      <h3>Components ({design.segments.length})</h3>
      <ul className="segment-list">
        {design.segments.map((segment) => (
          <li key={segment.id}>
            <button
              type="button"
              className="segment-button"
              aria-pressed={segment.id === selectedSegmentId}
              aria-label={segment.id}
              onClick={() => onSelectSegment(segment.id)}
            >
              <span className="segment-button-label">{segment.label}</span>
              <small>{segment.profile} · {(segment.lengthMeters * 1000).toFixed(0)} mm</small>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
