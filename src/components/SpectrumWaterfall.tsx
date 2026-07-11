import { useEffect, useRef, useState } from "react";
import type { AcousticDesign } from "../model/types";
import type { SimulationResult } from "../physics/solver";
import { deriveHornVoice } from "../audio/brass";
import { compareHarmonicLevels } from "../audio/spectrumAnalysis";
import { findSpectrumReference, type SpectrumReference } from "../audio/spectralReference";

export type SpectrumFrameSource = (target: Uint8Array) => { sampleRate: number; binCount: number } | null;

interface Props {
  design: AcousticDesign;
  result: SimulationResult;
  getSpectrumFrame?: SpectrumFrameSource;
}

const MAX_FREQUENCY_HZ = 4200;
const COLUMNS = 168;
const ROWS = 36;
const ROW_INTERVAL_MS = 55;
// AnalyserNode byte scaling defaults: 0 => -100 dBFS, 255 => -30 dBFS.
const BYTE_MIN_DB = -100;
const BYTE_MAX_DB = -30;

// The sound as a 3D structure: time (depth) x frequency (width) x level
// (height). Live frames come from the engine's output analyser — the same
// meter also sees an attached reference recording, so real instrument and
// synthesis can be compared on the same display. When nothing is sounding,
// the planned spectrum (the voice the design would produce) is shown instead.
export function SpectrumWaterfall({ design, result, getSpectrumFrame }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [readout, setReadout] = useState<{ live: boolean; comparison: string }>({ live: false, comparison: "" });

  const voice = deriveHornVoice(result, design, 1);
  const playedFundamentalHz = voice.harmonicVoice?.fundamentalHz;
  const reference = findSpectrumReference(design, playedFundamentalHz);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext?.("2d") ?? null;
    let lastRowAt = 0;
    let lastReadoutAt = 0;
    const rows: Float32Array[] = [];
    const bins = new Uint8Array(4096);

    const plannedPartials = voice.partials
      .filter((partial) => partial.frequencyHz <= MAX_FREQUENCY_HZ)
      .map((partial) => ({ frequencyHz: partial.frequencyHz, gain: partial.gain }));

    function sampleLiveRow(frame: { sampleRate: number; binCount: number }): Float32Array {
      const row = new Float32Array(COLUMNS);
      for (let column = 0; column < COLUMNS; column += 1) {
        const frequency = (column / (COLUMNS - 1)) * MAX_FREQUENCY_HZ;
        const bin = Math.min(frame.binCount - 1, Math.round((frequency / (frame.sampleRate / 2)) * frame.binCount));
        const db = BYTE_MIN_DB + (bins[bin] / 255) * (BYTE_MAX_DB - BYTE_MIN_DB);
        row[column] = dbToUnit(db - BYTE_MAX_DB);
      }
      return row;
    }

    let wasLive = false;
    function tick(timestamp: number) {
      if (!context || !canvas) return;
      const frame = getSpectrumFrame?.(bins) ?? null;
      // Decayed analyser bins linger near zero after a note stops; require
      // real signal before treating the meter as live.
      let maxByte = 0;
      for (let i = 0; i < bins.length; i += 1) maxByte = Math.max(maxByte, bins[i]);
      const live = frame !== null && maxByte > 8;
      if (live !== wasLive) {
        wasLive = live;
        rows.length = 0; // fresh history on every idle/live transition
      }
      if (live && frame && timestamp - lastRowAt >= ROW_INTERVAL_MS) {
        lastRowAt = timestamp;
        rows.push(sampleLiveRow(frame));
        if (rows.length > ROWS) rows.shift();
      }
      if (live) {
        drawWaterfall(context, canvas, rows, reference);
      } else {
        // Idle: no time is flowing, so no waterfall — the planned resonances
        // draw as slim markers on a baseline, clearly a plan rather than a
        // signal. The 3D history appears the moment live audio does.
        drawIdleMarkers(context, canvas, plannedPartials, reference);
      }
      if (timestamp - lastReadoutAt > 500) {
        lastReadoutAt = timestamp;
        setReadout(buildReadout(live, frame, bins, voice, reference));
      }
    }

    // A plain interval instead of requestAnimationFrame: rAF freezes in
    // hidden/occluded tabs, and the analyser should keep metering (and the
    // readout keep comparing) even when the window is not front-most.
    tick(performance.now());
    const timer = setInterval(() => tick(performance.now()), 40);
    return () => clearInterval(timer);
    // The voice/reference derive from design+result; rebuild the loop on change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [design, result, getSpectrumFrame]);

  return (
    <section className="viz-panel spectrum-waterfall" aria-label="3D output spectrum">
      <div className="viz-head">
        <h3>Output spectrum (3D)</h3>
        <span className="viz-note">
          depth = time · width = frequency (0–{(MAX_FREQUENCY_HZ / 1000).toFixed(1)} kHz) · height = level
          {reference ? " · ◆ = measured control spectrum" : ""}
        </span>
      </div>
      <canvas ref={canvasRef} width={860} height={300} role="img" aria-label="Spectrum waterfall" />
      <div className="spectrum-readout" aria-live="polite">
        <span className={`spectrum-source${readout.live ? " live" : ""}`}>
          {readout.live ? "● live output" : "○ planned spectrum — press ▶ Play (or the reference recording) for the live signal"}
        </span>
        {playedFundamentalHz !== undefined && (
          <span className="spectrum-tuner" aria-label="Tuner">♪ {describePitch(playedFundamentalHz)}</span>
        )}
        {reference && (
          <span className="spectrum-comparison">
            Control: {reference.label} ({reference.dynamics}, f₀ {reference.concertFundamentalHz.toFixed(0)} Hz) · {readout.comparison}
          </span>
        )}
      </div>
    </section>
  );
}

