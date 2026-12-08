// ---------------------------------------------------------------------------
// Time-domain physical-modeling runtime.
//
// This file has no imports on purpose: the same code runs offline (analysis,
// tests, WAV export) and inside the AudioWorklet for realtime playback.
//
// Each voice is one sound generator coupled to the bore it is mounted on:
//
//   generator (nonlinear, lumped)  <->  bore (linear, distributed)
//
// The bore is represented by its reflection function r(t): the pressure wave
// that comes back to the generator when a unit impulse wave is sent into the
// bore. With `a` the wave leaving the generator and `b` the wave returning,
//
//     b = r * a,     p = a + b,     Zc u = a - b
//
// (p = acoustic pressure at the generator, u = volume flow into the bore).
// Every sample the returning wave is known from the past, which reduces the
// bore to "p = Z0 u + p_history"; the generator's own physics (a valve
// equation, a jet, a chopped orifice, a moving diaphragm) supplies the second
// relation between p and u, and the two are solved together. Oscillation,
// pitch, attack transients, overblowing, and timbre all emerge from that
// coupling. The radiated sound is the outgoing wave filtered by the bore's
// transmission-and-radiation response to a point 1 m from the mouth.
// ---------------------------------------------------------------------------

export interface CompiledBore {
  // r[0] is the instantaneous term; r[k] multiplies a[n-k].
  reflection: Float32Array;
  // Maps the outgoing wave to far-field pressure at 1 m (bulk delay removed).
  radiation: Float32Array;
  // Reference wave impedance of the generator port, Pa s / m^3.
  charImpedance: number;
}

export interface ValveExciterSpec {
  type: "valve";
  massKg: number;
  stiffnessNPerM: number;
  dampingNsPerM: number;
  // Opening with no pressure applied; negative means preloaded shut.
  restOpeningMeters: number;
  maxOpeningMeters: number;
  // Force per pascal of supply pressure / bore pressure (signed areas).
  areaUpM2: number;
  areaDownM2: number;
  // Length of the flow curtain: flow area = width x opening.
  flowWidthMeters: number;
  dischargeCoefficient: number;
  // Air-horn power chamber: supply air reaches the valve through a small feed
  // orifice into a chamber of this volume, so the pressure behind the valve
  // sags when it opens. Zero area = the valve sees the supply directly.
  feedOrificeAreaM2: number;
  chamberVolumeM3: number;
}

export interface JetExciterSpec {
  type: "jet";
  flueHeightMeters: number;
  cutUpMeters: number;
  mouthAreaM2: number;
}

export interface ChopperRowSpec {
  ports: number;
  targetRpm: number;
  portAreaM2: number;
  rotorDuty: number;
  statorDuty: number;
}

export interface ChopperExciterSpec {
  type: "chopper";
  rows: ChopperRowSpec[];
  rotorRadiusMeters: number;
  selfBlowing: boolean;
  leakFraction: number;
  spinUpSeconds: number;
  spinDownSeconds: number;
}

export interface DriverExciterSpec {
  type: "driver";
  program: "steady" | "two-tone" | "wail" | "yelp" | "hi-lo" | "pulse" | "phaser";
  lowFrequencyHz: number;
  highFrequencyHz: number;
  cycleRateHz: number;
  waveform: "sine" | "square";
  amplifierVolts: number;
  movingMassKg: number;
  stiffnessNPerM: number;
  dampingNsPerM: number;
  forceFactorTm: number;
  coilResistanceOhms: number;
  diaphragmAreaM2: number;
}

export interface KlaxonExciterSpec {
  type: "klaxon";
  teeth: number;
  targetRpm: number;
  toothHeightMeters: number;
  massKg: number;
  stiffnessNPerM: number;
  dampingNsPerM: number;
  diaphragmAreaM2: number;
  spinUpSeconds: number;
  spinDownSeconds: number;
}

export interface TurbulentJetExciterSpec {
  type: "turbulent-jet";
  orificeAreaM2: number;
  orificeDiameterMeters: number;
}

export type ExciterSpec =
  | ValveExciterSpec
  | JetExciterSpec
  | ChopperExciterSpec
  | DriverExciterSpec
  | KlaxonExciterSpec
  | TurbulentJetExciterSpec;

export interface WallModeSpec {
  frequencyHz: number;
  qualityFactor: number;
  // Far-field pascals (at 1 m) per pascal of internal pressure at resonance.
  gain: number;
}

export interface SupplyModulationSpec {
  rateHz: number;
  depth: number;
}

export interface CompiledVoice {
  id: string;
  label: string;
  // Voices sharing a gate group start and stop together (one air supply).
  gateGroup: string;
  bore: CompiledBore;
  exciter: ExciterSpec;
  supplyPressurePa: number;
  attackSeconds: number;
  releaseSeconds: number;
  // Relative turbulence intensity of the generator flow.
  noiseIntensity: number;
  // Nonlinear wave steepening, seconds of arrival advance per pascal.
  steepeningSecondsPerPa: number;
  gasDensityKgM3: number;
  speedOfSoundMS: number;
  wallModes: WallModeSpec[];
  supplyModulation: SupplyModulationSpec[];
  // Vortex-shedding tone injected by bluff parts in the flow (0 = none).
  sheddingFrequencyHz: number;
  sheddingLevel: number;
}

