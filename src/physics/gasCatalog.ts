import type { GasMixture } from "../model/types";

export interface GasSpecies {
  id: string;
  name: string;
  molarMassKgPerMol: number;
  gamma: number;
  dynamicViscosityPaS: number;
}

export interface GasMixtureComponentSpec {
  speciesId: string;
  fraction: number;
}

export const gasSpeciesCatalog: GasSpecies[] = [
  { id: "nitrogen", name: "Nitrogen", molarMassKgPerMol: 0.0280134, gamma: 1.4, dynamicViscosityPaS: 0.0000176 },
  { id: "oxygen", name: "Oxygen", molarMassKgPerMol: 0.031998, gamma: 1.395, dynamicViscosityPaS: 0.0000205 },
  { id: "argon", name: "Argon", molarMassKgPerMol: 0.039948, gamma: 1.667, dynamicViscosityPaS: 0.0000223 },
  { id: "helium", name: "Helium", molarMassKgPerMol: 0.004002602, gamma: 1.667, dynamicViscosityPaS: 0.0000196 },
  { id: "neon", name: "Neon", molarMassKgPerMol: 0.0201797, gamma: 1.667, dynamicViscosityPaS: 0.0000315 },
  { id: "krypton", name: "Krypton", molarMassKgPerMol: 0.083798, gamma: 1.667, dynamicViscosityPaS: 0.0000251 },
  { id: "xenon", name: "Xenon", molarMassKgPerMol: 0.131293, gamma: 1.667, dynamicViscosityPaS: 0.0000226 },
  { id: "radon", name: "Radon", molarMassKgPerMol: 0.222, gamma: 1.667, dynamicViscosityPaS: 0.000026 },
  { id: "oganesson", name: "Oganesson (theoretical)", molarMassKgPerMol: 0.294, gamma: 1.667, dynamicViscosityPaS: 0.00003 },
  { id: "hydrogen", name: "Hydrogen", molarMassKgPerMol: 0.00201588, gamma: 1.41, dynamicViscosityPaS: 0.00000876 },
  { id: "carbon-dioxide", name: "Carbon dioxide", molarMassKgPerMol: 0.0440095, gamma: 1.289, dynamicViscosityPaS: 0.0000148 },
  { id: "methane", name: "Methane", molarMassKgPerMol: 0.016043, gamma: 1.31, dynamicViscosityPaS: 0.000011 },
  { id: "water-vapor", name: "Water vapor", molarMassKgPerMol: 0.01801528, gamma: 1.33, dynamicViscosityPaS: 0.0000099 }
];

export function getGasSpeciesById(id: string): GasSpecies {
  const species = gasSpeciesCatalog.find((candidate) => candidate.id === id);
  if (!species) throw new Error(`Unknown gas species: ${id}`);
  return species;
}

export function createGasMixture(
  id: string,
  name: string,
  components: GasMixtureComponentSpec[],
  temperatureCelsius = 20,
  staticPressurePa = 101325,
  relativeHumidity = 0
): GasMixture {
  const fractionSum = components.reduce((sum, component) => sum + Math.max(component.fraction, 0), 0);
  const normalized = components.map((component) => {
    const species = getGasSpeciesById(component.speciesId);
    return {
      id: species.id,
      name: species.name,
      fraction: fractionSum > 0 ? Math.max(component.fraction, 0) / fractionSum : 0,
      molarMassKgPerMol: species.molarMassKgPerMol,
      gamma: species.gamma
    };
  });

  return {
    id,
    name,
    temperatureCelsius,
    staticPressurePa,
    relativeHumidity,
    components: normalized
  };
}

export const dryAir = createGasMixture("gas-air", "Dry air", [
  { speciesId: "nitrogen", fraction: 0.78084 },
  { speciesId: "oxygen", fraction: 0.20946 },
  { speciesId: "argon", fraction: 0.00934 }
]);

export const helium = createGasMixture("gas-helium", "Helium", [
  { speciesId: "helium", fraction: 1 }
]);

export const neon = createGasMixture("gas-neon", "Neon", [
  { speciesId: "neon", fraction: 1 }
]);

export const krypton = createGasMixture("gas-krypton", "Krypton", [
  { speciesId: "krypton", fraction: 1 }
]);

export const xenon = createGasMixture("gas-xenon", "Xenon", [
  { speciesId: "xenon", fraction: 1 }
]);

export const radon = createGasMixture("gas-radon", "Radon", [
  { speciesId: "radon", fraction: 1 }
]);

export const oganesson = createGasMixture("gas-oganesson", "Oganesson theoretical gas", [
  { speciesId: "oganesson", fraction: 1 }
]);

export const hydrogen = createGasMixture("gas-hydrogen", "Hydrogen", [
  { speciesId: "hydrogen", fraction: 1 }
]);

export const carbonDioxide = createGasMixture("gas-carbon-dioxide", "Carbon dioxide", [
  { speciesId: "carbon-dioxide", fraction: 1 }
]);

export const gasPresetLibrary: GasMixture[] = [
  dryAir,
  helium,
  neon,
  krypton,
  xenon,
  radon,
  oganesson,
  hydrogen,
  carbonDioxide,
  createGasMixture("gas-heliox-80-20", "Heliox 80/20", [
    { speciesId: "helium", fraction: 0.8 },
    { speciesId: "oxygen", fraction: 0.2 }
  ])
];