// Tuner readout: the played fundamental as its nearest equal-temperament note
// plus the deviation in cents — intonation made visible instead of audible.
function describePitch(frequencyHz: number): string {
  const NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
  const midi = 69 + 12 * Math.log2(Math.max(frequencyHz, 1) / 440);
  const nearest = Math.round(midi);
  const cents = Math.round((midi - nearest) * 100);
  const name = NAMES[((nearest % 12) + 12) % 12];
  const octave = Math.floor(nearest / 12) - 1;
  return `${name}${octave} ${cents >= 0 ? "+" : ""}${cents}c · ${frequencyHz.toFixed(1)} Hz`;
}

// Idle view: the planned resonances as slim luminous markers over a baseline —
// clearly a plan, not a signal. Shares the axis and overlay geometry with the
// live waterfall so the eye doesn't have to re-orient when audio starts.
function drawIdleMarkers(
  context: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  partials: Array<{ frequencyHz: number; gain: number }>,
  reference: SpectrumReference | null
): void {
  const width = canvas.width;
  const height = canvas.height;
  context.clearRect(0, 0, width, height);

  const marginLeft = 46;
  const baseY = height - 34;
  const plotWidth = width - marginLeft - 12;
  const heightScale = baseY - 30;
  const maxGain = Math.max(...partials.map((partial) => partial.gain), 1e-6);

  // Baseline: the quiet stage the markers stand on.
  context.strokeStyle = "rgba(169, 139, 255, 0.35)";
  context.lineWidth = 1;
  context.beginPath();
  context.moveTo(marginLeft, baseY);
  context.lineTo(marginLeft + plotWidth, baseY);
  context.stroke();

  context.save();
  context.shadowColor = "rgba(169, 139, 255, 0.55)";
  context.shadowBlur = 7;
  for (const partial of partials) {
    const x = marginLeft + (partial.frequencyHz / MAX_FREQUENCY_HZ) * plotWidth;
    const relativeDb = 20 * Math.log10(Math.max(partial.gain / maxGain, 1e-4));
    const barHeight = dbToUnit(relativeDb) * heightScale;
    if (barHeight < 2) continue;
    const gradient = context.createLinearGradient(0, baseY - barHeight, 0, baseY);
    gradient.addColorStop(0, "rgba(206, 189, 255, 0.95)");
    gradient.addColorStop(1, "rgba(169, 139, 255, 0.25)");
    context.fillStyle = gradient;
    context.beginPath();
    context.roundRect(x - 1.25, baseY - barHeight, 2.5, barHeight, 1.25);
    context.fill();
  }
  context.restore();

  drawFrequencyAxis(context, marginLeft, plotWidth, baseY);
  drawReferenceOverlay(context, reference, marginLeft, plotWidth, baseY, heightScale);
}

