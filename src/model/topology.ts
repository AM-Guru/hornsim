import type { AcousticDesign, AcousticSegment } from "./types";

export interface AcousticPath {
  nodeIds: string[];
  segmentIds: string[];
  lengthMeters: number;
}

export interface TopologySummary {
  outletCount: number;
  junctionCount: number;
  pathCount: number;
}

export function enumerateEmitterOutletPaths(design: AcousticDesign): AcousticPath[] {
  const segmentsByFrom = new Map<string, AcousticSegment[]>();
  for (const segment of design.segments) {
    const list = segmentsByFrom.get(segment.fromNodeId) ?? [];
    list.push(segment);
    segmentsByFrom.set(segment.fromNodeId, list);
  }

  const outletIds = new Set(design.nodes.filter((node) => node.role === "outlet" || node.role === "cap").map((node) => node.id));
  const startIds = design.emitters.map((emitter) => emitter.nodeId);
  const paths: AcousticPath[] = [];

  function walk(nodeId: string, nodeIds: string[], segmentIds: string[], lengthMeters: number, seenSegments: Set<string>) {
    if (outletIds.has(nodeId) && segmentIds.length > 0) {
      paths.push({ nodeIds, segmentIds, lengthMeters });
      return;
    }

    for (const segment of segmentsByFrom.get(nodeId) ?? []) {
      if (seenSegments.has(segment.id)) continue;
      walk(
        segment.toNodeId,
        [...nodeIds, segment.toNodeId],
        [...segmentIds, segment.id],
        lengthMeters + segment.lengthMeters,
        new Set([...seenSegments, segment.id])
      );
    }
  }

  for (const startId of startIds) {
    walk(startId, [startId], [], 0, new Set());
  }

  return paths;
}

export function summarizeTopology(design: AcousticDesign): TopologySummary {
  return {
    outletCount: design.nodes.filter((node) => node.role === "outlet").length,
    junctionCount: design.nodes.filter((node) => node.role === "junction").length,
    pathCount: enumerateEmitterOutletPaths(design).length
  };
}
