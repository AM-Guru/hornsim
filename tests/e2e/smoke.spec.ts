import { expect, test, type Page } from "@playwright/test";

async function loadPreset(page: Page, search: string, cardName: string | RegExp) {
  await page.getByRole("button", { name: "Presets" }).click();
  const dialog = page.getByRole("dialog", { name: "Design library" });
  await dialog.getByLabel("Search designs").fill(search);
  const card = dialog.locator(".preset-tile", { hasText: cardName });
  await card.getByRole("button", { name: "Load" }).click();
  await expect(dialog).toBeHidden();
}

async function openDataTab(page: Page) {
  await page.getByRole("tab", { name: "Data" }).click();
  return page.getByRole("region", { name: "Simulation data" });
}

test("runs a preset simulation in the browser", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "HornSim" })).toBeVisible();

  await loadPreset(page, "Vuvuzela", "Vuvuzela approximation");
  await page.getByRole("button", { name: "Run simulation" }).click();

  const data = await openDataTab(page);
  await expect(data).toContainText("First mode");
  await expect(data).toContainText("acoustic transfer-matrix (Webster) impedance calculation");
});

test("shows keyboard valve state in the browser", async ({ page }) => {
  await page.goto("/");
  await loadPreset(page, "Trumpet", /Bb trumpet \(piston valves\)/);
  const controls = page.getByRole("region", { name: "Valve controls" });

  await expect(controls).toContainText("Valve 1");
  await page.keyboard.down("1");
  await expect(controls).toContainText("Engaged 100%");
  await page.keyboard.up("1");
  await expect(controls).toContainText("Engaged 0%");
});

test("trumpet bypass valves retune the solved modes while pressed", async ({ page }) => {
  await page.goto("/");
  await loadPreset(page, "Trumpet", /Bb trumpet \(piston valves\)/);
  const controls = page.getByRole("region", { name: "Valve controls" });

  // Piston bypass valves expose slide-loop geometry in the editor.
  await expect(controls.getByLabel("Valve 1 valve type")).toHaveValue("piston-bypass");
  await expect(controls.getByLabel("Valve 1 loop length mm")).toHaveValue("196");

  const data = await openDataTab(page);
  const firstMode = data.locator(".data-grid > *", { hasText: "First mode" });
  const openHz = await firstMode.textContent();
  await page.keyboard.down("1");
  // The engaged slide loop lengthens the column, so the first mode drops.
  await expect(firstMode).not.toHaveText(openHz ?? "impossible");
  await page.keyboard.up("1");
  await expect(firstMode).toHaveText(openHz ?? "impossible");

  // Embouchure partial stepping is live: . climbs the ladder, , walks it down.
  const emitterRegion = page.getByRole("region", { name: "Emitter controls" });
  await expect(emitterRegion).toContainText("Partial 2");
  await page.keyboard.press(".");
  await expect(emitterRegion).toContainText("Partial 3");
  await page.keyboard.press(",");
  await expect(emitterRegion).toContainText("Partial 2");
});

test("edits atmosphere and material from modals", async ({ page }) => {
  await page.goto("/");

  await page.getByRole("button", { name: "Atmosphere" }).click();
  const atmosphere = page.getByRole("dialog", { name: "Atmosphere" });
  await atmosphere.getByLabel(/Humidity/).fill("0.75");
  await expect(atmosphere.getByLabel(/Humidity/)).toHaveValue("0.75");
  await atmosphere.getByRole("button", { name: "Done" }).click();

  await page.getByRole("button", { name: "Materials" }).click();
  const materials = page.getByRole("dialog", { name: "Materials" });
  await materials.getByLabel("Search materials").fill("Carbon steel");
  await materials.locator(".catalog-item", { hasText: "Carbon steel" }).getByRole("button", { name: "Assign" }).click();
  await materials.getByRole("button", { name: "Done" }).click();

  await expect(page.getByRole("form", { name: "Segment inspector" })).toContainText("Carbon steel");
});

