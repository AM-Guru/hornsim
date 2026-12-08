import type { AcousticDesign, AcousticSegment, ToneHole, Valve } from "../../model/types";
import { grimeDampingAdd, grimeFrequencyScale, grimeRoughnessMultiplier } from "../../model/grime";
import { resolveMechanicalParts } from "../../model/mechanicalParts";
import { computeEngagedLoopLengthMeters, computeValveAreaScale, isBypassValve } from "../../model/valves";
import { sampleBoreProfile } from "../boreProfile";
import type { GasProperties } from "../gases";
import { resolveMaterial } from "../materials";
import { isPartEngaged } from "../mechanics";
import { mouthDirectivityGain, radiationImpedanceNormalized } from "./special";

// ---------------------------------------------------------------------------
// The linear acoustics of everything downstream of a sound generator, solved
// in the frequency domain. The bore is a tree of lossy transmission-line
// slices (Webster's horn equation in transfer-matrix form) with:
//   - visco-thermal boundary-layer losses (frequency and radius dependent),
//   - a yielding wall: the tube's breathing compliance and ring resonance,
//     set by the wall material's modulus, density, loss factor, and thickness,
//   - side branches: tone holes and Helmholtz cavities (shunt admittances),
//   - constrictions: valve ports, throttles, deflectors,
//   - engaged valve slide loops spliced into the column,
//   - junctions (parallel branches) and open (radiating) or stopped ends.
// It yields the input impedance at the generator and the transfer from the
// generator's flow to the volume flow leaving every opening, which together
// fix both what the generator "feels" and what a listener hears.
// ---------------------------------------------------------------------------

interface DuctElement {
  kind: "duct";
  lengthMeters: number;
  radiusMeters: number;
  // Wall breathing compliance per unit length (m^2/Pa) and ring resonance.
  wallCompliance: number;
  ringOmega: number;
  wallLoss: number;
  roughnessMeters: number;
  extraLoss: number;
  soundSpeedScale: number;
}

interface HoleElement {
  kind: "hole";
  radiusMeters: number;
  chimneyMeters: number;
  open: boolean;
}

interface CavityElement {
  kind: "cavity";
  volumeM3: number;
  neckRadiusMeters: number;
  neckLengthMeters: number;
}

type BoreElement = DuctElement | HoleElement | CavityElement;

type BoreEnd =
  | { kind: "open"; radiusMeters: number; flange: number; nodeId: string }
  | { kind: "closed" }
  | { kind: "junction"; children: BoreBranch[] };

export interface BoreBranch {
  elements: BoreElement[];
  end: BoreEnd;
}

export interface BoreTree {
  root: BoreBranch;
  throatRadiusMeters: number;
  // Tube length along the main path (first child at each junction).
  mainPathLengthMeters: number;
  // Length-equivalent of the narrow part of the bore for nonlinear wave
  // steepening: the integral of r_throat / r(x) along the main path.
  steepeningLengthMeters: number;
  mouthRadiiMeters: number[];
  segmentIds: string[];
}

const MIN_RADIUS = 0.0006;

export function resolveToneHoleOpen(hole: ToneHole): boolean {
  return hole.pressed ? !hole.open : hole.open;
}

