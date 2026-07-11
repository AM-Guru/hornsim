import { createStraightHornDesign } from "./factory";
import { validateDesign } from "./validation";

describe("acoustic design validation", () => {
  it("accepts a valid straight horn design", () => {
    const design = createStraightHornDesign();

    expect(validateDesign(design)).toEqual([]);
  });

  it("rejects non-positive segment dimensions", () => {
    const design = createStraightHornDesign();
    design.segments[0].lengthMeters = 0;
    design.segments[0].inletRadiusMeters = -0.01;

    expect(validateDesign(design)).toEqual([
      "Segment seg-main length must be greater than 0 m.",
      "Segment seg-main inlet radius must be greater than 0 m."
    ]);
  });

  it("rejects emitters that reference a missing node", () => {
    const design = createStraightHornDesign();
    design.emitters[0].nodeId = "missing";

    expect(validateDesign(design)).toContain("Emitter em-main references missing node missing.");
  });

  it("rejects invalid valve settings", () => {
    const design = createStraightHornDesign();
    design.valves = [{
      id: "valve-1",
      label: "Valve 1",
      segmentId: "seg-main",
      openFraction: 1.4,
      travelMeters: -0.01,
      transitionMs: -1,
      keyBinding: "",
      areaCurve: "linear",
      pressed: false
    }];

    expect(validateDesign(design)).toEqual([
      "Valve valve-1 open fraction must be between 0 and 1.",
      "Valve valve-1 travel must not be negative.",
      "Valve valve-1 transition time must not be negative.",
      "Valve valve-1 key binding is required."
    ]);
  });

  it("rejects invalid gas environment settings", () => {
    const design = createStraightHornDesign();
    design.gas.relativeHumidity = 1.4;
    design.gas.staticPressurePa = 0;
    design.gas.temperatureCelsius = -300;

    expect(validateDesign(design)).toContain("Gas relative humidity must be between 0 and 1.");
    expect(validateDesign(design)).toContain("Gas static pressure must be greater than 0 Pa.");
    expect(validateDesign(design)).toContain("Gas temperature must be above absolute zero.");
  });

  it("rejects invalid surface shaping and airflow envelope settings", () => {
    const design = createStraightHornDesign();
    design.segments[0].surface.bevelRadiusMeters = -0.001;
    design.segments[0].surface.curveTension = 1.5;
    design.emitters[0].attackEnvelope = [{ timeMs: -1, value: 0.5 }];
    design.emitters[0].releaseEnvelope = [{ timeMs: 0, value: 1.5 }];

    expect(validateDesign(design)).toEqual([
      "Segment seg-main bevel radius must not be negative.",
      "Segment seg-main curve tension must be between 0 and 1.",
      "Emitter em-main attack envelope points must use non-negative time and values between 0 and 1.",
      "Emitter em-main release envelope points must use non-negative time and values between 0 and 1."
    ]);
  });

  it("rejects invalid timeline siren and doppler settings", () => {
    const design = createStraightHornDesign();
    design.timeline.durationSeconds = -1;
    design.timeline.currentTimeSeconds = -0.5;
    design.timeline.tracks = [
      {
        id: "track-bad",
        label: "Bad track",
        enabled: true,
        targetType: "valve-open",
        targetId: "missing-valve",
        keyframes: [{ id: "kf-bad", timeSeconds: -1, value: 1.5, curve: "linear" }]
      }
    ];
    design.timeline.sirenRotors = [
      {
        id: "rotor-bad",
        label: "Bad rotor",
        segmentId: "missing-segment",
        enabled: true,
        ports: 0,
        blades: 0,
        rpm: -100,
        keyBinding: "",
        pressed: false,
        accelerationMs: -1,
        stopMs: -1,
        motionCurve: "linear"
      }
    ];
    design.timeline.doppler.referenceFrequencyHz = 0;

    expect(validateDesign(design)).toEqual([
      "Timeline duration must be greater than 0 seconds.",
      "Timeline current time must not be negative.",
      "Timeline track track-bad references missing target missing-valve.",
      "Timeline track track-bad keyframes must use non-negative time and finite values.",
      "Siren rotor rotor-bad references missing segment missing-segment.",
      "Siren rotor rotor-bad ports must be greater than 0.",
      "Siren rotor rotor-bad blades must be greater than 0.",
      "Siren rotor rotor-bad rpm must not be negative.",
      "Siren rotor rotor-bad key binding is required.",
      "Siren rotor rotor-bad acceleration time must not be negative.",
      "Siren rotor rotor-bad stop time must not be negative.",
      "Doppler reference frequency must be greater than 0 Hz."
    ]);
  });

  it("accepts the hybrid backend when a 2D axisymmetric segment exists", () => {
    const design = createStraightHornDesign();
    design.solverSettings.backend = "fdtd-2d-hybrid";
    design.segments[0].surface.dimensionality = "two-d-axisymmetric";

    expect(validateDesign(design)).toEqual([]);
  });

  it("rejects the hybrid backend without a 2D axisymmetric segment", () => {
    const design = createStraightHornDesign();
    design.solverSettings.backend = "fdtd-2d-hybrid";

    expect(validateDesign(design)).toContain("2D FDTD hybrid backend requires at least one 2D axisymmetric segment surface.");
  });

  it("accepts the 3D mesh FEM backend when a 3D segment exists", () => {
    const design = createStraightHornDesign();
    design.solverSettings.backend = "mesh-3d-fem";
    design.segments[0].surface.dimensionality = "three-d";

    expect(validateDesign(design)).toEqual([]);
  });

  it("rejects the 3D mesh FEM backend without a 3D segment", () => {
    const design = createStraightHornDesign();
    design.solverSettings.backend = "mesh-3d-fem";

    expect(validateDesign(design)).toContain("3D mesh FEM backend requires at least one 3D segment surface.");
  });

  it("rejects invalid calibration dataset ids and blend values", () => {
    const design = createStraightHornDesign();
    design.solverSettings.calibration = {
      enabled: true,
      measuredFirstModeHz: 90,
      datasetId: "missing-dataset",
      datasetBlend: 1.4
    };

    expect(validateDesign(design)).toContain("Calibration dataset missing-dataset is not available.");
    expect(validateDesign(design)).toContain("Calibration dataset blend must be between 0 and 1.");
  });

  it("rejects invalid preset metadata", () => {
    const design = createStraightHornDesign();
    design.presetMetadata = {
      category: "train-horn",
      manufacturer: "Example",
      model: "Bad preset",
      sourceConfidence: "sourced",
      sourceUrls: ["not-a-url"],
      vectorSilhouettePath: "",
      materialComposition: "",
      wallThicknessMeters: -0.001,
      dimensions: {
        overallLengthMeters: -1,
        bellDiameterMeters: 0
      },
      airflow: {
        pressurePa: -1,
        flowRateM3S: -0.1
      },
      frequencyEstimates: [{ label: "bad", note: "C4", frequencyHz: 0 }],
      calibrationNotes: []
    };

    expect(validateDesign(design)).toContain("Preset metadata source URL not-a-url must be a valid URL.");
    expect(validateDesign(design)).toContain("Preset metadata vector silhouette path is required.");
    expect(validateDesign(design)).toContain("Preset metadata material composition is required.");
    expect(validateDesign(design)).toContain("Preset metadata wall thickness must not be negative.");
    expect(validateDesign(design)).toContain("Preset metadata overall length must be greater than 0 m.");
    expect(validateDesign(design)).toContain("Preset metadata bell diameter must be greater than 0 m.");
    expect(validateDesign(design)).toContain("Preset metadata pressure must not be negative.");
    expect(validateDesign(design)).toContain("Preset metadata airflow must not be negative.");
    expect(validateDesign(design)).toContain("Preset metadata frequency bad must be greater than 0 Hz.");
  });
});