test("adds a branch component in the browser", async ({ page }) => {
  await page.goto("/");

  await page.getByRole("button", { name: "Add outlet branch" }).click();
  await expect(page.getByRole("button", { name: "seg-branch-1-a", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Select segment seg-branch-1-b" }).click();
  await expect(page.getByRole("button", { name: "seg-branch-1-b", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("saves to the browser and exports a design file", async ({ page }) => {
  await page.goto("/");

  await page.getByRole("button", { name: "Presets" }).click();
  const dialog = page.getByRole("dialog", { name: "Design library" });
  await dialog.getByRole("button", { name: "Save to browser" }).click();
  await expect(dialog.getByRole("region", { name: "Saved projects" })).toContainText("Exponential horn");

  const download = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Export file" }).click();
  await expect((await download).suggestedFilename()).toBe("exponential-horn.hornsim.json");
});

test("exports a wav preview in the browser", async ({ page }) => {
  await page.goto("/");

  const wavDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export WAV" }).click();
  await expect((await wavDownload).suggestedFilename()).toBe("hornsim-preview.wav");
});

test("runs high accuracy worker simulation with calibration", async ({ page }) => {
  await page.goto("/");

  await page.getByLabel("Accuracy mode").selectOption("high");
  await page.getByLabel("Execution mode").selectOption("worker");
  await page.getByLabel("Enable calibration").check();
  await page.getByLabel("Measured first mode Hz").fill("120");
  await page.getByRole("button", { name: "Run simulation" }).click();

  const data = await openDataTab(page);
  await expect(data).toContainText("Calibration");
  await expect(data).toContainText("First mode");
});

test("defaults to the 2D high-accuracy backend and axisymmetric surface", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByLabel("Solver backend")).toHaveValue("fdtd-2d-hybrid");
  await expect(page.getByLabel("Accuracy mode")).toHaveValue("high");
  await expect(page.getByLabel("Simulation surface")).toHaveValue("two-d-axisymmetric");
});

test("response tab shows a spectrum grid", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("tab", { name: "Response" }).click();
  await expect(page.getByRole("img", { name: "Frequency response curve with spectrum grid" })).toBeVisible();
});

test("spectrum tab shows the 3D waterfall with the trumpet's measured control overlay", async ({ page }) => {
  await page.goto("/");
  await loadPreset(page, "Trumpet", /Bb trumpet \(piston valves\)/);
  await page.getByRole("tab", { name: "Spectrum" }).click();

  const panel = page.getByRole("region", { name: "3D output spectrum" });
  await expect(panel.getByRole("img", { name: "Spectrum waterfall" })).toBeVisible();
  // The default note (Bb3) matches its tagged control recording directly.
  await expect(panel).toContainText("Bb trumpet · Bb3 · open horn");
  await expect(panel).toContainText(/mean \|Δ\| \d+(\.\d+)? dB across \d+ harmonics/);
  // Climbing the partial ladder re-selects the nearest control note.
  for (let i = 0; i < 4; i += 1) await page.keyboard.press(".");
  await expect(panel).toContainText("Bb trumpet · F5 · open horn");
  await expect(panel).toContainText(/mean \|Δ\| \d+(\.\d+)? dB across \d+ harmonics/);
  // Idle state announces it is showing the planned spectrum.
  await expect(panel).toContainText("planned spectrum");
});

test("runs the 2D FDTD hybrid backend in the browser", async ({ page }) => {
  await page.goto("/");

  await page.getByLabel("Solver backend").selectOption("fdtd-2d-hybrid");
  await page.getByLabel("Simulation surface").selectOption("two-d-axisymmetric");
  await page.getByRole("button", { name: "Run simulation" }).click();

  const data = await openDataTab(page);
  await expect(data).toContainText("2D FDTD hybrid");
});

test("runs the 3D mesh FEM backend with a calibration dataset in the browser", async ({ page }) => {
  await page.goto("/");

  await page.getByLabel("Solver backend").selectOption("mesh-3d-fem");
  await page.getByLabel("Simulation surface").selectOption("three-d");
  await page.getByLabel("Enable calibration").check();
  await page.getByLabel("Calibration dataset").selectOption("cal-nathan-k5la");
  await page.getByLabel("Dataset blend").fill("1");
  await page.getByRole("button", { name: "Run simulation" }).click();

  const data = await openDataTab(page);
  await expect(data).toContainText("3D mesh FEM");
});

test("edits surface and airflow controls", async ({ page }) => {
  await page.goto("/");

  await page.getByLabel("Simulation surface").selectOption("three-d");
  await page.getByLabel("Surface finish").selectOption("polished");
  await expect(page.getByLabel("Simulation surface")).toHaveValue("three-d");
  await expect(page.getByLabel("Surface finish")).toHaveValue("polished");

  await page.keyboard.down("Space");
  await expect(page.getByRole("button", { name: "Airflow Space" })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.up("Space");
  await expect(page.getByRole("button", { name: "Airflow Space" })).toHaveAttribute("aria-pressed", "false");
});

test("edits vector curve geometry in the browser", async ({ page }) => {
  await page.goto("/");

  await page.getByRole("tab", { name: "Cross-section" }).click();
  const before = await page.getByRole("button", { name: /^Control point \d+$/ }).count();
  await page.getByRole("button", { name: "Add control point" }).click();
  await expect(page.getByRole("button", { name: `Control point ${before + 1}` })).toBeVisible();
  await page.getByLabel("Curve interpolation").selectOption("catmull-rom");
  await page.getByLabel("Extrusion depth m").fill("0.2");
  await expect(page.getByLabel("Extrusion depth m")).toHaveValue("0.2");

  await page.getByRole("tab", { name: "3D" }).click();
  await expect(page.getByLabel("3D model canvas")).toBeVisible();
});

test("plays a held horn chord while the play preview button is pressed", async ({ page }) => {
  await page.addInitScript(() => {
    const Native = window.AudioContext;
    (window as unknown as { __oscStarted: number }).__oscStarted = 0;
    (window as unknown as { __oscStopped: number }).__oscStopped = 0;
    window.AudioContext = class extends Native {
      createOscillator() {
        const osc = super.createOscillator();
        const start = osc.start.bind(osc);
        const stop = osc.stop.bind(osc);
        osc.start = (...args: Parameters<typeof start>) => {
          (window as unknown as { __oscStarted: number }).__oscStarted += 1;
          return start(...args);
        };
        osc.stop = (...args: Parameters<typeof stop>) => {
          (window as unknown as { __oscStopped: number }).__oscStopped += 1;
          return stop(...args);
        };
        return osc;
      }
    };
  });
  await page.goto("/");
  // This test covers the modal (oscillator) voice; the physical model runs in a worklet.
  await page.getByLabel("Sound engine").selectOption("modal");

  const button = page.getByRole("button", { name: "Play preview (tap toggles, hold sustains)" });
  await expect(button).toBeVisible();
  const box = await button.boundingBox();
  if (!box) throw new Error("play button not measured");

  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  // Held past the tap threshold so the release reads as end-of-hold.
  await page.waitForTimeout(500);
  const startedWhileHeld = await page.evaluate(() => (window as unknown as { __oscStarted: number }).__oscStarted);
  expect(startedWhileHeld).toBeGreaterThan(0);

  await page.mouse.up();
  await page.waitForTimeout(100);
  const stopped = await page.evaluate(() => (window as unknown as { __oscStopped: number }).__oscStopped);
  expect(stopped).toBeGreaterThan(0);
});

test("voices the trumpet as one phase-locked periodic-wave oscillator", async ({ page }) => {
  await page.addInitScript(() => {
    const flags = window as unknown as { __oscStarted: number; __wavesSet: number };
    flags.__oscStarted = 0;
    flags.__wavesSet = 0;
    const Native = window.AudioContext;
    window.AudioContext = class extends Native {
      createOscillator() {
        const osc = super.createOscillator();
        const start = osc.start.bind(osc);
        const setWave = osc.setPeriodicWave.bind(osc);
        osc.start = (...args: Parameters<typeof start>) => {
          flags.__oscStarted += 1;
          return start(...args);
        };
        osc.setPeriodicWave = (...args: Parameters<typeof setWave>) => {
          flags.__wavesSet += 1;
          return setWave(...args);
        };
        return osc;
      }
    };
  });
  await page.goto("/");
  await loadPreset(page, "Trumpet", /Bb trumpet \(piston valves\)/);
  // This test covers the modal (oscillator) voice; the physical model runs in a worklet.
  await page.getByLabel("Sound engine").selectOption("modal");

  const button = page.getByRole("button", { name: "Play preview (tap toggles, hold sustains)" });
  const box = await button.boundingBox();
  if (!box) throw new Error("play button not measured");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(400);

  const flags = () => page.evaluate(() => {
    const w = window as unknown as { __oscStarted: number; __wavesSet: number };
    return { started: w.__oscStarted, waves: w.__wavesSet };
  });
  const held = await flags();
  // The whole harmonic series is ONE PeriodicWave oscillator, not a sine bank.
  expect(held.started).toBe(1);
  expect(held.waves).toBeGreaterThan(0);

  // A valve press mid-note glides the same oscillator instead of rebuilding.
  await page.keyboard.down("1");
  await page.waitForTimeout(250);
  const pressed = await flags();
  expect(pressed.started).toBe(1);
  await page.keyboard.up("1");
  await page.mouse.up();
});

test("latches playback on with a quick tap and off with a second tap", async ({ page }) => {
  await page.goto("/");

  const button = page.getByRole("button", { name: "Play preview (tap toggles, hold sustains)" });
  await expect(button).toBeVisible();

  await button.click(); // quick tap: latch on
  await expect(button).toHaveAttribute("aria-pressed", "true");
  await page.waitForTimeout(400); // stays latched well past the tap window
  await expect(button).toHaveAttribute("aria-pressed", "true");

  await button.click(); // second tap: latch off
  await expect(button).toHaveAttribute("aria-pressed", "false");
});

test("offers a reference recording to A/B against a preset", async ({ page }) => {
  await page.goto("/");
  await loadPreset(page, "K5LA", /Nathan AirChime K5LA/);

  await page.getByRole("tab", { name: "Data" }).click();
  const reference = page.getByRole("region", { name: "Reference recording" });
  await expect(reference).toBeVisible();
  await expect(reference).toContainText("Compare with a real recording");
  await expect(reference.getByLabel(/Reference recording Nathan AirChime K5LA/)).toBeVisible();
});

test("exposes listener/scene controls that reflect in the data tab", async ({ page }) => {
  await page.goto("/");

  const scene = page.getByRole("region", { name: "Listener and scene" });
  await expect(scene).toBeVisible();
  await scene.getByLabel("Listener distance m").fill("80");
  await scene.getByLabel("Source velocity m/s").fill("30");

  await page.getByRole("tab", { name: "Data" }).click();
  const data = page.getByRole("region", { name: "Simulation data" });
  await expect(data).toContainText("80 m");
  await expect(data).toContainText("30 m/s");
});

test("exposes airflow and pressure sliders", async ({ page }) => {
  await page.goto("/");

  const pressure = page.getByLabel("Emitter pressure Pa");
  const airflow = page.getByLabel("Emitter airflow rate");
  await expect(pressure).toBeVisible();
  await expect(airflow).toBeVisible();
  await pressure.fill("2400");
  await expect(page.getByRole("region", { name: "Emitter controls" })).toContainText("2400 Pa");
});

test("opens a segment editor by clicking a node", async ({ page }) => {
  await page.goto("/");

  await page.getByRole("button", { name: "Edit node Inlet" }).click();
  const dialog = page.getByRole("dialog", { name: "Edit Main bore" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Length m").fill("1.5");
  await expect(dialog.getByLabel("Length m")).toHaveValue("1.5");
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(dialog).toBeHidden();
});

test("shows the airflow vector field in the visualize tab", async ({ page }) => {
  await page.goto("/");

  await page.getByRole("tab", { name: "Visualize" }).click();
  await expect(page.getByRole("img", { name: "Airflow vector field" })).toBeVisible();
  await expect(page.getByText(/angle .* vortices show turbulence/)).toBeVisible();
});

test("shows the airflow turbulence regime map in the browser", async ({ page }) => {
  await page.goto("/");

  await page.getByRole("tab", { name: "Flow" }).click();
  await expect(page.getByRole("img", { name: "Bore flow regime map" })).toBeVisible();
  await expect(page.getByText(/Peak Reynolds/)).toBeVisible();
  await expect(page.getByRole("list", { name: "Flow regime legend" })).toBeVisible();
});

test("drags, adds, and deletes bore control points in the browser", async ({ page }) => {
  await page.goto("/");

  await page.getByRole("tab", { name: "Cross-section" }).click();
  const handles = page.getByRole("button", { name: /^Control point \d+$/ });
  const startCount = await handles.count();
  expect(startCount).toBeGreaterThanOrEqual(2);

  const handle = page.getByRole("button", { name: "Control point 1" });
  const before = await handle.boundingBox();
  if (!before) throw new Error("handle not measured");
  await handle.hover();
  await page.mouse.down();
  await page.mouse.move(before.x + before.width / 2, before.y - 70, { steps: 10 });
  await page.mouse.up();
  const after = await handle.boundingBox();
  if (!after) throw new Error("handle not measured after drag");
  expect(after.y).toBeLessThan(before.y - 5);

  await page.getByRole("img", { name: /bore cross-section/ }).click({ position: { x: 250, y: 70 } });
  await expect(handles).toHaveCount(startCount + 1);
  await page.getByRole("button", { name: `Control point ${startCount + 1}` }).dblclick();
  await expect(handles).toHaveCount(startCount);
});

test("keeps the timeline in the persistent footer", async ({ page }) => {
  await page.goto("/");
  await loadPreset(page, "Siren", /Air Raid \/ Tornado Siren/);

  await expect(page.getByRole("region", { name: "Timeline editor" })).toBeVisible();
  await expect(page.getByText("Key R")).toBeVisible();
  await expect(page.getByText(/Doppler shifted frequency/)).toBeVisible();

  await page.getByLabel("Main chopper rotor rpm").fill("3600");
  await page.getByRole("button", { name: "Add keyframe Rotor RPM" }).click();
  // Keyframe editing sits behind a per-lane disclosure now.
  await page.getByText("Edit keyframes (5)").click();
  await expect(page.getByLabel(/Rotor RPM keyframe 5 time/)).toBeVisible();
});

test("searches real-world train horn presets and loads them", async ({ page }) => {
  await page.goto("/");

  await page.getByRole("button", { name: "Presets" }).click();
  const dialog = page.getByRole("dialog", { name: "Design library" });
  await dialog.getByLabel("Search designs").fill("K5LA");
  await expect(dialog.getByRole("img", { name: "Nathan AirChime K5LA silhouette" })).toBeVisible();
  await expect(dialog).not.toContainText("Leslie S3L");

  await dialog.locator(".preset-tile", { hasText: "Nathan AirChime K5LA" }).getByRole("button", { name: "Load" }).click();
  await expect(page.getByRole("heading", { name: "Nathan AirChime K5LA" })).toBeVisible();
  await page.getByRole("button", { name: "Run simulation" }).click();
  await expect(await openDataTab(page)).toContainText("First mode");
});
