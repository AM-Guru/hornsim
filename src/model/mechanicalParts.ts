import type { AcousticDesign, MechanicalPart, MechanicalPartKind } from "./types";

export const MECHANICAL_PART_KINDS: MechanicalPartKind[] = [
  "fan",
  "turbine",
  "piston",
  "compression-chamber",
  "ball-whistle",
  "deflector",
  "cavity"
];

export const MECHANICAL_PART_KIND_LABELS: Record<MechanicalPartKind, string> = {
  fan: "Fan",
  turbine: "Turbine",
  piston: "Piston",
  "compression-chamber": "Compression chamber",
  "ball-whistle": "Ball whistle",
  deflector: "Deflector",
  cavity: "Cavity"
};

export function isMovingPartKind(kind: MechanicalPartKind): boolean {
  return kind !== "deflector" && kind !== "cavity";
}

export function isRotaryPartKind(kind: MechanicalPartKind): boolean {
  return kind === "fan" || kind === "turbine";
}

export function isReciprocatingPartKind(kind: MechanicalPartKind): boolean {
  return kind === "piston" || kind === "compression-chamber";
}

export function resolveMechanicalParts(design: Pick<AcousticDesign, "mechanicalParts">): MechanicalPart[] {
  return design.mechanicalParts ?? [];
}

export function createMechanicalPart(kind: MechanicalPartKind, segmentId: string, index: number, materialId: string): MechanicalPart {
  const base: MechanicalPart = {
    id: `part-${kind}-${index}`,
    label: `${MECHANICAL_PART_KIND_LABELS[kind]} ${index}`,
    kind,
    segmentId,
    enabled: true,
    materialId,
    bladeCount: 6,
    rpm: 1800,
    strokeMeters: 0.03,
    cycleRateHz: 8,
    ballDiameterMeters: 0.009,
    chamberDiameterMeters: 0.016,
    blockedFraction: 0.35,
    cavityVolumeM3: 0.00006,
    neckRadiusMeters: 0.004,
    neckLengthMeters: 0.008,
    // New parts free-run (audible immediately). Binding a key afterwards makes
    // the part run only while that key is held.
    keyBinding: "",
    pressed: false,
    accelerationMs: 350,
    stopMs: 600,
    motionCurve: "ease-in-out",
    grime: { amount: 0, character: "dust" }
  };
  if (kind === "turbine") return { ...base, bladeCount: 18, rpm: 9000, accelerationMs: 900, stopMs: 1500 };
  if (kind === "piston") return { ...base, cycleRateHz: 10, strokeMeters: 0.05 };
  if (kind === "compression-chamber") return { ...base, cycleRateHz: 3, strokeMeters: 0.08 };
  return base;
}

// Base drive rate for a part in Hz. Rotary parts spin (rev/s), reciprocating
// parts cycle; the whistle ball's orbit rate comes from the airflow (see
// physics/mechanics), and static parts do not move.
export function partBaseRateHz(part: MechanicalPart): number {
  if (isRotaryPartKind(part.kind)) return Math.max(0, part.rpm) / 60;
  if (isReciprocatingPartKind(part.kind)) return Math.max(0, part.cycleRateHz);
  return 0;
}

export function setPartPressed(part: MechanicalPart, pressed: boolean): MechanicalPart {
  if (!isMovingPartKind(part.kind)) return part;
  return { ...part, pressed };
}

export function getNextPartIndex(parts: MechanicalPart[], kind: MechanicalPartKind): number {
  const pattern = new RegExp(`^part-${kind}-(\\d+)$`);
  const indexes = parts
    .map((part) => pattern.exec(part.id)?.[1])
    .filter((value): value is string => Boolean(value))
    .map((value) => Number(value));
  return Math.max(0, ...indexes) + 1;
}