export function buildBoreTree(design: AcousticDesign, startSegmentId: string): BoreTree | null {
  const start = design.segments.find((segment) => segment.id === startSegmentId);
  if (!start) return null;
  const segmentsByFrom = new Map<string, AcousticSegment[]>();
  for (const segment of design.segments) {
    const list = segmentsByFrom.get(segment.fromNodeId) ?? [];
    list.push(segment);
    segmentsByFrom.set(segment.fromNodeId, list);
  }
  const nodesById = new Map(design.nodes.map((node) => [node.id, node]));
  const valvesBySegment = new Map<string, Valve[]>();
  for (const valve of design.valves) {
    const list = valvesBySegment.get(valve.segmentId) ?? [];
    list.push(valve);
    valvesBySegment.set(valve.segmentId, list);
  }
  const parts = resolveMechanicalParts(design).filter((part) => isPartEngaged(part));
  const segmentIds: string[] = [];
  const mouthRadii: number[] = [];

  function walk(segment: AcousticSegment, visited: Set<string>): BoreBranch {
    const elements: BoreElement[] = [];
    let current: AcousticSegment | undefined = segment;
    let end: BoreEnd = { kind: "closed" };
    while (current) {
      visited.add(current.id);
      segmentIds.push(current.id);
      pushSegmentElements(elements, design, current, valvesBySegment.get(current.id) ?? [], parts);
      const node = nodesById.get(current.toNodeId);
      const outgoing: AcousticSegment[] = (segmentsByFrom.get(current.toNodeId) ?? []).filter((candidate) => !visited.has(candidate.id));
      if (outgoing.length === 0) {
        if (node?.role === "cap") {
          end = { kind: "closed" };
        } else {
          const radius = Math.max(lastDuctRadius(elements), MIN_RADIUS);
          mouthRadii.push(radius);
          end = { kind: "open", radiusMeters: radius, flange: clamp(current.mouthFlange ?? 0, 0, 1), nodeId: current.toNodeId };
        }
        current = undefined;
      } else if (outgoing.length === 1) {
        current = outgoing[0];
      } else {
        end = { kind: "junction", children: outgoing.map((child) => walk(child, new Set(visited))) };
        current = undefined;
      }
    }
    return { elements, end };
  }

  const root = walk(start, new Set());
  const throatRadius = firstDuctRadius(root);
  let mainLength = 0;
  let steepeningLength = 0;
  let branch: BoreBranch | undefined = root;
  while (branch) {
    for (const element of branch.elements) {
      if (element.kind !== "duct") continue;
      mainLength += element.lengthMeters;
      steepeningLength += element.lengthMeters * Math.min(1, throatRadius / element.radiusMeters);
    }
    branch = branch.end.kind === "junction" ? branch.end.children[0] : undefined;
  }
  return {
    root,
    throatRadiusMeters: throatRadius,
    mainPathLengthMeters: mainLength,
    steepeningLengthMeters: steepeningLength,
    mouthRadiiMeters: mouthRadii,
    segmentIds
  };
}

function firstDuctRadius(branch: BoreBranch): number {
  for (const element of branch.elements) {
    if (element.kind === "duct") return element.radiusMeters;
  }
  if (branch.end.kind === "junction" && branch.end.children.length > 0) return firstDuctRadius(branch.end.children[0]);
  return 0.01;
}

function lastDuctRadius(elements: BoreElement[]): number {
  for (let i = elements.length - 1; i >= 0; i -= 1) {
    const element = elements[i];
    if (element.kind === "duct") return element.radiusMeters;
  }
  return 0.01;
}

