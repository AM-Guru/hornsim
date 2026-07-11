import { createGasMixture, gasPresetLibrary, gasSpeciesCatalog } from "./gasCatalog";

describe("gas catalog", () => {
  it("contains common horn simulation gases", () => {
    expect(gasSpeciesCatalog.map((gas) => gas.id)).toEqual(
      expect.arrayContaining(["nitrogen", "oxygen", "helium", "hydrogen", "carbon-dioxide", "water-vapor"])
    );
  });

  it("supports every noble gas species for atmosphere mixtures", () => {
    expect(gasSpeciesCatalog.map((gas) => gas.id)).toEqual(
      expect.arrayContaining(["helium", "neon", "argon", "krypton", "xenon", "radon", "oganesson"])
    );
  });

  it("creates normalized custom gas mixtures", () => {
    const mixture = createGasMixture("helium-oxygen", "Heliox", [
      { speciesId: "helium", fraction: 0.8 },
      { speciesId: "oxygen", fraction: 0.2 }
    ]);

    expect(mixture.components).toHaveLength(2);
    expect(mixture.components.reduce((sum, component) => sum + component.fraction, 0)).toBeCloseTo(1);
  });

  it("includes air, helium, hydrogen, and carbon dioxide presets", () => {
    expect(gasPresetLibrary.map((gas) => gas.id)).toEqual(
      expect.arrayContaining(["gas-air", "gas-helium", "gas-hydrogen", "gas-carbon-dioxide"])
    );
  });

  it("includes noble gas presets", () => {
    expect(gasPresetLibrary.map((gas) => gas.id)).toEqual(
      expect.arrayContaining(["gas-neon", "gas-krypton", "gas-xenon", "gas-radon", "gas-oganesson"])
    );
  });
});
