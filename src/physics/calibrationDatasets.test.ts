import type { SolverCalibration } from "../model/types";
import {
  calibrationDatasets,
  computeDatasetCalibrationFactor,
  getCalibrationDataset,
  resolveCalibrationTargetHz
} from "./calibrationDatasets";

describe("measured and reference calibration datasets", () => {
  it("provides source-labeled train horn, wind instrument, vuvuzela, and siren datasets", () => {
    expect(calibrationDatasets.map((dataset) => dataset.id)).toEqual(expect.arrayContaining([
      "cal-nathan-k5la",
      "cal-nathan-p5",
      "cal-nathan-k3la",
      "cal-leslie-s5t",
      "cal-wabco-e2",
      "cal-trumpet-bb",
      "cal-trombone-bb",
      "cal-vuvuzela",
      "cal-air-raid-siren"
    ]));

    for (const dataset of calibrationDatasets) {
      expect(dataset.label.trim()).not.toBe("");
      expect(dataset.sourceLabel.trim()).not.toBe("");
      expect(dataset.sourceUrls.length).toBeGreaterThan(0);
      expect(dataset.firstModeHz).toBeGreaterThan(0);
      expect(dataset.responsePoints.length).toBeGreaterThan(0);
      expect(dataset.referenceAtmosphere.trim()).not.toBe("");
      expect(dataset.referenceMaterial.trim()).not.toBe("");
      expect(dataset.notes.length).toBeGreaterThan(0);
      expect(dataset.responsePoints.every((point) => point.frequencyHz > 0)).toBe(true);
    }
  });

  it("looks up datasets by stable id", () => {
    expect(getCalibrationDataset("cal-nathan-k5la")?.label).toBe("Nathan AirChime K5LA reference");
    expect(getCalibrationDataset("missing")).toBeUndefined();
  });

  it("uses selected dataset first mode for calibration targets", () => {
    const calibration: SolverCalibration = {
      enabled: true,
      measuredFirstModeHz: 80,
      datasetId: "cal-nathan-k5la",
      datasetBlend: 1
    };

    expect(resolveCalibrationTargetHz(calibration)).toBeCloseTo(getCalibrationDataset("cal-nathan-k5la")?.firstModeHz ?? 0);
    expect(computeDatasetCalibrationFactor(100, calibration).factor).toBeCloseTo((getCalibrationDataset("cal-nathan-k5la")?.firstModeHz ?? 0) / 100);
  });

  it("blends manual and dataset calibration targets when requested", () => {
    const calibration: SolverCalibration = {
      enabled: true,
      measuredFirstModeHz: 100,
      datasetId: "cal-trumpet-bb",
      datasetBlend: 0.5
    };

    const dataset = getCalibrationDataset("cal-trumpet-bb");
    const expectedTarget = (100 + (dataset?.firstModeHz ?? 0)) / 2;

    expect(resolveCalibrationTargetHz(calibration)).toBeCloseTo(expectedTarget);
    expect(computeDatasetCalibrationFactor(200, calibration)).toMatchObject({
      targetHz: expectedTarget,
      datasetId: "cal-trumpet-bb"
    });
  });
});
