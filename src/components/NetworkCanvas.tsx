import type { AcousticDesign, Material, Valve } from "../model/types";
import { materialAccentById } from "../model/materialColor";

interface Props {
  design: AcousticDesign;
  materials: Material[];
  valves: Valve[];
  selectedSegmentId: string;
  onSelectSegment: (segmentId: string) => void;
  onEditSegment: (segmentId: string) => void;
}

export function NetworkCanvas({ design, materials, valves, selectedSegmentId, onSelectSegment, onEditSegment }: Props) {
  const valvesBySegment = new Map<string, Valve[]>();
  for (const valve of valves) {
    valvesBySegment.set(valve.segmentId, [...(valvesBySegment.get(valve.segmentId) ?? []), valve]);
  }

  function segmentForNode(nodeId: string): string | null {
    const outgoing = design.segments.find((segment) => segment.fromNodeId === nodeId);
    const incoming = design.segments.find((segment) => segment.toNodeId === nodeId);
    return (outgoing ?? incoming)?.id ?? null;
  }

  return (
    <section className="network-canvas" aria-label="Acoustic network">
      <svg viewBox="0 0 640 260" aria-label={`${design.name} schematic`}>
        {design.segments.map((segment, index) => {
          const from = design.nodes.find((node) => node.id === segment.fromNodeId);
          const to = design.nodes.find((node) => node.id === segment.toNodeId);
          if (!from || !to) return null;
          const isSelected = segment.id === selectedSegmentId;
          const color = materialAccentById(materials, segment.materialId).css;
          const midX = (from.x + to.x) / 2;
          const midY = (from.y + to.y) / 2;
          const horizontal = Math.abs(to.y - from.y) < 8;
          // Long chains put every label on the same line: alternate between two
          // rows and truncate to the segment's span so neighbors never collide.
          const labelY = midY + (horizontal ? (index % 2 === 0 ? -24 : -42) : to.y > from.y ? 28 : -28);
          const spanPx = Math.hypot(to.x - from.x, to.y - from.y);
          const maxChars = Math.max(8, Math.floor((horizontal ? spanPx * 1.7 : spanPx) / 7));
          const displayLabel = segment.label.length > maxChars ? `${segment.label.slice(0, maxChars - 1)}…` : segment.label;
          const segValves = valvesBySegment.get(segment.id) ?? [];
          return (
            <g key={segment.id}>
              <g
                aria-label={`Select segment ${segment.id}`}
                aria-pressed={isSelected}
                className="network-segment"
                onClick={() => onSelectSegment(segment.id)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onSelectSegment(segment.id);
                  }
                }}
                role="button"
                tabIndex={0}
              >
                <line className="network-hit-line" x1={from.x} y1={from.y} x2={to.x} y2={to.y} />
                <line className="network-visible-line" x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke={isSelected ? "#ff6ea6" : color} strokeWidth={isSelected ? "12" : "10"} strokeLinecap="round" />
                <title>{segment.label}</title>
                <text x={midX} y={labelY} textAnchor="middle">{displayLabel}</text>
              </g>
              {segValves.map((valve, valveIndex) => {
                // A bypass valve sits at its real position along the host
                // segment, so moving it in the editor moves it on the canvas;
                // throttle valves cluster at the midpoint.
                const positionT = valve.bypass
                  ? Math.min(1, Math.max(0, valve.bypass.positionMeters / Math.max(segment.lengthMeters, 0.0001)))
                  : 0.5;
                const valveX = valve.bypass
                  ? from.x + positionT * (to.x - from.x)
                  : midX + valveIndex * 16 - (segValves.length - 1) * 8;
                const valveY = valve.bypass ? from.y + positionT * (to.y - from.y) : midY;
                return (
                  <g key={valve.id} className="network-valve" transform={`translate(${valveX} ${valveY})`}>
                    <title>{valve.label}</title>
                    <rect x={-6} y={-6} width={12} height={12} transform="rotate(45)" />
                    <text y={-12} textAnchor="middle">{valve.keyBinding}</text>
                  </g>
                );
              })}
            </g>
          );
        })}
        {design.nodes.map((node) => {
          const editSegmentId = segmentForNode(node.id);
          return (
            <g
              className="network-node"
              key={node.id}
              role={editSegmentId ? "button" : undefined}
              tabIndex={editSegmentId ? 0 : undefined}
              aria-label={editSegmentId ? `Edit node ${node.label}` : undefined}
              onClick={editSegmentId ? () => onEditSegment(editSegmentId) : undefined}
              onKeyDown={(event) => {
                if (editSegmentId && (event.key === "Enter" || event.key === " ")) {
                  event.preventDefault();
                  onEditSegment(editSegmentId);
                }
              }}
            >
              <circle cx={node.x} cy={node.y} r={node.role === "junction" ? 6 : 5} />
              <text x={node.x} y={node.y + 18} textAnchor="middle">{node.label}</text>
            </g>
          );
        })}
      </svg>
      <p className="network-hint">Click a part to select it · click a node to edit that area's parameters. Diamonds mark valves.</p>
    </section>
  );
}
