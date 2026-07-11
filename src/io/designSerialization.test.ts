import { createStraightHornDesign } from "../model/factory";
import { createMechanicalPart } from "../model/mechanicalParts";
import { createValveComponentLayer } from "../model/valves";
import { parseDesignJson, serializeDesignJson } from "./designSerialization";

describe("design serialization", () => {
  it("round-trips an acoustic design through formatted JSON", () => {
    const design = createStraightHornDesign();
    const parsed = parseDesignJson(serializeDesignJson(design));

    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.design).toEqual(design);
  });

  it("returns validation errors for malformed JSON", () => {
    const parsed = parseDesignJson("{not json");

    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.error).toContain("Invalid JSON");
  });

  it("accepts pre-Wave-21 designs without parts, grime, or valve layers", () => {
    const legacy = createStraightHornDesign() as unknown as Record<string, unknown>;
    delete legacy.mechanicalParts;
    const parsed = parseDesignJson(JSON.stringify(legacy));

    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.design.mechanicalParts).toBeUndefined();
  });

  it("round-trips a design with mechanical parts, grime, and valve layers", () => {
    const design = createStraightHornDesign();
    design.segments[0].grime = { amount: 0.4, character: "oily" };
    design.mechanicalParts = [createMechanicalPart("cavity", design.segments[0].id, 1, design.segments[0].materialId)];
    design.valves = [{
      id: "valve-1", label: "Valve 1", segmentId: design.segments[0].id, openFraction: 0, travelMeters: 0.012,
      transitionMs: 90, keyBinding: "1", areaCurve: "linear", pressed: false, pressTravelFraction: 0.6,
      components: [createValveComponentLayer("body", design.segments[0].materialId, 1)],
      grime: { amount: 0.2, character: "dust" }
    }];

    const parsed = parseDesignJson(serializeDesignJson(design));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.design).toEqual(design);
  });
});
