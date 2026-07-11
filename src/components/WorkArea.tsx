import { useState } from "react";
import type { AcousticDesign, AcousticSegment, VectorSurface } from "../model/types";
import { materialAccentById } from "../model/materialColor";
import { CurveEditor } from "./CurveEditor";
import { Design3DViewer } from "./Design3DViewer";
import { FlowVisualizer } from "./FlowVisualizer";
import { NetworkCanvas } from "./NetworkCanvas";

type WorkTab = "network" | "curve" | "three-d" | "flow";

interface Props {
  design: AcousticDesign;
  selectedSegment: AcousticSegment;
  selectedSegmentId: string;
  onSelectSegment: (segmentId: string) => void;
  onSurfaceChange: (patch: Partial<VectorSurface>) => void;
  onEditSegment: (segmentId: string) => void;
}

const tabs: Array<{ id: WorkTab; label: string }> = [
  { id: "network", label: "Network" },
  { id: "curve", label: "Cross-section" },
  { id: "three-d", label: "3D" },
  { id: "flow", label: "Flow" }
];

export function WorkArea({ design, selectedSegment, selectedSegmentId, onSelectSegment, onSurfaceChange, onEditSegment }: Props) {
  const [activeTab, setActiveTab] = useState<WorkTab>("network");

  return (
    <section className="work-area" aria-label="Design workspace">
      <div className="work-tabs" role="tablist" aria-label="Workspace views">
        {tabs.map((tab) => (
          <button
            aria-controls={`work-panel-${tab.id}`}
            aria-selected={activeTab === tab.id}
            id={`work-tab-${tab.id}`}
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            role="tab"
            type="button"
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div
        aria-labelledby={`work-tab-${activeTab}`}
        className="work-panel"
        id={`work-panel-${activeTab}`}
        role="tabpanel"
      >
        {activeTab === "network" && (
          <NetworkCanvas
            design={design}
            materials={design.materials}
            valves={design.valves}
            selectedSegmentId={selectedSegmentId}
            onSelectSegment={onSelectSegment}
            onEditSegment={onEditSegment}
          />
        )}
        {activeTab === "curve" && (
          <CurveEditor
            segment={selectedSegment}
            wallColor={materialAccentById(design.materials, selectedSegment.materialId).css}
            materialName={design.materials.find((material) => material.id === selectedSegment.materialId)?.name ?? selectedSegment.materialId}
            onSelectSegment={onSelectSegment}
            onSurfaceChange={onSurfaceChange}
          />
        )}
        {activeTab === "three-d" && (
          <Design3DViewer design={design} selectedSegmentId={selectedSegmentId} onSelectSegment={onSelectSegment} />
        )}
        {activeTab === "flow" && <FlowVisualizer design={design} />}
      </div>
    </section>
  );
}