function pushSegmentElements(
  elements: BoreElement[],
  design: AcousticDesign,
  segment: AcousticSegment,
  valves: Valve[],
  parts: ReturnType<typeof resolveMechanicalParts>
): void {
  const length = Math.max(segment.lengthMeters, 0.0005);
  const material = resolveMaterial(design.materials, segment.materialId);
  const thickness = Math.max(segment.wallThicknessMeters, 0.00005);
  const plateModulus = Math.max(material.youngsModulusPa, 1e5) / Math.max(1 - material.poissonRatio ** 2, 0.2);
  const wallLoss = Math.max(material.dampingLossFactor, 0.0002) + grimeDampingAdd(segment.grime);
  const roughness = Math.max(segment.roughnessMeters, 0) * grimeRoughnessMultiplier(segment.grime);
  const soundSpeedScale = grimeFrequencyScale(segment.grime);
  const extraLoss = grimeDampingAdd(segment.grime) * 30;

  const sampleCount = clamp(Math.ceil(length / 0.002), 16, 900);
  const profile = sampleBoreProfile(segment, Math.max(48, sampleCount));
  const minX = profile[0]?.xMeters ?? 0;
  const maxX = profile[profile.length - 1]?.xMeters ?? 1;
  const span = Math.max(maxX - minX, 1e-6);
  const dx = length / sampleCount;

  const bypassValves = valves.filter((valve) => isBypassValve(valve) && valve.bypass);
  // A throttle valve mounted in the sounding bore is an orifice across the
  // first centimeter of its host segment.
  const throttleScale = valves
    .filter((valve) => !isBypassValve(valve))
    .reduce((scale, valve) => scale * clamp(computeValveAreaScale(valve), 0.0004, 1), 1);
  const segmentParts = parts.filter((part) => part.segmentId === segment.id);
  const deflectorScale = segmentParts
    .filter((part) => part.kind === "deflector")
    .reduce((scale, part) => scale * clamp(1 - part.blockedFraction, 0.02, 1), 1);

  // Things that sit at a point along the segment, spliced in as we pass them.
  interface PointInsert {
    x: number;
    emit: () => void;
  }
  const inserts: PointInsert[] = [];
  for (const valve of bypassValves) {
    const bypass = valve.bypass;
    if (!bypass) continue;
    inserts.push({
      x: clamp(bypass.positionMeters, 0, length),
      emit: () => {
        const engaged = computeEngagedLoopLengthMeters(valve);
        if (engaged <= 0.0005) return;
        const loopMaterial = bypass.loopMaterialId ? resolveMaterial(design.materials, bypass.loopMaterialId) : material;
        const loopRadius = Math.max(bypass.loopRadiusMeters, MIN_RADIUS);
        const loopPlate = Math.max(loopMaterial.youngsModulusPa, 1e5) / Math.max(1 - loopMaterial.poissonRatio ** 2, 0.2);
        elements.push({
          kind: "duct",
          lengthMeters: engaged,
          radiusMeters: loopRadius,
          wallCompliance: (2 * Math.PI * loopRadius ** 3) / (loopPlate * thickness),
          ringOmega: Math.sqrt(loopPlate / Math.max(loopMaterial.densityKgM3, 1)) / loopRadius,
          wallLoss: Math.max(loopMaterial.dampingLossFactor, 0.0002) + grimeDampingAdd(valve.grime),
          roughnessMeters: roughness,
          extraLoss,
          soundSpeedScale
        });
      }
    });
  }
  for (const hole of segment.toneHoles ?? []) {
    inserts.push({
      x: clamp(hole.positionMeters, 0, length),
      emit: () => {
        elements.push({
          kind: "hole",
          radiusMeters: Math.max(hole.radiusMeters, 0.0003),
          chimneyMeters: Math.max(hole.chimneyMeters, 0.0003),
          open: resolveToneHoleOpen(hole)
        });
      }
    });
  }
  for (const part of segmentParts) {
    if (part.kind !== "cavity") continue;
    inserts.push({
      x: length / 2,
      emit: () => {
        elements.push({ kind: "cavity", volumeM3: part.cavityVolumeM3, neckRadiusMeters: part.neckRadiusMeters, neckLengthMeters: part.neckLengthMeters });
      }
    });
  }
  inserts.sort((left, right) => left.x - right.x);
  let nextInsert = 0;

  let runRadius = 0;
  let runLength = 0;
  let runAreaLength = 0;
  const flush = () => {
    if (runLength <= 0) return;
    // Equal-volume radius of the merged run.
    const radius = Math.sqrt(runAreaLength / runLength / Math.PI);
    elements.push({
      kind: "duct",
      lengthMeters: runLength,
      radiusMeters: radius,
      wallCompliance: (2 * Math.PI * radius ** 3) / (plateModulus * thickness),
      ringOmega: Math.sqrt(plateModulus / Math.max(material.densityKgM3, 1)) / radius,
      wallLoss,
      roughnessMeters: roughness,
      extraLoss,
      soundSpeedScale
    });
    runLength = 0;
    runAreaLength = 0;
  };

  for (let i = 0; i < sampleCount; i += 1) {
    const t = (i + 0.5) / sampleCount;
    const x = t * length;
    while (nextInsert < inserts.length && inserts[nextInsert].x <= x) {
      flush();
      inserts[nextInsert].emit();
      nextInsert += 1;
    }
    let radius = Math.max(radiusAt(profile, minX + t * span), MIN_RADIUS);
    for (const valve of bypassValves) {
      const bypass = valve.bypass;
      if (bypass && Math.abs(x - bypass.positionMeters) <= Math.max(bypass.casingRadiusMeters, 0.001)) {
        radius = Math.min(radius, Math.max(bypass.portRadiusMeters, MIN_RADIUS));
      }
    }
    if (throttleScale < 1 && x <= 0.01) radius = Math.max(MIN_RADIUS * 0.5, radius * Math.sqrt(throttleScale));
    if (deflectorScale < 1 && Math.abs(x - length / 2) <= 0.004) radius = Math.max(MIN_RADIUS, radius * Math.sqrt(deflectorScale));
    if (runLength > 0 && Math.abs(radius - runRadius) > runRadius * 0.012) flush();
    if (runLength === 0) runRadius = radius;
    runLength += dx;
    runAreaLength += Math.PI * radius * radius * dx;
  }
  flush();
  while (nextInsert < inserts.length) {
    inserts[nextInsert].emit();
    nextInsert += 1;
  }
}

