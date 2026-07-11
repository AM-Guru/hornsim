import type { AcousticSegment, Material, Valve, ValveBypass, ValveComponentLayer, ValveKind } from "./types";

export function clampOpenFraction(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export function resolveValveKind(valve: Valve): ValveKind {
  return valve.kind ?? "throttle";
}

export function isBypassValve(valve: Valve): boolean {
  const kind = resolveValveKind(valve);
  return (kind === "piston-bypass" || kind === "rotary-bypass") && valve.bypass !== undefined;
}

// Mid-transition a bypass valve exposes only slivers of both the direct port
// and the loop port — the stuffy, airy "half-valve" sound. 0 at rest or fully
// pressed, 1 at half engagement.
export function computeHalfValveFraction(valve: Valve): number {
  if (!isBypassValve(valve)) return 0;
  const engagement = clampOpenFraction(valve.openFraction);
  return 4 * engagement * (1 - engagement);
}

export function computeValveAreaScale(valve: Valve): number {
  const open = clampOpenFraction(valve.openFraction);
  if (isBypassValve(valve)) {
    // A bypass valve never shuts the horn off — air flows through the direct
    // port at rest and through the loop when pressed. Only the half-valve
    // transition chokes the column.
    return 1 - 0.45 * computeHalfValveFraction(valve);
  }
  if (valve.areaCurve === "equal-percentage") return open * open;
  if (valve.areaCurve === "quick-opening") return Math.sqrt(open);
  return open;
}

// Extra air-column length the valve is currently splicing in. Partial
// engagement interpolates so mid-transition retunes glide instead of jumping.
export function computeEngagedLoopLengthMeters(valve: Valve): number {
  if (!isBypassValve(valve) || !valve.bypass) return 0;
  return Math.max(0, valve.bypass.loopLengthMeters) * clampOpenFraction(valve.openFraction);
}

// How firmly the valve is holding pressure back, for leak-hiss purposes.
// A throttle leaks past its seat while shut; a bypass valve passes air by
// design, so it only hisses around the piston mid-transition (plus a whisper
// of casing blow-by).
export function computeValveClosureWeight(valve: Valve): number {
  if (isBypassValve(valve)) return 0.12 + 0.88 * computeHalfValveFraction(valve);
  return 1 - clampOpenFraction(valve.openFraction);
}

export function createDefaultBypass(hostSegment: AcousticSegment | undefined): ValveBypass {
  const boreRadius = hostSegment
    ? (hostSegment.inletRadiusMeters + hostSegment.outletRadiusMeters) / 2
    : 0.006;
  return {
    positionMeters: (hostSegment?.lengthMeters ?? 0.2) / 2,
    loopLengthMeters: 0.1,
    loopRadiusMeters: boreRadius,
    portRadiusMeters: boreRadius * 0.95,
    casingRadiusMeters: boreRadius * 1.45,
    loopMaterialId: undefined
  };
}

// How far a key press drives the valve, as a fraction of its full travel.
// Defaults to full travel so older designs keep their snap-open behavior.
export function resolvePressTravelFraction(valve: Valve): number {
  const fraction = valve.pressTravelFraction;
  if (fraction === undefined || !Number.isFinite(fraction)) return 1;
  return clampOpenFraction(fraction);
}

export function setValvePressed(valve: Valve, pressed: boolean): Valve {
  return {
    ...valve,
    pressed,
    openFraction: pressed ? resolvePressTravelFraction(valve) : 0
  };
}

// How well the valve seals when closed. A rubber/polymer seal layer conforms
// to the seat and closes tight; bare metal-on-metal (or a stiff seal) leaks a
// little air past the seat, heard as hiss. Returns 0 (perfect) to 1 (worst).
export interface ValveSeal {
  leakFraction: number;
  description: string;
}

const SEALING_CATEGORIES = new Set(["rubber", "polymer", "plastic", "composite"]);

// How precisely the seat is fitted. A lapped-in fit (1) closes most of the
// construction's inherent leak path; a sloppy fit (0) leaves all of it open.
export function resolveSealFit(valve: Valve): number {
  const fit = valve.sealFit;
  if (fit === undefined || !Number.isFinite(fit)) return 0.85;
  return Math.min(1, Math.max(0, fit));
}

export function computeValveSeal(valve: Valve, materials: Material[]): ValveSeal {
  const fit = resolveSealFit(valve);
  // Fit scales the construction's base leak: a tight fit closes up to 90% of it.
  const fitted = (baseLeak: number) => baseLeak * (1 - fit * 0.9);
  const layers = valve.components ?? [];
  const sealLayer = layers.find((layer) => layer.role === "seal");
  if (!sealLayer) {
    return layers.length > 0
      ? { leakFraction: fitted(0.35), description: "Multi-part, metal-on-metal seat — the leakiest construction." }
      : { leakFraction: fitted(0.15), description: "Single-piece valve with a plain machined seat." };
  }
  const material = materials.find((candidate) => candidate.id === sealLayer.materialId);
  if (!material) return { leakFraction: fitted(0.3), description: "Seal material missing." };
  if (SEALING_CATEGORIES.has(material.category)) {
    // Softer (lossier) seal materials conform better to the seat.
    const conformity = Math.min(1, material.dampingLossFactor / 0.1);
    const leakFraction = fitted(0.05 * (1 - conformity * 0.8) + 0.02);
    return { leakFraction, description: `${material.name} insert conforms to the seat.` };
  }
  return { leakFraction: fitted(0.3), description: `${material.name} seal is too stiff to conform — expect leak hiss.` };
}

// Named seal constructions the editor offers. Each maps to a component-layer
// arrangement; "custom" is whatever layers the design already carries.
export type ValveSealDesign =
  | "single-piece"
  | "metal-on-metal"
  | "rubber-gasket"
  | "cork-plug"
  | "oil-film"
  | "custom";

export const VALVE_SEAL_DESIGNS: Array<{ id: Exclude<ValveSealDesign, "custom">; label: string; sealMaterialId?: string }> = [
  { id: "single-piece", label: "Single-piece (machined seat)" },
  { id: "metal-on-metal", label: "Multi-part, metal-on-metal" },
  { id: "rubber-gasket", label: "Multi-part + rubber gasket", sealMaterialId: "nitrile-rubber-gasket" },
  { id: "cork-plug", label: "Multi-part + cork plug", sealMaterialId: "cork" },
  { id: "oil-film", label: "Multi-part + oil film (piston)", sealMaterialId: "valve-oil-film" }
];

export function resolveSealDesign(valve: Valve): ValveSealDesign {
  const layers = valve.components ?? [];
  if (layers.length === 0) return "single-piece";
  const seal = layers.find((layer) => layer.role === "seal");
  if (!seal) return "metal-on-metal";
  const named = VALVE_SEAL_DESIGNS.find((design) => design.sealMaterialId === seal.materialId);
  return named?.id ?? "custom";
}

// Rebuild the valve's component layers for a named seal construction. The body
// keeps its current material (falling back to the host segment's metal).
export function applySealDesign(valve: Valve, designId: Exclude<ValveSealDesign, "custom">, bodyMaterialId: string): ValveComponentLayer[] {
  if (designId === "single-piece") return [];
  const body: ValveComponentLayer = {
    id: `${valve.id}-body`,
    role: "body",
    materialId: (valve.components ?? []).find((layer) => layer.role === "body")?.materialId ?? bodyMaterialId,
    thicknessMeters: 0.006
  };
  const spec = VALVE_SEAL_DESIGNS.find((design) => design.id === designId);
  if (!spec?.sealMaterialId) return [body];
  return [
    body,
    {
      id: `${valve.id}-seal`,
      role: "seal",
      materialId: spec.sealMaterialId,
      thicknessMeters: designId === "oil-film" ? 0.0001 : 0.002
    }
  ];
}

export function createValveComponentLayer(role: ValveComponentLayer["role"], materialId: string, index: number): ValveComponentLayer {
  return {
    id: `valve-layer-${role}-${index}`,
    role,
    materialId,
    thicknessMeters: role === "seal" ? 0.002 : 0.006
  };
}
