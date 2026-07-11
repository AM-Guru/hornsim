import { createStraightHornDesign } from "./factory";
import { enumerateEmitterOutletPaths, summarizeTopology } from "./topology";

function createBranchDesign() {
  const design = createStraightHornDesign();
  design.nodes.push(
    { id: "node-branch", label: "Branch", role: "junction", x: 320, y: 160 },
    { id: "node-out-b", label: "Outlet B", role: "outlet", x: 520, y: 220 }
  );
  design.segments = [
    { ...design.segments[0], id: "seg-a", toNodeId: "node-branch", lengthMeters: 0.5 },
    { ...design.segments[0], id: "seg-b", fromNodeId: "node-branch", toNodeId: "node-out", lengthMeters: 0.4 },
    { ...design.segments[0], id: "seg-c", fromNodeId: "node-branch", toNodeId: "node-out-b", lengthMeters: 0.8 }
  ];
  return design;
}

describe("branch topology", () => {
  it("enumerates one path through a straight horn", () => {
    expect(enumerateEmitterOutletPaths(createStraightHornDesign())).toHaveLength(1);
  });

  it("enumerates both outlet paths in a branched horn", () => {
    const paths = enumerateEmitterOutletPaths(createBranchDesign());

    expect(paths.map((path) => path.segmentIds)).toEqual([
      ["seg-a", "seg-b"],
      ["seg-a", "seg-c"]
    ]);
  });

  it("summarizes junction and outlet counts", () => {
    expect(summarizeTopology(createBranchDesign())).toMatchObject({ outletCount: 2, junctionCount: 1, pathCount: 2 });
  });
});