// Map dB (relative to the loudest content) onto display height 0..1.
function dbToUnit(relativeDb: number): number {
  return Math.max(0, Math.min(1, (relativeDb + 56) / 56));
}

function drawWaterfall(
  context: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  rows: Float32Array[],
  reference: SpectrumReference | null
): void {
  const width = canvas.width;
  const height = canvas.height;
  context.clearRect(0, 0, width, height);

  const marginLeft = 46;
  const baseY = height - 34;
  const depth = Math.max(rows.length, 1);
  // Deeper stacks recede more gently so the oldest row's tallest peak still
  // fits inside the canvas instead of clipping off the top.
  const rowRise = Math.min(3.4, 150 / depth);
  const rowShift = Math.min(1.7, 75 / depth);
  const plotWidth = width - marginLeft - depth * rowShift - 12;
  const heightScale = baseY - depth * rowRise - 24;

  const tracePath = (row: Float32Array, originX: number, originY: number) => {
    context.beginPath();
    context.moveTo(originX, originY);
    for (let column = 0; column < COLUMNS; column += 1) {
      const x = originX + (column / (COLUMNS - 1)) * plotWidth;
      context.lineTo(x, originY - row[column] * heightScale);
    }
    context.lineTo(originX + plotWidth, originY);
  };

  // Back-to-front so nearer rows occlude farther ones.
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index];
    const age = rows.length - 1 - index; // 0 = newest
    const originX = marginLeft + age * rowShift;
    const originY = baseY - age * rowRise;
    tracePath(row, originX, originY);
    // Opaque fills so nearer moments occlude farther ones.
    context.closePath();
    context.fillStyle = "rgba(24, 20, 32, 0.94)";
    context.fill();
    const emphasis = age === 0 ? 1 : Math.max(0.12, 1 - age / depth);
    context.strokeStyle = age === 0 ? "#ff6ea6" : `rgba(169, 139, 255, ${0.5 * emphasis})`;
    context.lineWidth = age === 0 ? 1.8 : 1;
    context.stroke();
  }

  drawFrequencyAxis(context, marginLeft, plotWidth, baseY);
  drawReferenceOverlay(context, reference, marginLeft, plotWidth, baseY, heightScale);
}

function drawFrequencyAxis(context: CanvasRenderingContext2D, marginLeft: number, plotWidth: number, baseY: number): void {
  context.fillStyle = "rgba(239, 234, 247, 0.45)";
  context.font = "11px Inter, sans-serif";
  context.textAlign = "center";
  for (const frequency of [500, 1000, 2000, 3000, 4000]) {
    const x = marginLeft + (frequency / MAX_FREQUENCY_HZ) * plotWidth;
    context.fillText(frequency >= 1000 ? `${frequency / 1000}k` : `${frequency}`, x, baseY + 16);
    context.strokeStyle = "rgba(239, 234, 247, 0.22)";
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(x, baseY + 2);
    context.lineTo(x, baseY + 6);
    context.stroke();
  }
  context.fillText("Hz", marginLeft + plotWidth + 4, baseY + 16);
}

// Control-spectrum overlay: the measured real-instrument harmonics as
// diamonds at their tagged frequencies and levels.
function drawReferenceOverlay(
  context: CanvasRenderingContext2D,
  reference: SpectrumReference | null,
  marginLeft: number,
  plotWidth: number,
  baseY: number,
  heightScale: number
): void {
  if (!reference) return;
  context.fillStyle = "#cebdff";
  for (let harmonic = 0; harmonic < reference.harmonicLevelsDb.length; harmonic += 1) {
    const frequency = reference.concertFundamentalHz * (harmonic + 1);
    if (frequency > MAX_FREQUENCY_HZ) break;
    const x = marginLeft + (frequency / MAX_FREQUENCY_HZ) * plotWidth;
    const y = baseY - dbToUnit(reference.harmonicLevelsDb[harmonic]) * heightScale;
    context.beginPath();
    context.moveTo(x, y - 4);
    context.lineTo(x + 4, y);
    context.lineTo(x, y + 4);
    context.lineTo(x - 4, y);
    context.closePath();
    context.fill();
  }
}

