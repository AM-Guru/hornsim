import { createMaterialMixture, estimateWallLoss, getMaterialById, materialLibrary } from "./materials";

describe("material library", () => {
  it("contains common and unusual materials needed by the spec", () => {
    expect(materialLibrary.map((material) => material.id)).toEqual(
      expect.arrayContaining(["brass", "steel", "aluminum", "carbon-nanotube", "uranium"])
    );
  });

  it("contains all periodic table elements plus common non-metal material families", () => {
    expect(materialLibrary.filter((material) => material.category === "element")).toHaveLength(118);
    expect(materialLibrary.map((material) => material.id)).toEqual(
      expect.arrayContaining([
        "element-hydrogen",
        "element-carbon",
        "element-iron",
        "element-uranium",
        "silicone-rubber",
        "borosilicate-glass",
        "quartz-crystal",
        "fiberglass-composite"
      ])
    );
  });

  it("retrieves material by id", () => {
    expect(getMaterialById("brass").name).toBe("Cartridge brass");
  });

  it("estimates higher loss for more damped materials", () => {
    const brass = getMaterialById("brass");
    const polymer = getMaterialById("polycarbonate");

    expect(estimateWallLoss(polymer, 1000)).toBeGreaterThan(estimateWallLoss(brass, 1000));
  });

  it("creates weighted material mixtures from library components", () => {
    const mixture = createMaterialMixture("mix-brass-rubber", "Brass rubber laminate", [
      { materialId: "brass", fraction: 0.7 },
      { materialId: "silicone-rubber", fraction: 0.3 }
    ]);

    expect(mixture.category).toBe("mixture");
    expect(mixture.components).toHaveLength(2);
    expect(mixture.densityKgM3).toBeLessThan(getMaterialById("brass").densityKgM3);
    expect(mixture.densityKgM3).toBeGreaterThan(getMaterialById("silicone-rubber").densityKgM3);
  });
});