function radiusAt(profile: Array<{ xMeters: number; radiusMeters: number }>, xMeters: number): number {
  if (profile.length === 0) return 0.01;
  if (xMeters <= profile[0].xMeters) return profile[0].radiusMeters;
  const last = profile[profile.length - 1];
  if (xMeters >= last.xMeters) return last.radiusMeters;
  // Profiles are uniformly sampled, so index directly.
  const span = last.xMeters - profile[0].xMeters;
  const position = ((xMeters - profile[0].xMeters) / span) * (profile.length - 1);
  const index = Math.min(profile.length - 2, Math.floor(position));
  const local = position - index;
  return profile[index].radiusMeters + (profile[index + 1].radiusMeters - profile[index].radiusMeters) * local;
}

// ---------------------------------------------------------------------------
// Frequency-domain evaluation
// ---------------------------------------------------------------------------

export interface BoreResponse {
  frequenciesHz: Float64Array;
  // Input impedance at the generator plane, Pa s / m^3.
  zRe: Float64Array;
  zIm: Float64Array;
  // Directivity-weighted sum of the volume flow leaving every opening, per
  // unit volume flow entering at the generator.
  tRe: Float64Array;
  tIm: Float64Array;
}

export interface BoreEvaluationOptions {
  // Listener angle off the mouth axis, radians.
  offAxisRadians?: number;
  // Lumped impedance in series at the generator plane (e.g. the mouth window
  // of a flue pipe), described by an acoustic mass and its opening radius.
  seriesMouth?: { radiusMeters: number; lengthMeters: number };
}

const PRANDTL_SQRT = Math.sqrt(0.71);

export function evaluateBore(tree: BoreTree, gas: GasProperties, frequenciesHz: Float64Array, options: BoreEvaluationOptions = {}): BoreResponse {
  const count = frequenciesHz.length;
  const response: BoreResponse = {
    frequenciesHz,
    zRe: new Float64Array(count),
    zIm: new Float64Array(count),
    tRe: new Float64Array(count),
    tIm: new Float64Array(count)
  };
  const offAxis = options.offAxisRadians ?? 0;
  const out = new Float64Array(4);
  for (let index = 0; index < count; index += 1) {
    const frequency = Math.max(frequenciesHz[index], 0.5);
    evaluateBranch(tree.root, gas, 2 * Math.PI * frequency, offAxis, out);
    let zRe = out[0];
    let zIm = out[1];
    if (options.seriesMouth) {
      const omega = 2 * Math.PI * frequency;
      const radius = Math.max(options.seriesMouth.radiusMeters, 0.0005);
      const area = Math.PI * radius * radius;
      const ka = (omega / gas.speedOfSoundMS) * radius;
      const zc = (gas.densityKgM3 * gas.speedOfSoundMS) / area;
      const radiation = radiationImpedanceNormalized(ka, 0.5);
      zRe += zc * radiation.re;
      zIm += zc * radiation.im + (omega * gas.densityKgM3 * options.seriesMouth.lengthMeters) / area;
    }
    response.zRe[index] = zRe;
    response.zIm[index] = zIm;
    response.tRe[index] = out[2];
    response.tIm[index] = out[3];
  }
  return response;
}