export interface CompiledScene {
  // Linear gain applied to far-field pascals before the listener chain.
  outputGain: number;
  airCutoffHz: number;
  // Ground-reflection echo: delay in seconds and relative amplitude.
  groundDelaySeconds: number;
  groundGain: number;
  reverbAmount: number;
  pan: number;
  windLevel: number;
  windGustHz: number;
}

export interface CompiledInstrument {
  // Output sample rate, and the rate the physics is clocked at (they differ
  // by the Doppler ratio when the source is moving).
  sampleRate: number;
  simulationRate: number;
  voices: CompiledVoice[];
  scene: CompiledScene;
}

// Deterministic white noise so offline renders are reproducible.
class NoiseSource {
  private state: number;
  constructor(seed: number) {
    this.state = (seed * 2654435761) >>> 0 || 1;
  }
  next(): number {
    this.state = (Math.imul(this.state, 1664525) + 1013904223) >>> 0;
    return this.state / 2147483648 - 1;
  }
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function hashString(text: string): number {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

// Solve u from  u = alpha * sign(d - Z0 u) * sqrt(|d - Z0 u|)  (an orifice of
// conductance alpha between a source at pressure d + p_h and the bore).
function solveOrificeFlow(alpha: number, drive: number, z0: number): number {
  if (alpha <= 0) return 0;
  const magnitude = Math.abs(drive);
  const a2 = alpha * alpha;
  const flow = (-a2 * z0 + Math.sqrt(a2 * a2 * z0 * z0 + 4 * a2 * magnitude)) * 0.5;
  return drive >= 0 ? flow : -flow;
}

// Rotor/stator port overlap for one port pitch, 0..1 of the full port area.
function portOverlap(phase: number, rotorDuty: number, statorDuty: number): number {
  const distance = Math.abs(phase - 0.5);
  const smaller = Math.min(rotorDuty, statorDuty);
  if (smaller <= 0) return 0;
  const overlap = clamp((rotorDuty + statorDuty) * 0.5 - distance, 0, smaller);
  return overlap / smaller;
}

const WARP_LOOKAHEAD = 24;
const AMBIENT_PRESSURE = 101325;
// Jet response cutoff as a multiple of (jet speed / cut-up).
const JET_CUTOFF = 0.6;

export class PhysicalVoice {
  readonly id: string;
  gateGroup: string;
  private spec: CompiledVoice;
  private readonly sampleRate: number;
  private readonly dt: number;

  // Outgoing-wave history, written twice so any window is contiguous.
  private history: Float32Array;
  private warped: Float32Array;
  private size: number;
  private position = 0;

  private reflection: Float32Array;
  private radiation: Float32Array;
  private previousReflection: Float32Array | null = null;
  private previousRadiation: Float32Array | null = null;
  private previousCharImpedance = 0;
  private fade = 1;
  private fadeStep = 0;

  private gate = false;
  private envelope = 0;
  private supplyScale = 1;
  private readonly noise: NoiseSource;
  private noiseLowpass = 0;
  private noiseBand1 = 0;
  private noiseBand2 = 0;
  private time = 0;
  private boreP = 0;
  private activity = 0;

  // valve / klaxon / driver mechanical state
  private x = 0;
  private v = 0;
  private chamberPressure = 0;
  // jet state
  private jetDelay = new Float32Array(4096);
  private jetWrite = 0;
  private jetPrevious = 0;
  private jetDelaySamples = 20;
  private jetLowpass1 = 0;
  private jetLowpass2 = 0;
  private jetLowpass3 = 0;
  private jetLowpass4 = 0;
  // chopper / klaxon rotor state
  private rowSpeed: number[] = [];
  private rowPhase: number[] = [];
  private rotorSpeed = 0;
  private rotorPhase = 0;
  // driver program state
  private tonePhaseA = 0;
  private tonePhaseB = 0;
  private programPhase = 0;
  // wall resonators
  private wallState: Float64Array = new Float64Array(0);
  private wallCoefficients: Float64Array = new Float64Array(0);
  private modulationPhase: number[] = [];
  private sheddingPhaseState = 0;
  private sheddingLowpass = 0;

  // Diagnostics for analysis.
  lastFlow = 0;
  lastPressure = 0;

  constructor(spec: CompiledVoice, sampleRate: number) {
    this.id = spec.id;
    this.gateGroup = spec.gateGroup;
    this.spec = spec;
    this.sampleRate = sampleRate;
    this.dt = 1 / sampleRate;
    this.noise = new NoiseSource(hashString(spec.id));
    this.reflection = spec.bore.reflection;
    this.radiation = spec.bore.radiation;
    this.size = 0;
    this.history = new Float32Array(0);
    this.warped = new Float32Array(0);
    this.ensureHistory();
    this.configure(spec);
    if (spec.exciter.type === "valve") this.x = Math.min(spec.exciter.restOpeningMeters, spec.exciter.maxOpeningMeters);
  }

  private ensureHistory(): void {
    const needed = Math.max(this.reflection.length, this.radiation.length, this.previousReflection?.length ?? 0, this.previousRadiation?.length ?? 0) + WARP_LOOKAHEAD * 2 + 8;
    if (needed <= this.size) return;
    let size = 256;
    while (size < needed) size <<= 1;
    const history = new Float32Array(size * 2);
    const warped = new Float32Array(size * 2);
    // Preserve the most recent samples across a resize.
    for (let k = 1; k <= this.size; k += 1) {
      const from = (this.position - k + this.size * 2) % this.size;
      const to = (size - k) % size;
      history[to] = history[to + size] = this.history[from];
      warped[to] = warped[to + size] = this.warped[from];
    }
    this.history = history;
    this.warped = warped;
    this.size = size;
    this.position = 0;
  }

  private configure(spec: CompiledVoice): void {
    const modes = spec.wallModes;
    if (this.wallState.length !== modes.length * 2) this.wallState = new Float64Array(modes.length * 2);
    this.wallCoefficients = new Float64Array(modes.length * 3);
    modes.forEach((mode, index) => {
      const omega = (2 * Math.PI * Math.min(mode.frequencyHz, this.sampleRate * 0.45)) / this.sampleRate;
      const radius = Math.exp(-omega / (2 * Math.max(mode.qualityFactor, 0.5)));
      this.wallCoefficients[index * 3] = 2 * radius * Math.cos(omega);
      this.wallCoefficients[index * 3 + 1] = -radius * radius;
      // Unity gain at resonance for the two-pole section, times the mode gain.
      this.wallCoefficients[index * 3 + 2] = mode.gain * (1 - radius) * Math.sqrt(1 - 2 * radius * Math.cos(2 * omega) + radius * radius);
    });
    while (this.modulationPhase.length < spec.supplyModulation.length) this.modulationPhase.push(0);
    if (spec.exciter.type === "chopper") {
      while (this.rowSpeed.length < spec.exciter.rows.length) {
        this.rowSpeed.push(0);
        this.rowPhase.push(0);
      }
    }
  }

  // Swap in a re-solved voice (a valve moved, the bore was edited, a slider
  // changed) without resetting the oscillation: mechanical state is kept and
  // the bore response crossfades over a few milliseconds.
  update(spec: CompiledVoice): void {
    const boreChanged = spec.bore.reflection !== this.reflection || spec.bore.radiation !== this.radiation;
    if (boreChanged) {
      this.previousReflection = this.reflection;
      this.previousRadiation = this.radiation;
      this.previousCharImpedance = this.spec.bore.charImpedance;
      this.reflection = spec.bore.reflection;
      this.radiation = spec.bore.radiation;
      this.fade = 0;
      this.fadeStep = 1 / Math.max(32, Math.round(0.012 * this.sampleRate));
      this.ensureHistory();
    }
    if (spec.exciter.type !== this.spec.exciter.type) {
      this.x = spec.exciter.type === "valve" ? spec.exciter.restOpeningMeters : 0;
      this.v = 0;
    }
    this.spec = spec;
    this.gateGroup = spec.gateGroup;
    this.configure(spec);
  }

  setGate(on: boolean): void {
    this.gate = on;
  }

  // Jump to the steady blowing state (full supply, rotors at speed) without
  // simulating the run-up. Used for quick steady-state analysis.
  warmStart(): void {
    this.gate = true;
    this.envelope = 1;
    const exciter = this.spec.exciter;
    if (exciter.type === "chopper") exciter.rows.forEach((row, index) => { this.rowSpeed[index] = row.targetRpm / 60; });
    if (exciter.type === "klaxon") this.rotorSpeed = exciter.targetRpm / 60;
  }

  setSupplyScale(scale: number): void {
    this.supplyScale = clamp(scale, 0, 4);
  }

  isGated(): boolean {
    return this.gate;
  }

  // True while the voice can still make sound (gated, ringing, or coasting).
  isActive(): boolean {
    return this.gate || this.envelope > 0 || this.activity > 1e-7 || this.rotorSpeed > 0.5 || this.rowSpeed.some((speed) => speed > 0.5);
  }

  // Advance one sample; returns far-field pressure at 1 m in pascals.
  process(): number {
    const spec = this.spec;
    const dt = this.dt;
    this.time += dt;

    // --- supply pressure envelope ---
    if (this.gate) {
      this.envelope = Math.min(1, this.envelope + dt / Math.max(spec.attackSeconds, 0.001));
    } else if (this.envelope > 0) {
      this.envelope = Math.max(0, this.envelope - dt / Math.max(spec.releaseSeconds, 0.001));
    }
    let supply = spec.supplyPressurePa * this.envelope * this.supplyScale;
    for (let i = 0; i < spec.supplyModulation.length; i += 1) {
      const modulation = spec.supplyModulation[i];
      this.modulationPhase[i] += modulation.rateHz * dt;
      if (this.modulationPhase[i] >= 1) this.modulationPhase[i] -= 1;
      supply *= 1 - modulation.depth * 0.5 * (1 + Math.sin(2 * Math.PI * this.modulationPhase[i]));
    }

    // --- returning wave from the bore ---
    const size = this.size;
    const base = this.position + size; // history[base - k] is a[n-k]
    const history = this.history;
    let reflected = dotBackward(this.reflection, history, base, 1);
    let r0 = this.reflection[0];
    let zc = spec.bore.charImpedance;
    const fading = this.fade < 1 && this.previousReflection !== null;
    if (fading && this.previousReflection) {
      const w = this.fade;
      reflected = w * reflected + (1 - w) * dotBackward(this.previousReflection, history, base, 1);
      r0 = w * r0 + (1 - w) * this.previousReflection[0];
      zc = w * zc + (1 - w) * this.previousCharImpedance;
    }
    r0 = clamp(r0, -0.95, 0.95);
    const z0 = (zc * (1 + r0)) / (1 - r0);
    const pHistory = (2 * reflected) / (1 - r0);

    // --- turbulence noise (band-limited) ---
    const white = this.noise.next();
    this.noiseLowpass += 0.35 * (white - this.noiseLowpass);
    const turbulence = this.noiseLowpass * spec.noiseIntensity;

    // --- generator ---
    let flow = 0;
    const exciter = spec.exciter;
    const rho = spec.gasDensityKgM3;
    const c = spec.speedOfSoundMS;
    switch (exciter.type) {
      case "valve": {
        const contact = this.x < 0;
        const chambered = exciter.feedOrificeAreaM2 > 0 && exciter.chamberVolumeM3 > 0;
        const upstream = chambered ? this.chamberPressure : supply;
        let force = exciter.areaUpM2 * upstream + exciter.areaDownM2 * this.boreP - exciter.stiffnessNPerM * (this.x - exciter.restOpeningMeters) - exciter.dampingNsPerM * this.v;
        if (contact) {
          // Seat / lip closure: a stiff, lossy contact spring.
          force -= exciter.stiffnessNPerM * 40 * this.x + exciter.dampingNsPerM * 6 * this.v;
        }
        this.v += (dt * force) / exciter.massKg;
        this.x += dt * this.v;
        if (this.x > exciter.maxOpeningMeters) {
          this.x = exciter.maxOpeningMeters;
          if (this.v > 0) this.v = -0.3 * this.v;
        }
        const opening = this.x > 0 ? this.x : 0;
        const areaFlow = exciter.dischargeCoefficient * exciter.flowWidthMeters * opening;
        // Compressed air is denser: more free-air volume per unit gap area.
        const compression = 1 + (0.5 * Math.max(upstream, 0)) / AMBIENT_PRESSURE;
        const alpha = areaFlow * Math.sqrt(2 / rho) * (1 + turbulence) * compression;
        flow = solveOrificeFlow(alpha, upstream - pHistory, z0);
        // Choked flow: the gap cannot pass more than sonic velocity.
        const sonic = areaFlow * c * compression;
        if (flow > sonic) flow = sonic;
        else if (flow < -sonic) flow = -sonic;
        if (chambered) {
          const head = supply - this.chamberPressure;
          const feedCompression = 1 + (0.5 * Math.max(supply, 0)) / AMBIENT_PRESSURE;
          const feedSpeed = Math.min(Math.sqrt((2 * Math.abs(head)) / rho), c) * Math.sign(head);
          const feed = 0.8 * exciter.feedOrificeAreaM2 * feedSpeed * feedCompression;
          this.chamberPressure += ((dt * rho * c * c) / exciter.chamberVolumeM3) * (feed - flow);
          this.chamberPressure = clamp(this.chamberPressure, -0.5 * AMBIENT_PRESSURE, Math.max(supply, 0));
        }
        break;
      }
      case "jet": {
        const jetSpeed = Math.min(Math.sqrt((2 * Math.max(supply, 0)) / rho), c);
        if (jetSpeed > 0.5) {
          // Disturbances ride the jet at ~0.4 of its speed across the cut-up.
          const delay = clamp((exciter.cutUpMeters / (0.6 * jetSpeed)) * this.sampleRate, 1.5, this.jetDelay.length - 4);
          this.jetDelaySamples += 0.002 * (delay - this.jetDelaySamples) + (Math.abs(delay - this.jetDelaySamples) > 200 ? delay - this.jetDelaySamples : 0);
          const read = this.jetWrite - this.jetDelaySamples + this.jetDelay.length * 2;
          const index = Math.floor(read);
          const fraction = read - index;
          const mask = this.jetDelay.length - 1;
          const delayed = this.jetDelay[index & mask] * (1 - fraction) + this.jetDelay[(index + 1) & mask] * fraction;
          // The jet spreads as it crosses the mouth; a thick jet cannot carry
          // short-wavelength wiggles, which low-passes its response and keeps
          // the pipe from squealing on very high modes.
          const halfThickness = 0.4 * exciter.flueHeightMeters + 0.07 * exciter.cutUpMeters;
          const cutoffHz = (JET_CUTOFF * jetSpeed) / exciter.cutUpMeters;
          const smoothing = 1 - Math.exp((-2 * Math.PI * Math.min(cutoffHz, this.sampleRate * 0.4)) / this.sampleRate);
          this.jetLowpass1 += smoothing * (delayed - this.jetLowpass1);
          this.jetLowpass2 += smoothing * (this.jetLowpass1 - this.jetLowpass2);
          this.jetLowpass3 += smoothing * (this.jetLowpass2 - this.jetLowpass3);
          this.jetLowpass4 += smoothing * (this.jetLowpass3 - this.jetLowpass4);
          const growth = Math.min(12, Math.exp((0.3 * exciter.cutUpMeters) / exciter.flueHeightMeters));
          // Jet centerline displacement at the edge, in jet half-thicknesses.
          const displacement = ((exciter.flueHeightMeters * growth) / halfThickness) * (this.jetLowpass4 / jetSpeed) + 0.12 + turbulence * 1.5 + white * 0.002;
          const deflected = Math.tanh(displacement);
          const dipoleSpacing = (4 / Math.PI) * Math.sqrt(2 * exciter.flueHeightMeters * exciter.cutUpMeters);
          const coefficient = (rho * dipoleSpacing * halfThickness * jetSpeed) / exciter.cutUpMeters;
          const jetDrive = (coefficient * (deflected - this.jetPrevious)) / dt;
          this.jetPrevious = deflected;
          // Vortex shedding at the edge: a quadratic loss that limits growth.
          const lossK = rho / (2 * (exciter.mouthAreaM2 * 0.6) ** 2);
          const drive = jetDrive - pHistory;
          flow = (Math.sign(drive) * (-z0 + Math.sqrt(z0 * z0 + 4 * lossK * Math.abs(drive)))) / (2 * lossK);
        } else {
          this.jetPrevious = 0;
          // No jet: the mouth is a passive opening.
          flow = -pHistory / Math.max(z0, 1e-9);
        }
        this.jetDelay[this.jetWrite] = flow / exciter.mouthAreaM2;
        this.jetWrite = (this.jetWrite + 1) & (this.jetDelay.length - 1);
        break;
      }
      case "chopper": {
        let openArea = 0;
        let meanSpeed = 0;
        for (let i = 0; i < exciter.rows.length; i += 1) {
          const row = exciter.rows[i];
          const target = this.gate ? row.targetRpm / 60 : 0;
          const tau = target > this.rowSpeed[i] ? exciter.spinUpSeconds : exciter.spinDownSeconds;
          this.rowSpeed[i] += ((target - this.rowSpeed[i]) * dt) / Math.max(tau, 0.02);
          this.rowPhase[i] += this.rowSpeed[i] * row.ports * dt;
          if (this.rowPhase[i] >= 1) this.rowPhase[i] -= Math.floor(this.rowPhase[i]);
          const overlap = portOverlap(this.rowPhase[i], row.rotorDuty, row.statorDuty);
          openArea += row.portAreaM2 * (exciter.leakFraction + (1 - exciter.leakFraction) * overlap);
          meanSpeed += this.rowSpeed[i];
        }
        meanSpeed /= Math.max(exciter.rows.length, 1);
        let chamber: number;
        if (exciter.selfBlowing) {
          // The rotor is a centrifugal fan: pressure follows tip speed squared.
          const tipSpeed = 2 * Math.PI * meanSpeed * exciter.rotorRadiusMeters;
          const reference = exciter.rows.reduce((sum, row) => sum + row.targetRpm, 0) / Math.max(exciter.rows.length, 1) / 60;
          const referenceTip = 2 * Math.PI * reference * exciter.rotorRadiusMeters;
          const centrifugal = 0.5 * rho * tipSpeed * tipSpeed;
          const nominal = 0.5 * rho * referenceTip * referenceTip;
          // supplyPressurePa is the pressure at rated speed; scale with speed^2.
          chamber = nominal > 0 ? (spec.supplyPressurePa * this.supplyScale * centrifugal) / nominal : 0;
        } else {
          chamber = supply;
        }
        const alpha = 0.62 * openArea * Math.sqrt(2 / rho) * (1 + turbulence);
        flow = solveOrificeFlow(alpha, chamber - pHistory, z0);
        const sonic = openArea * c;
        if (flow > sonic) flow = sonic;
        break;
      }
      case "driver": {
        const volts = exciter.amplifierVolts * this.envelope * this.supplyScale * this.driverSignal(exciter);
        const electrical = (exciter.forceFactorTm * exciter.forceFactorTm) / exciter.coilResistanceOhms;
        const area = exciter.diaphragmAreaM2;
        const drive = (exciter.forceFactorTm / exciter.coilResistanceOhms) * volts - exciter.stiffnessNPerM * this.x - area * pHistory;
        const scale = dt / exciter.movingMassKg;
        this.v = (this.v + scale * drive) / (1 + scale * (exciter.dampingNsPerM + electrical + area * area * z0));
        this.x += dt * this.v;
        flow = area * this.v;
        break;
      }
      case "klaxon": {
        const target = this.gate ? exciter.targetRpm / 60 : 0;
        const tau = target > this.rotorSpeed ? exciter.spinUpSeconds : exciter.spinDownSeconds;
        this.rotorSpeed += ((target - this.rotorSpeed) * dt) / Math.max(tau, 0.02);
        this.rotorPhase += this.rotorSpeed * exciter.teeth * dt;
        if (this.rotorPhase >= 1) this.rotorPhase -= Math.floor(this.rotorPhase);
        // Each tooth is a ramp that lifts the diaphragm stud and lets it snap.
        const tooth = exciter.toothHeightMeters * this.rotorPhase;
        const penetration = tooth - this.x;
        const contactForce = penetration > 0 && this.rotorSpeed > 0.2 ? exciter.stiffnessNPerM * 25 * penetration : 0;
        const area = exciter.diaphragmAreaM2;
        const drive = contactForce - exciter.stiffnessNPerM * this.x - area * pHistory;
        const scale = dt / exciter.massKg;
        this.v = (this.v + scale * drive) / (1 + scale * (exciter.dampingNsPerM + area * area * z0));
        this.x += dt * this.v;
        flow = area * this.v;
        break;
      }
      case "turbulent-jet": {
        // Jet noise peaks near Strouhal 0.2: band-pass the turbulence there.
        const speed = Math.min(Math.sqrt((2 * Math.max(supply, 0)) / rho), c);
        const peakHz = clamp((0.2 * speed) / Math.max(exciter.orificeDiameterMeters, 1e-4), 40, this.sampleRate * 0.3);
        const k = 1 - Math.exp((-2 * Math.PI * peakHz) / this.sampleRate);
        this.noiseBand1 += k * (white - this.noiseBand1);
        this.noiseBand2 += k * 0.25 * (this.noiseBand1 - this.noiseBand2);
        const shaped = (this.noiseBand1 - this.noiseBand2) * 2.2;
        const alpha = 0.8 * exciter.orificeAreaM2 * Math.sqrt(2 / rho) * Math.max(0, 1 + shaped * Math.max(spec.noiseIntensity * 6, 0.4));
        flow = solveOrificeFlow(alpha, supply - pHistory, z0);
        const sonic = exciter.orificeAreaM2 * c;
        if (flow > sonic) flow = sonic;
        break;
      }
    }

    // Vortex shedding from bluff bodies in the stream (deflectors, edges):
    // narrow-band flow noise at the Strouhal frequency, scaled by the flow.
    if (spec.sheddingLevel > 0 && spec.sheddingFrequencyHz > 0) {
      this.sheddingPhaseState += (spec.sheddingFrequencyHz * (1 + 0.08 * this.noiseLowpass)) * dt;
      if (this.sheddingPhaseState >= 1) this.sheddingPhaseState -= 1;
      this.sheddingLowpass += 0.02 * (Math.abs(flow) - this.sheddingLowpass);
      flow += spec.sheddingLevel * this.sheddingLowpass * Math.sin(2 * Math.PI * this.sheddingPhaseState);
    }

    if (!(flow === flow) || Math.abs(flow) > 1e6) flow = 0; // NaN / runaway guard

    // --- waves at the generator ---
    const outgoing = (zc * flow + reflected) / (1 - r0);
    const pressure = z0 * flow + pHistory;
    this.boreP = pressure;
    this.lastFlow = flow;
    this.lastPressure = pressure;

    const position = this.position;
    history[position] = outgoing;
    history[position + size] = outgoing;

    // --- nonlinear steepening of the wave on its way down the bore ---
    // Compressions travel faster than rarefactions (Burgers), so a loud wave
    // arrives time-warped: read the outgoing wave with an amplitude-dependent
    // advance. This is what makes hard-blown brass and air horns "brassy".
    const warped = this.warped;
    let radiatedInput: number;
    const warpScale = spec.steepeningSecondsPerPa * this.sampleRate;
    if (warpScale > 0) {
      const center = base - WARP_LOOKAHEAD; // history index of a[n - lookahead]
      const advance = clamp(history[center] * warpScale, -(WARP_LOOKAHEAD - 2), WARP_LOOKAHEAD - 2);
      const readPosition = center + advance;
      const index = Math.floor(readPosition);
      const fraction = readPosition - index;
      radiatedInput = history[index] * (1 - fraction) + history[index + 1] * fraction;
    } else {
      radiatedInput = outgoing;
    }
    warped[position] = radiatedInput;
    warped[position + size] = radiatedInput;

    let radiated = dotBackward(this.radiation, warped, base, 0);
    if (fading && this.previousRadiation) {
      radiated = this.fade * radiated + (1 - this.fade) * dotBackward(this.previousRadiation, warped, base, 0);
      this.fade += this.fadeStep;
      if (this.fade >= 1) {
        this.fade = 1;
        this.previousReflection = null;
        this.previousRadiation = null;
        this.ensureHistory();
      }
    } else if (fading) {
      this.fade = 1;
    }

    this.position = position + 1 === size ? 0 : position + 1;

    // --- structure-borne sound: wall modes driven by the internal pressure ---
    const wallState = this.wallState;
    const wallCoefficients = this.wallCoefficients;
    for (let m = 0, s = 0, k = 0; s < wallState.length; m += 1, s += 2, k += 3) {
      const y = wallCoefficients[k + 2] * pressure + wallCoefficients[k] * wallState[s] + wallCoefficients[k + 1] * wallState[s + 1];
      wallState[s + 1] = wallState[s];
      wallState[s] = y;
      radiated += y;
    }

    this.activity += 0.0005 * (radiated * radiated + outgoing * outgoing * 1e-6 - this.activity);
    return radiated;
  }

  private driverSignal(exciter: DriverExciterSpec): number {
    const dt = this.dt;
    let frequencyA = exciter.lowFrequencyHz;
    let amplitude = 1;
    this.programPhase += exciter.cycleRateHz * dt;
    if (this.programPhase >= 1) this.programPhase -= 1;
    const cycle = this.programPhase;
    const ratio = exciter.highFrequencyHz / Math.max(exciter.lowFrequencyHz, 1);
    switch (exciter.program) {
      case "wail":
      case "yelp": {
        // Rise for 55% of the cycle, fall for the rest, on a log frequency axis.
        const shape = cycle < 0.55 ? cycle / 0.55 : 1 - (cycle - 0.55) / 0.45;
        frequencyA = exciter.lowFrequencyHz * Math.pow(ratio, shape);
        break;
      }
      case "hi-lo":
        frequencyA = cycle < 0.5 ? exciter.highFrequencyHz : exciter.lowFrequencyHz;
        break;
      case "pulse":
        amplitude = cycle < 0.5 ? 1 : 0;
        break;
      case "phaser":
        frequencyA = exciter.highFrequencyHz * Math.pow(1 / ratio, cycle);
        break;
      default:
        break;
    }
    this.tonePhaseA += frequencyA * dt;
    if (this.tonePhaseA >= 1) this.tonePhaseA -= 1;
    let signal = Math.sin(2 * Math.PI * this.tonePhaseA);
    if (exciter.program === "two-tone") {
      this.tonePhaseB += exciter.highFrequencyHz * dt;
      if (this.tonePhaseB >= 1) this.tonePhaseB -= 1;
      signal = 0.5 * (signal + Math.sin(2 * Math.PI * this.tonePhaseB));
    }
    if (exciter.waveform === "square") {
      // A switching amplifier: hard-limited drive, slightly slew-rounded.
      signal = Math.tanh(signal * 6);
    }
    return signal * amplitude;
  }
}

// sum over k >= start of taps[k] * buffer[base - k]
function dotBackward(taps: Float32Array, buffer: Float32Array, base: number, start: number): number {
  const length = taps.length;
  let sum0 = 0;
  let sum1 = 0;
  let sum2 = 0;
  let sum3 = 0;
  let k = start;
  const limit = length - 3;
  for (; k < limit; k += 4) {
    sum0 += taps[k] * buffer[base - k];
    sum1 += taps[k + 1] * buffer[base - k - 1];
    sum2 += taps[k + 2] * buffer[base - k - 2];
    sum3 += taps[k + 3] * buffer[base - k - 3];
  }
  for (; k < length; k += 1) sum0 += taps[k] * buffer[base - k];
  return sum0 + sum1 + sum2 + sum3;
}

// ---------------------------------------------------------------------------
// The listener: everything between the mouth of the horn and the microphone.
// ---------------------------------------------------------------------------
class ListenerChain {
  private scene: CompiledScene;
  private readonly sampleRate: number;
  private airState = 0;
  private readonly ground: Float32Array;
  private groundWrite = 0;
  private readonly combBuffers: Float32Array[];
  private readonly combPositions: number[];
  private readonly combFeedback = [0.805, 0.79, 0.775, 0.76];
  private readonly combDamp: number[] = [0, 0, 0, 0];
  private readonly allpassBuffers: Float32Array[];
  private readonly allpassPositions: number[];
  private readonly windNoise = new NoiseSource(90210);
  private windState = 0;
  private windState2 = 0;
  private windPhase = 0;
  private dcIn = 0;
  private dcOut = 0;

  constructor(scene: CompiledScene, sampleRate: number) {
    this.scene = scene;
    this.sampleRate = sampleRate;
    this.ground = new Float32Array(Math.max(64, Math.ceil(0.25 * sampleRate)));
    this.combBuffers = [0.0297, 0.0371, 0.0411, 0.0437].map((seconds) => new Float32Array(Math.max(1, Math.floor(seconds * sampleRate))));
    this.combPositions = this.combBuffers.map(() => 0);
    this.allpassBuffers = [0.005, 0.0017].map((seconds) => new Float32Array(Math.max(1, Math.floor(seconds * sampleRate))));
    this.allpassPositions = this.allpassBuffers.map(() => 0);
  }

  setScene(scene: CompiledScene): void {
    this.scene = scene;
  }

  // pressure: summed far-field pascals at 1 m. Writes a stereo frame.
  process(pressure: number, out: Float32Array, offset: number): void {
    const scene = this.scene;
    let sample = pressure * scene.outputGain;

    // Remove any static pressure offset (a steady jet is not sound).
    const dc = sample - this.dcIn + 0.9995 * this.dcOut;
    this.dcIn = sample;
    this.dcOut = dc;
    sample = dc;

    // Air absorption: distance strips the highs.
    const airK = 1 - Math.exp((-2 * Math.PI * Math.min(scene.airCutoffHz, this.sampleRate * 0.45)) / this.sampleRate);
    this.airState += airK * (sample - this.airState);
    sample = this.airState;

    // Ground reflection: a delayed copy interferes with the direct path.
    if (scene.groundGain !== 0) {
      const length = this.ground.length;
      const delay = clamp(Math.round(scene.groundDelaySeconds * this.sampleRate), 1, length - 1);
      const read = (this.groundWrite - delay + length) % length;
      const direct = sample;
      sample = direct + scene.groundGain * this.ground[read];
      this.ground[this.groundWrite] = direct;
      this.groundWrite = this.groundWrite + 1 === length ? 0 : this.groundWrite + 1;
    }

    // Surroundings: a small deterministic Schroeder reverberator.
    if (scene.reverbAmount > 0) {
      let wet = 0;
      for (let i = 0; i < 4; i += 1) {
        const buffer = this.combBuffers[i];
        const position = this.combPositions[i];
        const delayed = buffer[position];
        this.combDamp[i] += 0.4 * (delayed - this.combDamp[i]);
        buffer[position] = sample + this.combDamp[i] * this.combFeedback[i];
        wet += delayed;
        this.combPositions[i] = position + 1 === buffer.length ? 0 : position + 1;
      }
      wet *= 0.25;
      for (let i = 0; i < 2; i += 1) {
        const buffer = this.allpassBuffers[i];
        const position = this.allpassPositions[i];
        const delayed = buffer[position];
        const value = -0.7 * wet + delayed;
        buffer[position] = wet + 0.7 * value;
        wet = value;
        this.allpassPositions[i] = position + 1 === buffer.length ? 0 : position + 1;
      }
      sample = sample * (1 - scene.reverbAmount * 0.35) + wet * scene.reverbAmount * 0.6;
    }

    // Wind across the microphone.
    if (scene.windLevel > 0) {
      const white = this.windNoise.next();
      this.windState += 0.02 * (white - this.windState);
      this.windState2 += 0.08 * (this.windState - this.windState2);
      this.windPhase += scene.windGustHz / this.sampleRate;
      if (this.windPhase >= 1) this.windPhase -= 1;
      const gust = 0.65 + 0.35 * Math.sin(2 * Math.PI * this.windPhase);
      sample += this.windState2 * 14 * scene.windLevel * gust;
    }

    // Microphone/converter headroom: transparent until close to full scale.
    const limited = Math.abs(sample) < 0.6 ? sample : Math.sign(sample) * (0.6 + 0.4 * Math.tanh((Math.abs(sample) - 0.6) / 0.4));
    const angle = (clamp(scene.pan, -1, 1) + 1) * 0.25 * Math.PI;
    out[offset] = limited * Math.cos(angle) * Math.SQRT2;
    out[offset + 1] = limited * Math.sin(angle) * Math.SQRT2;
  }
}

// ---------------------------------------------------------------------------
// A playable instrument: all voices plus the listener chain.
// ---------------------------------------------------------------------------
export class InstrumentRuntime {
  readonly sampleRate: number;
  private readonly simulationRate: number;
  private voices: PhysicalVoice[] = [];
  private readonly listener: ListenerChain;
  private readonly frame = new Float32Array(2);
  private readonly supplyScales = new Map<string, number>();
  private readonly gates = new Map<string, boolean>();
  // Running mean-square of the summed far-field pressure (Pa^2), for SPL.
  meanSquarePressure = 0;

  constructor(instrument: CompiledInstrument) {
    this.sampleRate = instrument.sampleRate;
    this.listener = new ListenerChain(instrument.scene, instrument.sampleRate);
    this.simulationRate = instrument.simulationRate;
    this.voices = instrument.voices.map((voice) => new PhysicalVoice(voice, instrument.simulationRate));
  }

  // Replace the design under a sounding instrument. Voices are matched by id
  // so sustained notes carry through valve changes and edits.
  update(instrument: CompiledInstrument): void {
    const existing = new Map(this.voices.map((voice) => [voice.id, voice]));
    this.voices = instrument.voices.map((spec) => {
      const voice = existing.get(spec.id);
      if (voice) {
        voice.update(spec);
        return voice;
      }
      const created = new PhysicalVoice(spec, this.simulationRate);
      created.setGate(this.gates.get(spec.gateGroup) ?? this.gates.get("*") ?? false);
      created.setSupplyScale(this.supplyScales.get(spec.gateGroup) ?? 1);
      return created;
    });
    this.listener.setScene(instrument.scene);
  }

  // group "*" addresses every voice.
  setGate(group: string, on: boolean): void {
    this.gates.set(group, on);
    for (const voice of this.voices) {
      if (group === "*" || voice.gateGroup === group) voice.setGate(on);
    }
  }

  setSupplyScale(group: string, scale: number): void {
    this.supplyScales.set(group, scale);
    for (const voice of this.voices) {
      if (group === "*" || voice.gateGroup === group) voice.setSupplyScale(scale);
    }
  }

  isActive(): boolean {
    return this.voices.some((voice) => voice.isActive());
  }

  warmStart(): void {
    for (const voice of this.voices) voice.warmStart();
  }

  getVoice(id: string): PhysicalVoice | undefined {
    return this.voices.find((voice) => voice.id === id);
  }

  // Sum of all voices' far-field pressure at 1 m, pascals (no listener chain).
  processPressure(): number {
    let sum = 0;
    for (let i = 0; i < this.voices.length; i += 1) {
      const voice = this.voices[i];
      if (voice.isActive()) sum += voice.process();
    }
    this.meanSquarePressure += 0.0002 * (sum * sum - this.meanSquarePressure);
    return sum;
  }

  // Render interleaved-free stereo into two channel buffers.
  processStereo(left: Float32Array, right: Float32Array, start = 0, end = left.length): void {
    const frame = this.frame;
    for (let i = start; i < end; i += 1) {
      this.listener.process(this.processPressure(), frame, 0);
      left[i] = frame[0];
      right[i] = frame[1];
    }
  }

  processMono(out: Float32Array, start = 0, end = out.length): void {
    const frame = this.frame;
    for (let i = start; i < end; i += 1) {
      this.listener.process(this.processPressure(), frame, 0);
      out[i] = (frame[0] + frame[1]) * 0.5;
    }
  }
}
