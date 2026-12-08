import { expect, test, type Page } from "@playwright/test";

async function loadPreset(page: Page, search: string, cardName: string | RegExp) {
  await page.getByRole("button", { name: "Presets" }).click();
  const dialog = page.getByRole("dialog", { name: "Design library" });
  await dialog.getByLabel("Search designs").fill(search);
  const card = dialog.locator(".preset-tile", { hasText: cardName });
  await card.getByRole("button", { name: "Load" }).click();
  await expect(dialog).toBeHidden();
}

// Tap the output of every AudioWorkletNode so the test can measure what the
// physical model is actually producing.
async function tapWorkletOutput(page: Page) {
  await page.addInitScript(() => {
    const original = AudioNode.prototype.connect;
    const host = window as unknown as { __hornTap?: AnalyserNode };
    AudioNode.prototype.connect = function (this: AudioNode, ...args: unknown[]) {
      if (this instanceof AudioWorkletNode && !host.__hornTap) {
        const analyser = this.context.createAnalyser();
        analyser.fftSize = 16384;
        (original as (...inner: unknown[]) => unknown).call(this, analyser);
        host.__hornTap = analyser;
      }
      return (original as (...inner: unknown[]) => unknown).apply(this, args);
    } as typeof AudioNode.prototype.connect;
  });
}

async function measure(page: Page) {
  return page.evaluate(() => {
    const analyser = (window as unknown as { __hornTap?: AnalyserNode }).__hornTap;
    if (!analyser) return { rms: 0, peakHz: 0 };
    const time = new Float32Array(analyser.fftSize);
    analyser.getFloatTimeDomainData(time);
    const rms = Math.sqrt(time.reduce((sum, value) => sum + value * value, 0) / time.length);
    const bins = new Float32Array(analyser.frequencyBinCount);
    analyser.getFloatFrequencyData(bins);
    let best = 1;
    for (let i = 2; i < bins.length; i += 1) if (bins[i] > bins[best]) best = i;
    return { rms, peakHz: (best * analyser.context.sampleRate) / analyser.fftSize };
  });
}

test("physical model reports and plays the pitch of the geometry", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await tapWorkletOutput(page);
  await page.goto("/");
  await loadPreset(page, "Clarinet", /Clarinet-style reed pipe/);

  const panel = page.getByRole("form", { name: "Sound generators" });
  await expect(panel).toContainText(/Sounds\s*14\d\.\d Hz · D3/);
  await expect(panel).toContainText("dB SPL at 1 m");

  const play = page.getByRole("button", { name: /Play preview/ });
  await play.hover();
  await page.mouse.down();
  await page.waitForTimeout(1500);
  const held = await measure(page);
  expect(held.rms).toBeGreaterThan(0.01);
  expect(held.peakHz).toBeGreaterThan(135);
  expect(held.peakHz).toBeLessThan(160);

  // Lifting a finger (key 1 opens the lowest tone hole) raises the note while it sounds.
  await page.keyboard.down("1");
  await page.waitForTimeout(900);
  const fingered = await measure(page);
  expect(fingered.peakHz).toBeGreaterThan(held.peakHz * 1.04);
  await page.keyboard.up("1");

  await page.mouse.up();
  await page.waitForTimeout(1200);
  expect((await measure(page)).rms).toBeLessThan(held.rms * 0.2);
  await expect(panel).not.toContainText("cannot run the live physical model");
  expect(errors).toEqual([]);
});

test("train horn bells are cut to the documented chord", async ({ page }) => {
  await page.goto("/");
  await loadPreset(page, "K5LA", /K5LA/);
  const panel = page.getByRole("form", { name: "Sound generators" });
  for (const note of ["D#4", "F#4", "G#4", "B4", "D#5"]) {
    await expect(panel).toContainText(new RegExp(`Hz · ${note.replace("#", "\\#")} [+−]\\d+¢`));
  }
});

test("a real-horn preset is compared against its published notes and recording", async ({ page }) => {
  await page.goto("/");
  await loadPreset(page, "K5LA", /Nathan AirChime K5LA/);
  const match = page.getByRole("region", { name: "Match to the real horn" });
  await expect(match).toBeVisible({ timeout: 20_000 });
  const table = match.getByRole("table");
  // Five bells plus the header row, with both published and recorded columns.
  await expect(table.getByRole("row")).toHaveCount(6);
  await expect(table.getByRole("columnheader", { name: "vs published" })).toBeVisible();
  await expect(table.getByRole("columnheader", { name: "vs recording" })).toBeVisible();
  await expect(table.getByRole("row").nth(1)).toContainText("311.1");
  await expect(match.getByRole("status")).toContainText(/in tune with the real horn/);
  await expect(match.getByRole("link", { name: /Train Horn Acoustics/ })).toBeVisible();
});

test("a signal pattern rewrites the timeline for a siren", async ({ page }) => {
  await page.goto("/");
  await loadPreset(page, "Thunderbolt", /Thunderbolt/);
  await page.getByRole("tab", { name: "Timeline" }).click();
  const editor = page.getByRole("region", { name: "Timeline editor" });
  await editor.getByLabel("Signal pattern").selectOption("siren-attack");
  await editor.getByRole("button", { name: "Apply pattern" }).click();
  await expect(editor.getByRole("status")).toContainText("Siren: attack (wailing) written to the timeline (44 s)");
  await expect(editor.getByLabel("Duration seconds")).toHaveValue("44");
  await editor.getByLabel("Signal pattern").selectOption("grade-crossing");
  await editor.getByRole("button", { name: "Apply pattern" }).click();
  await expect(editor.getByLabel("Duration seconds")).toHaveValue("16");
});
