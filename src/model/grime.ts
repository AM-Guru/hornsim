import type { GrimeCharacter, GrimeSettings } from "./types";

export const GRIME_CHARACTERS: GrimeCharacter[] = ["dust", "oily", "corrosion", "moisture"];

export function resolveGrime(grime: GrimeSettings | undefined): GrimeSettings {
  if (!grime) return { amount: 0, character: "dust" };
  return {
    amount: clamp01(grime.amount),
    character: GRIME_CHARACTERS.includes(grime.character) ? grime.character : "dust"
  };
}

// Each contaminant fouls a component differently: dust roughens the wall,
// oil films damp it, corrosion does both aggressively, and moisture mostly
// adds mass loading (detune) with some absorption.
interface GrimeProfile {
  roughness: number; // multiplier growth on surface roughness
  damping: number; // additive wall damping at full grime
  noise: number; // broadband crackle/hiss level at full grime
  detune: number; // added per-partial detune spread in cents at full grime
  flatten: number; // fractional pitch drop from deposit mass at full grime
}

const GRIME_PROFILES: Record<GrimeCharacter, GrimeProfile> = {
  dust: { roughness: 14, damping: 0.012, noise: 0.05, detune: 6, flatten: 0.004 },
  oily: { roughness: 3, damping: 0.03, noise: 0.02, detune: 3, flatten: 0.003 },
  corrosion: { roughness: 24, damping: 0.045, noise: 0.07, detune: 9, flatten: 0.008 },
  moisture: { roughness: 5, damping: 0.02, noise: 0.035, detune: 12, flatten: 0.012 }
};

export function grimeRoughnessMultiplier(grime: GrimeSettings | undefined): number {
  const resolved = resolveGrime(grime);
  return 1 + resolved.amount * GRIME_PROFILES[resolved.character].roughness;
}

export function grimeDampingAdd(grime: GrimeSettings | undefined): number {
  const resolved = resolveGrime(grime);
  return resolved.amount * GRIME_PROFILES[resolved.character].damping;
}

export function grimeNoiseLevel(grime: GrimeSettings | undefined): number {
  const resolved = resolveGrime(grime);
  return resolved.amount * GRIME_PROFILES[resolved.character].noise;
}

export function grimeDetuneSpreadCents(grime: GrimeSettings | undefined): number {
  const resolved = resolveGrime(grime);
  return resolved.amount * GRIME_PROFILES[resolved.character].detune;
}

export function grimeFrequencyScale(grime: GrimeSettings | undefined): number {
  const resolved = resolveGrime(grime);
  return 1 - resolved.amount * GRIME_PROFILES[resolved.character].flatten;
}

// Length-weighted aggregate over a set of grimed things, so one filthy short
// gasket does not dominate a long clean bore.
export interface GrimeAggregate {
  amount: number;
  dampingAdd: number;
  noiseLevel: number;
  detuneSpreadCents: number;
  frequencyScale: number;
}

export function aggregateGrime(entries: Array<{ grime: GrimeSettings | undefined; weight: number }>): GrimeAggregate {
  let totalWeight = 0;
  let amount = 0;
  let dampingAdd = 0;
  let noiseLevel = 0;
  let detuneSpreadCents = 0;
  let flatten = 0;
  for (const entry of entries) {
    const weight = Math.max(entry.weight, 0);
    if (weight <= 0) continue;
    totalWeight += weight;
    amount += resolveGrime(entry.grime).amount * weight;
    dampingAdd += grimeDampingAdd(entry.grime) * weight;
    noiseLevel += grimeNoiseLevel(entry.grime) * weight;
    detuneSpreadCents += grimeDetuneSpreadCents(entry.grime) * weight;
    flatten += (1 - grimeFrequencyScale(entry.grime)) * weight;
  }
  if (totalWeight <= 0) return { amount: 0, dampingAdd: 0, noiseLevel: 0, detuneSpreadCents: 0, frequencyScale: 1 };
  return {
    amount: amount / totalWeight,
    dampingAdd: dampingAdd / totalWeight,
    noiseLevel: noiseLevel / totalWeight,
    detuneSpreadCents: detuneSpreadCents / totalWeight,
    frequencyScale: 1 - flatten / totalWeight
  };
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}
