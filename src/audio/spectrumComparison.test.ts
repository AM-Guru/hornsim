import { presetDesigns } from "../presets/presets";
import { runAcousticSimulation } from "../physics/solver";
import { deriveHornVoice } from "./brass";
import { createPreviewPlan } from "./synthesis";
import { renderPreviewPlanToPcm } from "./wav";
import { compareHarmonicLevels, computeMagnitudeSpectrum, extractHarmonicLevelsDb, spectralCentroidHz } from "./spectrumAnalysis";
import { spectrumReferences, findSpectrumReference, type SpectrumReference } from "./spectralReference";

// The control experiment: play the notes a real, tagged trumpet plays (the
// five-note open-ladder series Bb3/F4/Bb4/D5/F5), render our synthesis to
// PCM, run the SAME Fourier analysis that measured the recordings, and
// compare number-to-number — envelope shape AND intonation.
describe("synthesized trumpet vs measured control spectra", () => {
  function measureSynthesizedTrumpet(control: SpectrumReference) {
    const trumpet = structuredClone(presetDesigns.find((preset) => preset.id === "preset-trumpet")!);
    trumpet.emitters[0].airflowPressed = true;
    const result = runAcousticSimulation(trumpet);
    // Lip-lock onto the resonance nearest the control note (all controls in
    // the series are open-horn notes).
    let nearest = 0;
    result.modes.forEach((mode, index) => {
      if (Math.abs(mode.frequencyHz - control.concertFundamentalHz) < Math.abs(result.modes[nearest].frequencyHz - control.concertFundamentalHz)) {
        nearest = index;
      }
    });
    trumpet.embouchure = { enabled: true, partialIndex: nearest };
    const voice = deriveHornVoice(result, trumpet, 1);
    const fundamental = voice.harmonicVoice!.fundamentalHz;
    const pcm = renderPreviewPlanToPcm(createPreviewPlan(result, trumpet), 44100);
    const spectrum = computeMagnitudeSpectrum(pcm, 44100, 8192);
    return {
      fundamental,
      intonationCents: 1200 * Math.log2(fundamental / control.concertFundamentalHz),
      measuredDb: extractHarmonicLevelsDb(spectrum, fundamental, control.harmonicLevelsDb.length),
      centroid: spectralCentroidHz(spectrum)
    };
  }

  const measurements = spectrumReferences.map((control) => ({ control, ...measureSynthesizedTrumpet(control) }));

  it("prints the register-wide comparison table", () => {
    for (const m of measurements) {
      const comparison = compareHarmonicLevels(m.measuredDb, m.control.harmonicLevelsDb);
      console.log(
        `${m.control.noteName.padEnd(14)} control ${m.control.concertFundamentalHz.toFixed(1)} Hz · ours ${m.fundamental.toFixed(1)} Hz (${m.intonationCents >= 0 ? "+" : ""}${m.intonationCents.toFixed(0)}c) · ` +
        `envelope mean |Δ| ${comparison.meanAbsDeltaDb.toFixed(1)} dB · centroid ${m.centroid.toFixed(0)} vs ${m.control.spectralCentroidHz}`
      );
    }
    expect(measurements).toHaveLength(5);
  });

  it("keeps the open-horn ladder within playable reach of every control note", () => {
    // Intonation of the bore itself: the solved resonance nearest each real
    // note. With the Bessel bell and tuned slide the whole open ladder lands
    // within ±40 cents of the tagged recordings.
    for (const m of measurements) {
      expect(Math.abs(m.intonationCents)).toBeLessThan(40);
    }
  });

  it("matches every control's harmonic envelope within tolerance", () => {
    let worst = 0;
    let total = 0;
    for (const m of measurements) {
      const comparison = compareHarmonicLevels(m.measuredDb, m.control.harmonicLevelsDb);
      worst = Math.max(worst, comparison.meanAbsDeltaDb);
      total += comparison.meanAbsDeltaDb;
    }
    const registerMean = total / measurements.length;
    console.log(`register mean ${registerMean.toFixed(2)} dB · worst note ${worst.toFixed(2)} dB`);
    expect(registerMean).toBeLessThan(6);
    expect(worst).toBeLessThan(9);
  });

  it("peaks the high-register notes at (or next to) the real horn's peak harmonic", () => {
    // Real single recordings carry formant ripple, so the peak may sit one
    // harmonic away — but never back on a flat fundamental-dominant spectrum.
    for (const m of measurements) {
      if (m.control.concertFundamentalHz < 550) continue;
      expect(Math.abs(m.measuredDb.indexOf(0) - m.control.harmonicLevelsDb.indexOf(0))).toBeLessThanOrEqual(1);
    }
  });

  it("keeps the low note harmonically rich like the measured Bb3", () => {
    // The real Bb3 is nearly flat h1-h7 (fundamental only -2.2 dB): the synth
    // must not thin the fundamental into an organ-like upper-partial stack.
    const bb3 = measurements[0];
    expect(bb3.measuredDb[0]).toBeGreaterThan(-8);
  });

  it("finds the nearest control spectrum for the played note", () => {
    const trumpet = presetDesigns.find((preset) => preset.id === "preset-trumpet")!;
    expect(findSpectrumReference(trumpet, 700)?.id).toBe("trumpet-f5-open");
    expect(findSpectrumReference(trumpet, 240)?.id).toBe("trumpet-bb3-open");
    expect(findSpectrumReference(trumpet, 470)?.id).toBe("trumpet-bb4-open");
  });
});