// Writes [zRe, zIm, tRe, tIm] for the branch input into `out`.
function evaluateBranch(branch: BoreBranch, gas: GasProperties, omega: number, offAxis: number, out: Float64Array): void {
  const rho = gas.densityKgM3;
  const c0 = gas.speedOfSoundMS;
  const mu = gas.dynamicViscosityPaS;
  const gamma = gas.gamma;
  // Downstream state for a unit of terminal quantity.
  let pRe = 0;
  let pIm = 0;
  let uRe = 0;
  let uIm = 0;
  let tRe = 0;
  let tIm = 0;

  const end = branch.end;
  if (end.kind === "open") {
    const area = Math.PI * end.radiusMeters * end.radiusMeters;
    const ka = (omega / c0) * end.radiusMeters;
    const radiation = radiationImpedanceNormalized(ka, end.flange);
    const zc = (rho * c0) / area;
    pRe = zc * radiation.re;
    pIm = zc * radiation.im;
    uRe = 1;
    tRe = mouthDirectivityGain(ka, offAxis);
  } else if (end.kind === "closed") {
    pRe = 1;
  } else {
    let yRe = 0;
    let yIm = 0;
    const childCount = end.children.length;
    const childValues = new Float64Array(childCount * 4);
    const child = new Float64Array(4);
    for (let i = 0; i < childCount; i += 1) {
      evaluateBranch(end.children[i], gas, omega, offAxis, child);
      childValues.set(child, i * 4);
      const denom = child[0] * child[0] + child[1] * child[1] || 1e-30;
      yRe += child[0] / denom;
      yIm -= child[1] / denom;
    }
    const yDenom = yRe * yRe + yIm * yIm || 1e-30;
    const zjRe = yRe / yDenom;
    const zjIm = -yIm / yDenom;
    pRe = zjRe;
    pIm = zjIm;
    uRe = 1;
    for (let i = 0; i < childCount; i += 1) {
      const zRe = childValues[i * 4];
      const zIm = childValues[i * 4 + 1];
      const denom = zRe * zRe + zIm * zIm || 1e-30;
      // share = Zj / Zi : the fraction of junction flow entering child i.
      const shareRe = (zjRe * zRe + zjIm * zIm) / denom;
      const shareIm = (zjIm * zRe - zjRe * zIm) / denom;
      const ctRe = childValues[i * 4 + 2];
      const ctIm = childValues[i * 4 + 3];
      tRe += shareRe * ctRe - shareIm * ctIm;
      tIm += shareRe * ctIm + shareIm * ctRe;
    }
  }

  for (let index = branch.elements.length - 1; index >= 0; index -= 1) {
    const element = branch.elements[index];
    if (element.kind === "duct") {
      const a = element.radiusMeters;
      const area = Math.PI * a * a;
      const c = c0 * element.soundSpeedScale;
      const deltaV = Math.sqrt((2 * mu) / (rho * omega));
      const rough = 1 + 0.5 * Math.min(6, element.roughnessMeters / deltaV) + element.extraLoss;
      const epsV = Math.min(0.9, (deltaV / a) * rough);
      const epsT = Math.min(0.9, deltaV / (a * PRANDTL_SQRT));
      const zScale = (omega * rho) / area;
      const zpRe = zScale * epsV;
      const zpIm = zScale * (1 + epsV);
      const yScale = (omega * area) / (rho * c * c);
      const x = omega / element.ringOmega;
      const dRe = 1 - x * x;
      const dIm = element.wallLoss;
      const dNorm = dRe * dRe + dIm * dIm;
      const wall = omega * element.wallCompliance;
      const ypRe = yScale * (gamma - 1) * epsT + (wall * dIm) / dNorm;
      const ypIm = yScale * (1 + (gamma - 1) * epsT) + (wall * dRe) / dNorm;
      // gamma_p = sqrt(Z'Y'), Zc = sqrt(Z'/Y')
      const prodRe = zpRe * ypRe - zpIm * ypIm;
      const prodIm = zpRe * ypIm + zpIm * ypRe;
      const prodMag = Math.hypot(prodRe, prodIm);
      let gRe = Math.sqrt(Math.max(0, (prodMag + prodRe) / 2));
      let gIm = Math.sqrt(Math.max(0, (prodMag - prodRe) / 2));
      if (prodIm < 0) gIm = -gIm;
      if (gIm < 0) {
        gRe = -gRe;
        gIm = -gIm;
      }
      const yNorm = ypRe * ypRe + ypIm * ypIm || 1e-300;
      const quotRe = (zpRe * ypRe + zpIm * ypIm) / yNorm;
      const quotIm = (zpIm * ypRe - zpRe * ypIm) / yNorm;
      const quotMag = Math.hypot(quotRe, quotIm);
      const zcRe = Math.sqrt(Math.max(0, (quotMag + quotRe) / 2));
      let zcIm = Math.sqrt(Math.max(0, (quotMag - quotRe) / 2));
      if (quotIm < 0) zcIm = -zcIm;

      const alphaL = gRe * element.lengthMeters;
      const betaL = gIm * element.lengthMeters;
      const coshA = Math.cosh(alphaL);
      const sinhA = Math.sinh(alphaL);
      const cosB = Math.cos(betaL);
      const sinB = Math.sin(betaL);
      const chRe = coshA * cosB;
      const chIm = sinhA * sinB;
      const shRe = sinhA * cosB;
      const shIm = coshA * sinB;
      // Zc*sinh and sinh/Zc
      const zsRe = zcRe * shRe - zcIm * shIm;
      const zsIm = zcRe * shIm + zcIm * shRe;
      const zcNorm = zcRe * zcRe + zcIm * zcIm || 1e-300;
      const ysRe = (shRe * zcRe + shIm * zcIm) / zcNorm;
      const ysIm = (shIm * zcRe - shRe * zcIm) / zcNorm;
      const npRe = chRe * pRe - chIm * pIm + zsRe * uRe - zsIm * uIm;
      const npIm = chRe * pIm + chIm * pRe + zsRe * uIm + zsIm * uRe;
      const nuRe = ysRe * pRe - ysIm * pIm + chRe * uRe - chIm * uIm;
      const nuIm = ysRe * pIm + ysIm * pRe + chRe * uIm + chIm * uRe;
      pRe = npRe;
      pIm = npIm;
      uRe = nuRe;
      uIm = nuIm;
    } else if (element.kind === "hole") {
      const b = element.radiusMeters;
      const holeArea = Math.PI * b * b;
      let yRe: number;
      let yIm: number;
      if (element.open) {
        const kb = (omega / c0) * b;
        const effectiveLength = element.chimneyMeters + 1.5 * b;
        const deltaV = Math.sqrt((2 * mu) / (rho * omega));
        const zRe = ((rho * c0) / holeArea) * (0.25 * kb * kb + (deltaV / b) * (omega / c0) * element.chimneyMeters * 2 + 0.002);
        const zIm = (omega * rho * effectiveLength) / holeArea;
        const denom = zRe * zRe + zIm * zIm;
        yRe = zRe / denom;
        yIm = -zIm / denom;
        // The open hole radiates the flow it vents.
        const flowRe = yRe * pRe - yIm * pIm;
        const flowIm = yRe * pIm + yIm * pRe;
        tRe += flowRe;
        tIm += flowIm;
      } else {
        yRe = 0;
        yIm = (omega * holeArea * element.chimneyMeters) / (rho * c0 * c0);
      }
      uRe += yRe * pRe - yIm * pIm;
      uIm += yRe * pIm + yIm * pRe;
    } else {
      const neckArea = Math.PI * element.neckRadiusMeters ** 2;
      const mass = (rho * (element.neckLengthMeters + 1.7 * element.neckRadiusMeters)) / neckArea;
      const stiffness = (rho * c0 * c0) / Math.max(element.volumeM3, 1e-9);
      const resonance = Math.sqrt(stiffness / mass);
      const zRe = (resonance * mass) / 12;
      const zIm = omega * mass - stiffness / omega;
      const denom = zRe * zRe + zIm * zIm || 1e-300;
      const yRe = zRe / denom;
      const yIm = -zIm / denom;
      uRe += yRe * pRe - yIm * pIm;
      uIm += yRe * pIm + yIm * pRe;
    }
  }

  const uNorm = uRe * uRe + uIm * uIm;
  if (uNorm < 1e-300) {
    out[0] = 1e15;
    out[1] = 0;
    out[2] = 0;
    out[3] = 0;
    return;
  }
  out[0] = (pRe * uRe + pIm * uIm) / uNorm;
  out[1] = (pIm * uRe - pRe * uIm) / uNorm;
  out[2] = (tRe * uRe + tIm * uIm) / uNorm;
  out[3] = (tIm * uRe - tRe * uIm) / uNorm;
}

