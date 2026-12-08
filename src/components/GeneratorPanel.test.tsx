import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createStraightHornDesign } from "../model/factory";
import { createSoundGenerator } from "../model/generators";
import { compileCalibrated } from "../physics/engine/render";
import { GeneratorPanel } from "./GeneratorPanel";

function setup(engine: "physical" | "modal" = "physical") {
  const design = createStraightHornDesign();
  design.segments[0] = { ...design.segments[0], lengthMeters: 0.5, inletRadiusMeters: 0.0075, outletRadiusMeters: 0.0075 };
  design.generators = [createSoundGenerator("cane-reed", "seg-main", 1, "em-main")];
  const handlers = {
    onSetEngine: vi.fn(),
    onAddGenerator: vi.fn(),
    onUpdateGenerator: vi.fn(),
    onSetGeneratorKind: vi.fn(),
    onRemoveGenerator: vi.fn(),
    onTuneGenerator: vi.fn(() => ({ achievedFrequencyHz: 220, lengthMeters: 0.38 })),
    onAddToneHole: vi.fn(),
    onUpdateToneHole: vi.fn(),
    onRemoveToneHole: vi.fn()
  };
  render(
    <GeneratorPanel
      engine={engine}
      generators={design.generators}
      segments={design.segments}
      emitters={design.emitters}
      materials={design.materials}
      analysis={{ status: "ready", result: compileCalibrated(design, { seconds: 0.5 }), error: "" }}
      {...handlers}
    />
  );
  return handlers;
}

describe("GeneratorPanel", () => {
  it("reports what the physical model sounds", () => {
    setup();
    expect(screen.getByRole("form", { name: "Sound generators" })).toBeInTheDocument();
    expect(screen.getByText("Sounds").nextSibling?.textContent).toMatch(/1\d\d\.\d Hz · [A-G]#?3/);
    expect(screen.getByText(/dB SPL at 1 m$/, { selector: "dd" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /Input impedance of the air column/ })).toBeInTheDocument();
  });

  it("edits generator parameters and mechanism", () => {
    const handlers = setup();
    fireEvent.change(screen.getByLabelText("Reed resonance (Hz)"), { target: { value: "1800" } });
    expect(handlers.onUpdateGenerator).toHaveBeenCalledWith("gen-1", { reed: expect.objectContaining({ resonanceHz: 1800 }) });
    fireEvent.change(screen.getByLabelText("Mechanism"), { target: { value: "air-jet" } });
    expect(handlers.onSetGeneratorKind).toHaveBeenCalledWith("gen-1", "air-jet");
    fireEvent.click(screen.getByRole("button", { name: "Add tone hole" }));
    expect(handlers.onAddToneHole).toHaveBeenCalledWith("seg-main");
  });

  it("tunes the air column to a typed note", () => {
    const handlers = setup();
    fireEvent.change(screen.getByLabelText(/Tune Main bore to note or Hz/), { target: { value: "A3" } });
    fireEvent.click(screen.getByRole("button", { name: "Cut to pitch" }));
    expect(handlers.onTuneGenerator).toHaveBeenCalledWith("gen-1", expect.closeTo(220, 3));
    expect(screen.getByText(/Cut to 380 mm/)).toBeInTheDocument();
  });

  it("explains the modal engine and hides physical controls", () => {
    const handlers = setup("modal");
    expect(screen.queryByLabelText("Mechanism")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Sound engine"), { target: { value: "physical" } });
    expect(handlers.onSetEngine).toHaveBeenCalledWith("physical");
  });
});
