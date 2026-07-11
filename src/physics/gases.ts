import type { GasMixture } from "../model/types";
import { dryAir as catalogDryAir, getGasSpeciesById, helium as catalogHelium } from "./gasCatalog";

const R = 8.31446261815324;

export interface GasProperties {
  molarMassKgPerMol: number;
  gamma: number;
  densityKgM3: number;
  speedOfSoundMS: number;
  dynamicViscosityPaS: number;
  waterVaporPressurePa: number;
}

export const dryAir: GasMixture = catalogDryAir;
export const helium: GasMixture = catalogHelium;

export function deriveGasProperties(gas: GasMixture): GasProperties {
  const fractionSum = gas.components.reduce((sum, component) => sum + component.fraction, 0);
  const normalized = gas.components.map((component) => ({
    ...component,
    fraction: fractionSum > 0 ? component.fraction / fractionSum : 0
  }));
  const temperatureK = gas.temperatureCelsius + 273.15;
  const relativeHumidity = Math.min(1, Math.max(0, gas.relativeHumidity));
  const saturationPressurePa = estimateSaturationVaporPressurePa(gas.temperatureCelsius);
  const waterVaporPressurePa = Math.min(gas.staticPressurePa * 0.99, relativeHumidity * saturationPressurePa);
  const waterMoleFraction = Math.max(0, waterVaporPressurePa / Math.max(gas.staticPressurePa, 1));
  const dryMoleFraction = Math.max(0, 1 - waterMoleFraction);
  const humidComponents = normalized.map((component) => ({
    ...component,
    fraction: component.fraction * dryMoleFraction
  }));

  if (waterMoleFraction > 0) {
    const water = getGasSpeciesById("water-vapor");
    humidComponents.push({
      id: water.id,
      name: water.name,
      fraction: waterMoleFraction,
      molarMassKgPerMol: water.molarMassKgPerMol,
      gamma: water.gamma
    });
  }

  const molarMass = humidComponents.reduce((sum, component) => sum + component.fraction * component.molarMassKgPerMol, 0);
  const gamma = humidComponents.reduce((sum, component) => sum + component.fraction * component.gamma, 0);
  const densityKgM3 = (gas.staticPressurePa * molarMass) / (R * temperatureK);
  const speedOfSoundMS = Math.sqrt((gamma * R * temperatureK) / molarMass);
  const dynamicViscosityPaS = humidComponents.reduce((sum, component) => {
    return sum + component.fraction * getComponentViscosity(component.id);
  }, 0);

  return {
    molarMassKgPerMol: molarMass,
    gamma,
    densityKgM3,
    speedOfSoundMS,
    dynamicViscosityPaS,
    waterVaporPressurePa
  };
}

function estimateSaturationVaporPressurePa(temperatureCelsius: number): number {
  return 611.21 * Math.exp((18.678 - temperatureCelsius / 234.5) * (temperatureCelsius / (257.14 + temperatureCelsius)));
}

function getComponentViscosity(componentId: string): number {
  try {
    return getGasSpeciesById(componentId).dynamicViscosityPaS;
  } catch {
    return 0.000018;
  }
}