// ---------------------------------------------------------------------------
// Resonances of the bore as the generator sees it.
// ---------------------------------------------------------------------------

export interface BoreResonance {
  frequencyHz: number;
  magnitude: number;
  qualityFactor: number;
}

export function findImpedanceExtrema(response: BoreResponse, kind: "peaks" | "dips", maxCount = 24): BoreResonance[] {
  const count = response.frequenciesHz.length;
  const magnitude = new Float64Array(count);
  for (let i = 0; i < count; i += 1) {
    const value = Math.hypot(response.zRe[i], response.zIm[i]);
    magnitude[i] = kind === "peaks" ? value : 1 / Math.max(value, 1e-30);
  }
  const result: BoreResonance[] = [];
  for (let i = 1; i < count - 1; i += 1) {
    if (!(magnitude[i] > magnitude[i - 1] && magnitude[i] >= magnitude[i + 1])) continue;
    // Parabolic refinement on log-magnitude.
    const left = Math.log(magnitude[i - 1]);
    const mid = Math.log(magnitude[i]);
    const right = Math.log(magnitude[i + 1]);
    const curvature = left - 2 * mid + right;
    const offset = curvature < 0 ? clamp((0.5 * (left - right)) / curvature, -0.5, 0.5) : 0;
    const step = response.frequenciesHz[i + 1] - response.frequenciesHz[i];
    const frequencyHz = response.frequenciesHz[i] + offset * step;
    const half = magnitude[i] / Math.SQRT2;
    let lo = i;
    while (lo > 0 && magnitude[lo] > half) lo -= 1;
    let hi = i;
    while (hi < count - 1 && magnitude[hi] > half) hi += 1;
    const bandwidth = Math.max(response.frequenciesHz[hi] - response.frequenciesHz[lo], step);
    result.push({ frequencyHz, magnitude: magnitude[i], qualityFactor: clamp(frequencyHz / bandwidth, 0.5, 400) });
  }
  if (result.length === 0) return result;
  const strongest = Math.max(...result.map((entry) => entry.magnitude));
  return result.filter((entry) => entry.magnitude > strongest * 0.02 && entry.frequencyHz > 15).slice(0, maxCount);
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
