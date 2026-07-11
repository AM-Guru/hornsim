import { render, screen } from "@testing-library/react";
import { createStraightHornDesign } from "../model/factory";
import { FlowVisualizer } from "./FlowVisualizer";

describe("FlowVisualizer", () => {
  it("reports flow metrics and a regime map for a design", () => {
    const design = createStraightHornDesign();

    render(<FlowVisualizer design={design} />);

    expect(screen.getByRole("img", { name: "Bore flow regime map" })).toBeInTheDocument();
    expect(screen.getByText(/Peak Reynolds/)).toBeInTheDocument();
    expect(screen.getByText(/Peak velocity/)).toBeInTheDocument();
    expect(screen.getByLabelText("Flow regime legend")).toBeInTheDocument();
  });

  it("flags turbulence when a narrow throat drives high velocity", () => {
    const design = createStraightHornDesign();
    design.segments[0].inletRadiusMeters = 0.004;
    design.segments[0].outletRadiusMeters = 0.004;
    design.emitters[0].flowRateM3S = 0.01;

    render(<FlowVisualizer design={design} />);

    expect(screen.getByText("turbulent")).toBeInTheDocument();
  });
});
