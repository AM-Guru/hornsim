import { dryAir, helium, deriveGasProperties } from "./gases";

describe("gas properties", () => {
  it("derives air speed of sound near room-temperature reference", () => {
    const properties = deriveGasProperties(dryAir);

    expect(properties.speedOfSoundMS).toBeGreaterThan(340);
    expect(properties.speedOfSoundMS).toBeLessThan(346);
    expect(properties.densityKgM3).toBeGreaterThan(1.1);
    expect(properties.densityKgM3).toBeLessThan(1.3);
  });

  it("derives faster sound speed for helium than air", () => {
    expect(deriveGasProperties(helium).speedOfSoundMS).toBeGreaterThan(900);
    expect(deriveGasProperties(helium).speedOfSoundMS).toBeGreaterThan(deriveGasProperties(dryAir).speedOfSoundMS);
  });

  it("raises air speed of sound when temperature increases", () => {
    const cold = deriveGasProperties({ ...dryAir, temperatureCelsius: 0 });
    const warm = deriveGasProperties({ ...dryAir, temperatureCelsius: 35 });

    expect(warm.speedOfSoundMS).toBeGreaterThan(cold.speedOfSoundMS);
  });

  it("reduces humid air density by replacing dry gas with water vapor", () => {
    const dry = deriveGasProperties({ ...dryAir, relativeHumidity: 0 });
    const humid = deriveGasProperties({ ...dryAir, relativeHumidity: 1 });

    expect(humid.densityKgM3).toBeLessThan(dry.densityKgM3);
    expect(humid.waterVaporPressurePa).toBeGreaterThan(2000);
  });
});