function buildReadout(
  live: boolean,
  frame: { sampleRate: number; binCount: number } | null,
  bins: Uint8Array,
  voice: ReturnType<typeof deriveHornVoice>,
  reference: SpectrumReference | null
): { live: boolean; comparison: string } {
  if (!reference) return { live, comparison: "" };
  const plannedFundamental = voice.harmonicVoice?.fundamentalHz;
  let measuredDb: number[] | null = null;
  let comparedFundamentalHz: number | undefined;
  if (live && frame && plannedFundamental) {
    // Whichever fundamental is actually sounding wins: ours (synth playing) or
    // the control's (reference recording playing through the same analyser).
    const peakAt = (frequency: number) => {
      const from = Math.max(0, Math.floor(((frequency * 0.97) / (frame.sampleRate / 2)) * frame.binCount));
      const to = Math.min(frame.binCount - 1, Math.ceil(((frequency * 1.03) / (frame.sampleRate / 2)) * frame.binCount));
      let peak = 0;
      for (let bin = from; bin <= to; bin += 1) peak = Math.max(peak, bins[bin]);
      return peak;
    };
    const fundamental = peakAt(reference.concertFundamentalHz) > peakAt(plannedFundamental)
      ? reference.concertFundamentalHz
      : plannedFundamental;
    comparedFundamentalHz = fundamental;
    // Harmonic levels straight off the live analyser at k·f0 (±3%).
    const levels: number[] = [];
    for (let harmonic = 1; harmonic <= reference.harmonicLevelsDb.length; harmonic += 1) {
      const target = fundamental * harmonic;
      if (target > frame.sampleRate / 2) break;
      const from = Math.max(0, Math.floor(((target * 0.97) / (frame.sampleRate / 2)) * frame.binCount));
      const to = Math.min(frame.binCount - 1, Math.ceil(((target * 1.03) / (frame.sampleRate / 2)) * frame.binCount));
      let peak = 0;
      for (let bin = from; bin <= to; bin += 1) peak = Math.max(peak, bins[bin]);
      levels.push(BYTE_MIN_DB + (peak / 255) * (BYTE_MAX_DB - BYTE_MIN_DB));
    }
    const max = Math.max(...levels, BYTE_MIN_DB);
    measuredDb = levels.map((level) => level - max);
  } else if (voice.harmonicVoice) {
    const max = Math.max(...voice.harmonicVoice.amplitudes, 1e-6);
    measuredDb = voice.harmonicVoice.amplitudes.map((amplitude) => 20 * Math.log10(Math.max(amplitude / max, 1e-4)));
    comparedFundamentalHz = plannedFundamental;
  }
  if (!measuredDb) return { live, comparison: "no locked note to compare" };
  // Harmonic envelopes only compare like-for-like when the notes match: a low
  // note's harmonics sample the bell formant at completely different points.
  const centsFromControl = Math.abs(1200 * Math.log2((comparedFundamentalHz ?? reference.concertFundamentalHz) / reference.concertFundamentalHz));
  if (centsFromControl > 350) {
    return {
      live,
      comparison: `control note is ${reference.concertFundamentalHz.toFixed(0)} Hz — climb the partials (.) near it for a like-for-like comparison`
    };
  }
  const comparison = compareHarmonicLevels(measuredDb, reference.harmonicLevelsDb);
  return {
    live,
    comparison: `${live ? "live" : "planned"} vs control: mean |Δ| ${comparison.meanAbsDeltaDb.toFixed(1)} dB across ${comparison.comparedCount} harmonics`
  };
}
