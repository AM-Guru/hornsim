import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import App from "../App";
import { serializeDesignJson } from "../io/designSerialization";
import { presetDesigns } from "../presets/presets";

beforeEach(() => {
  localStorage.clear();
});

async function openModal(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(screen.getByRole("button", { name }));
}

async function loadPresetFromLibrary(user: ReturnType<typeof userEvent.setup>, search: string, cardName: RegExp) {
  await openModal(user, "Presets");
  const dialog = screen.getByRole("dialog", { name: "Design library" });
  await user.type(within(dialog).getByLabelText("Search designs"), search);
  const card = within(dialog).getByText(cardName).closest(".preset-tile") as HTMLElement;
  await user.click(within(card).getByRole("button", { name: "Load" }));
}

describe("HornSim workstation UI", () => {
  it("shows the core workstation regions", () => {
    render(<App />);

    expect(screen.getByRole("navigation", { name: "Design components" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Acoustic network" })).toBeInTheDocument();
    expect(screen.getByRole("form", { name: "Segment inspector" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Analysis dock" })).toBeInTheDocument();
  });

  it("updates segment length and reruns to show the first mode in the data tab", async () => {
    const user = userEvent.setup();
    render(<App />);

    const lengthInput = screen.getByLabelText("Length m");
    await user.clear(lengthInput);
    await user.type(lengthInput, "2");
    await user.click(screen.getByRole("button", { name: "Run simulation" }));
    await user.click(screen.getByRole("tab", { name: "Data" }));

    const data = screen.getByRole("region", { name: "Simulation data" });
    expect(within(data).getByText("First mode")).toBeInTheDocument();
    expect(within(data).getByText(/acoustic transfer-matrix \(Webster\) impedance calculation/i)).toBeInTheDocument();
  });

  it("loads a preset with valves from the design library", async () => {
    const user = userEvent.setup();
    render(<App />);

    await loadPresetFromLibrary(user, "Trumpet", /Bb trumpet \(piston valves\)/);

    const controls = screen.getByRole("region", { name: "Valve controls" });
    expect(within(controls).getByText("Valve 1")).toBeInTheDocument();
    expect(within(controls).getByText("Key 1")).toBeInTheDocument();
    // Bypass valves expose their slide-loop geometry in the editor.
    expect(within(controls).getByLabelText("Valve 1 valve type")).toHaveValue("piston-bypass");
    expect(within(controls).getByLabelText("Valve 1 loop length mm")).toHaveValue(196);
  });

  it("adds a programmable valve with a rubber gasket from the valve panel", async () => {
    const user = userEvent.setup();
    render(<App />);

    const controls = screen.getByRole("region", { name: "Valve controls" });
    await user.click(within(controls).getByRole("button", { name: "+ Add valve" }));

    expect(within(controls).getByText("Valve 1")).toBeInTheDocument();
    expect(within(controls).getByText(/insert conforms to the seat/i)).toBeInTheDocument();
    expect(within(controls).getByLabelText("Valve 1 press travel")).toBeInTheDocument();
    expect(within(controls).getByLabelText("Valve 1 transition ms")).toBeInTheDocument();
  });

  it("mounts a Helmholtz cavity from the parts panel", async () => {
    const user = userEvent.setup();
    render(<App />);

    const parts = screen.getByRole("region", { name: "Mechanical parts" });
    await user.selectOptions(within(parts).getByLabelText("Part kind to add"), "cavity");
    await user.click(within(parts).getByRole("button", { name: "+ Add" }));

    expect(within(parts).getByText("Cavity 1")).toBeInTheDocument();
    expect(within(parts).getByText(/Helmholtz resonance/)).toBeInTheDocument();
  });

  it("builds a gas mixture from the atmosphere modal", async () => {
    const user = userEvent.setup();
    render(<App />);

    await openModal(user, "Atmosphere");
    const dialog = screen.getByRole("dialog", { name: "Atmosphere" });
    const catalog = within(dialog).getByRole("region", { name: "Gas catalog" });
    await user.click(within(catalog).getByRole("button", { name: /Helium/ }));

    const mixture = within(dialog).getByRole("region", { name: "Gas mixture" });
    expect(within(mixture).getByText("Helium")).toBeInTheDocument();

    const humidity = within(dialog).getByLabelText(/Humidity/);
    fireEvent.change(humidity, { target: { value: "0.75" } });
    expect(humidity).toHaveValue(0.75);
  });

  it("assigns a material from the materials modal", async () => {
    const user = userEvent.setup();
    render(<App />);

    await openModal(user, "Materials");
    const dialog = screen.getByRole("dialog", { name: "Materials" });
    await user.type(within(dialog).getByLabelText("Search materials"), "Carbon steel");
    const row = within(dialog).getByText("Carbon steel").closest(".catalog-item") as HTMLElement;
    await user.click(within(row).getByRole("button", { name: "Assign" }));
    await user.click(within(dialog).getByRole("button", { name: "Done" }));

    expect(within(screen.getByRole("form", { name: "Segment inspector" })).getByText("Carbon steel")).toBeInTheDocument();
  });

  it("blends and assigns a custom material mixture", async () => {
    const user = userEvent.setup();
    render(<App />);

    await openModal(user, "Materials");
    const dialog = screen.getByRole("dialog", { name: "Materials" });
    for (const material of ["Aluminum 6061", "Carbon steel"]) {
      await user.type(within(dialog).getByLabelText("Search materials"), material);
      const row = within(dialog).getByText(material).closest(".catalog-item") as HTMLElement;
      await user.click(within(row).getByRole("button", { name: "+ mix" }));
      await user.clear(within(dialog).getByLabelText("Search materials"));
    }
    const nameInput = within(dialog).getByLabelText("Custom material name");
    await user.clear(nameInput);
    await user.type(nameInput, "AlSteel blend");
    await user.click(within(dialog).getByRole("button", { name: /Save & assign/ }));
    await user.click(within(dialog).getByRole("button", { name: "Done" }));

    expect(within(screen.getByRole("form", { name: "Segment inspector" })).getByText(/AlSteel/)).toBeInTheDocument();
  });

  it("saves a project to the browser and lists it", async () => {
    const user = userEvent.setup();
    render(<App />);

    await openModal(user, "Presets");
    const dialog = screen.getByRole("dialog", { name: "Design library" });
    await user.click(within(dialog).getByRole("button", { name: "Save to browser" }));

    const saved = within(dialog).getByRole("region", { name: "Saved projects" });
    expect(within(saved).getByText("Exponential horn")).toBeInTheDocument();
  });

  it("imports a design file from the library modal", async () => {
    const user = userEvent.setup();
    render(<App />);

    const source = structuredClone(presetDesigns[0]);
    source.segments[0].lengthMeters = 1.47;
    const file = new File([serializeDesignJson(source)], "design.hornsim.json", { type: "application/json" });

    await openModal(user, "Presets");
    const dialog = screen.getByRole("dialog", { name: "Design library" });
    await user.upload(within(dialog).getByLabelText("Import design file"), file);

    await waitFor(() => expect(screen.getByLabelText("Length m")).toHaveValue(1.47));
  });

  it("exports the current preview as a wav file", async () => {
    const user = userEvent.setup();
    const createObjectURL = vi.fn<(object: Blob | MediaSource) => string>(() => "blob:hornsim-wav");
    const revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: createObjectURL });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: revokeObjectURL });

    try {
      render(<App />);
      await user.click(screen.getByRole("button", { name: "Export WAV" }));

      const blob = createObjectURL.mock.calls[0]?.[0];
      expect(blob).toBeInstanceOf(Blob);
      if (blob instanceof Blob) expect(blob.type).toBe("audio/wav");
      expect(click).toHaveBeenCalled();
    } finally {
      click.mockRestore();
    }
  });

  it("selects a segment from the network canvas", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: "Select segment seg-main" }));
    expect(screen.getByRole("button", { name: "seg-main" })).toHaveAttribute("aria-pressed", "true");
  });

  it("runs solver backends and reports them in the data tab", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.selectOptions(screen.getByLabelText("Solver backend"), "fdtd-2d-hybrid");
    await user.selectOptions(screen.getByLabelText("Simulation surface"), "two-d-axisymmetric");
    await user.click(screen.getByRole("button", { name: "Run simulation" }));
    await user.click(screen.getByRole("tab", { name: "Data" }));

    const data = screen.getByRole("region", { name: "Simulation data" });
    expect(await within(data).findByText("2D FDTD hybrid")).toBeInTheDocument();
  });

  it("calibrates modeled modes to a measured target", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByLabelText("Enable calibration"));
    await user.clear(screen.getByLabelText("Measured first mode Hz"));
    await user.type(screen.getByLabelText("Measured first mode Hz"), "120");
    await user.click(screen.getByRole("button", { name: "Run simulation" }));
    await user.click(screen.getByRole("tab", { name: "Data" }));

    const data = screen.getByRole("region", { name: "Simulation data" });
    expect(within(data).getByText("Calibration")).toBeInTheDocument();
    expect(within(data).getByText(/^×/)).toBeInTheDocument();
  });

  it("edits surface and airflow controls from the inspector and emitter panels", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.selectOptions(screen.getByLabelText("Simulation surface"), "three-d");
    await user.selectOptions(screen.getByLabelText("Surface finish"), "polished");
    expect(screen.getByLabelText("Simulation surface")).toHaveValue("three-d");
    expect(screen.getByLabelText("Surface finish")).toHaveValue("polished");

    const airflowButton = screen.getByRole("button", { name: /Airflow Space/i });
    fireEvent.pointerDown(airflowButton);
    await waitFor(() => expect(airflowButton).toHaveAttribute("aria-pressed", "true"));
    fireEvent.pointerUp(airflowButton);
    await waitFor(() => expect(airflowButton).toHaveAttribute("aria-pressed", "false"));
  });

  it("edits vector curves in the workspace", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("tab", { name: "Cross-section" }));
    expect(screen.getByRole("region", { name: "Vector curve editor" })).toBeInTheDocument();
    const before = screen.getAllByRole("button", { name: /Control point/i }).length;
    await user.click(screen.getByRole("button", { name: "Add control point" }));
    expect(screen.getAllByRole("button", { name: /Control point/i }).length).toBeGreaterThan(before);
  });

  it("shows the flow visualizer and 3D viewer tabs", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("tab", { name: "3D" }));
    expect(screen.getByLabelText("3D model canvas")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "Flow" }));
    expect(screen.getByRole("img", { name: "Bore flow regime map" })).toBeInTheDocument();
  });

  it("keeps the timeline in the persistent footer with siren and doppler controls", async () => {
    const user = userEvent.setup();
    render(<App />);

    await loadPresetFromLibrary(user, "Siren", /Air Raid \/ Tornado Siren/);

    expect(screen.getByRole("tab", { name: "Timeline" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Timeline editor" })).toBeInTheDocument();
    expect(screen.getByText("Main chopper rotor")).toBeInTheDocument();
    expect(screen.getByText("Key R")).toBeInTheDocument();

    await user.clear(screen.getByLabelText("Main chopper rotor rpm"));
    await user.type(screen.getByLabelText("Main chopper rotor rpm"), "3600");
    expect(screen.getByLabelText("Main chopper rotor rpm")).toHaveValue(3600);
  });

  it("shows the response visualizer with a spectrum grid in the footer", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("tab", { name: "Response" }));
    expect(screen.getByRole("img", { name: "Frequency response curve with spectrum grid" })).toBeInTheDocument();
  });

  it("filters real-world horn presets by search in the library", async () => {
    const user = userEvent.setup();
    render(<App />);

    await openModal(user, "Presets");
    const dialog = screen.getByRole("dialog", { name: "Design library" });
    await user.type(within(dialog).getByLabelText("Search designs"), "K5LA");

    expect(within(dialog).getAllByText("Nathan AirChime K5LA").length).toBeGreaterThan(0);
    expect(within(dialog).getByRole("img", { name: "Nathan AirChime K5LA silhouette" })).toBeInTheDocument();
    expect(within(dialog).queryByText("Leslie S3L / RS3L")).not.toBeInTheDocument();
  });
});

describe("spectrum tab", () => {
  it("renders the 3D waterfall with the trumpet's control-spectrum comparison", async () => {
    const user = userEvent.setup();
    render(<App />);

    await loadPresetFromLibrary(user, "Trumpet", /Bb trumpet \(piston valves\)/);
    await user.click(screen.getByRole("tab", { name: "Spectrum" }));

    const panel = screen.getByRole("region", { name: "3D output spectrum" });
    expect(within(panel).getByRole("img", { name: "Spectrum waterfall" })).toBeInTheDocument();
    expect(within(panel).getByText(/Bb trumpet · Bb3 · open horn/)).toBeInTheDocument();
  });
});
