import type { Material, MaterialCategory, MaterialComponent } from "../model/types";

export interface MaterialComponentSpec {
  materialId: string;
  fraction: number;
}

interface ElementDefinition {
  atomicNumber: number;
  symbol: string;
  name: string;
  densityKgM3: number;
}

const elementRows: Array<[number, string, string, number]> = [
  [1, "H", "Hydrogen", 0.0899], [2, "He", "Helium", 0.1785], [3, "Li", "Lithium", 534], [4, "Be", "Beryllium", 1850],
  [5, "B", "Boron", 2340], [6, "C", "Carbon", 2260], [7, "N", "Nitrogen", 1.251], [8, "O", "Oxygen", 1.429],
  [9, "F", "Fluorine", 1.696], [10, "Ne", "Neon", 0.9002], [11, "Na", "Sodium", 971], [12, "Mg", "Magnesium", 1738],
  [13, "Al", "Aluminum", 2700], [14, "Si", "Silicon", 2330], [15, "P", "Phosphorus", 1820], [16, "S", "Sulfur", 2070],
  [17, "Cl", "Chlorine", 3.2], [18, "Ar", "Argon", 1.784], [19, "K", "Potassium", 862], [20, "Ca", "Calcium", 1550],
  [21, "Sc", "Scandium", 2985], [22, "Ti", "Titanium", 4507], [23, "V", "Vanadium", 6110], [24, "Cr", "Chromium", 7190],
  [25, "Mn", "Manganese", 7470], [26, "Fe", "Iron", 7874], [27, "Co", "Cobalt", 8900], [28, "Ni", "Nickel", 8908],
  [29, "Cu", "Copper", 8960], [30, "Zn", "Zinc", 7140], [31, "Ga", "Gallium", 5910], [32, "Ge", "Germanium", 5323],
  [33, "As", "Arsenic", 5727], [34, "Se", "Selenium", 4819], [35, "Br", "Bromine", 3120], [36, "Kr", "Krypton", 3.75],
  [37, "Rb", "Rubidium", 1532], [38, "Sr", "Strontium", 2630], [39, "Y", "Yttrium", 4472], [40, "Zr", "Zirconium", 6511],
  [41, "Nb", "Niobium", 8570], [42, "Mo", "Molybdenum", 10280], [43, "Tc", "Technetium", 11500], [44, "Ru", "Ruthenium", 12370],
  [45, "Rh", "Rhodium", 12410], [46, "Pd", "Palladium", 12023], [47, "Ag", "Silver", 10490], [48, "Cd", "Cadmium", 8650],
  [49, "In", "Indium", 7310], [50, "Sn", "Tin", 7310], [51, "Sb", "Antimony", 6697], [52, "Te", "Tellurium", 6240],
  [53, "I", "Iodine", 4940], [54, "Xe", "Xenon", 5.9], [55, "Cs", "Cesium", 1879], [56, "Ba", "Barium", 3510],
  [57, "La", "Lanthanum", 6146], [58, "Ce", "Cerium", 6689], [59, "Pr", "Praseodymium", 6640], [60, "Nd", "Neodymium", 7010],
  [61, "Pm", "Promethium", 7260], [62, "Sm", "Samarium", 7353], [63, "Eu", "Europium", 5244], [64, "Gd", "Gadolinium", 7901],
  [65, "Tb", "Terbium", 8219], [66, "Dy", "Dysprosium", 8551], [67, "Ho", "Holmium", 8795], [68, "Er", "Erbium", 9066],
  [69, "Tm", "Thulium", 9321], [70, "Yb", "Ytterbium", 6570], [71, "Lu", "Lutetium", 9841], [72, "Hf", "Hafnium", 13310],
  [73, "Ta", "Tantalum", 16690], [74, "W", "Tungsten", 19250], [75, "Re", "Rhenium", 21020], [76, "Os", "Osmium", 22590],
  [77, "Ir", "Iridium", 22560], [78, "Pt", "Platinum", 21450], [79, "Au", "Gold", 19300], [80, "Hg", "Mercury", 13534],
  [81, "Tl", "Thallium", 11850], [82, "Pb", "Lead", 11340], [83, "Bi", "Bismuth", 9780], [84, "Po", "Polonium", 9196],
  [85, "At", "Astatine", 7000], [86, "Rn", "Radon", 9.73], [87, "Fr", "Francium", 1870], [88, "Ra", "Radium", 5500],
  [89, "Ac", "Actinium", 10070], [90, "Th", "Thorium", 11724], [91, "Pa", "Protactinium", 15370], [92, "U", "Uranium", 19050],
  [93, "Np", "Neptunium", 20450], [94, "Pu", "Plutonium", 19840], [95, "Am", "Americium", 13670], [96, "Cm", "Curium", 13510],
  [97, "Bk", "Berkelium", 14780], [98, "Cf", "Californium", 15100], [99, "Es", "Einsteinium", 8840], [100, "Fm", "Fermium", 9700],
  [101, "Md", "Mendelevium", 10000], [102, "No", "Nobelium", 9900], [103, "Lr", "Lawrencium", 15000], [104, "Rf", "Rutherfordium", 18000],
  [105, "Db", "Dubnium", 21000], [106, "Sg", "Seaborgium", 23000], [107, "Bh", "Bohrium", 26000], [108, "Hs", "Hassium", 27000],
  [109, "Mt", "Meitnerium", 27800], [110, "Ds", "Darmstadtium", 28100], [111, "Rg", "Roentgenium", 28200], [112, "Cn", "Copernicium", 14400],
  [113, "Nh", "Nihonium", 16000], [114, "Fl", "Flerovium", 14000], [115, "Mc", "Moscovium", 13500], [116, "Lv", "Livermorium", 12500],
  [117, "Ts", "Tennessine", 7300], [118, "Og", "Oganesson", 5000]
];

const elementDefinitions: ElementDefinition[] = elementRows.map(([atomicNumber, symbol, name, densityKgM3]) => ({ atomicNumber, symbol, name, densityKgM3 }));

const commonEngineeringMaterials: Material[] = [
  { id: "brass", name: "Cartridge brass", category: "alloy", densityKgM3: 8530, youngsModulusPa: 100e9, poissonRatio: 0.34, dampingLossFactor: 0.002, thermalConductivityWmK: 120 },
  { id: "steel", name: "Carbon steel", category: "alloy", densityKgM3: 7850, youngsModulusPa: 200e9, poissonRatio: 0.29, dampingLossFactor: 0.0015, thermalConductivityWmK: 50 },
  { id: "aluminum", name: "Aluminum 6061", category: "alloy", densityKgM3: 2700, youngsModulusPa: 69e9, poissonRatio: 0.33, dampingLossFactor: 0.003, thermalConductivityWmK: 167 },
  { id: "tin", name: "Tin", category: "metal", densityKgM3: 7310, youngsModulusPa: 50e9, poissonRatio: 0.36, dampingLossFactor: 0.004, thermalConductivityWmK: 67 },
  { id: "carbon", name: "Graphitic carbon", category: "ceramic", densityKgM3: 2260, youngsModulusPa: 32e9, poissonRatio: 0.2, dampingLossFactor: 0.006, thermalConductivityWmK: 140 },
  { id: "carbon-nanotube", name: "Carbon nanotube composite", category: "composite", densityKgM3: 1400, youngsModulusPa: 600e9, poissonRatio: 0.19, dampingLossFactor: 0.001, thermalConductivityWmK: 3000 },
  { id: "uranium", name: "Uranium", category: "metal", densityKgM3: 19050, youngsModulusPa: 208e9, poissonRatio: 0.23, dampingLossFactor: 0.0025, thermalConductivityWmK: 27.5 },
  { id: "polycarbonate", name: "Polycarbonate", category: "plastic", densityKgM3: 1200, youngsModulusPa: 2.4e9, poissonRatio: 0.37, dampingLossFactor: 0.035, thermalConductivityWmK: 0.2 },
  { id: "silicone-rubber", name: "Silicone rubber", category: "rubber", densityKgM3: 1100, youngsModulusPa: 0.01e9, poissonRatio: 0.49, dampingLossFactor: 0.12, thermalConductivityWmK: 0.2 },
  { id: "natural-rubber", name: "Natural rubber", category: "rubber", densityKgM3: 930, youngsModulusPa: 0.02e9, poissonRatio: 0.49, dampingLossFactor: 0.15, thermalConductivityWmK: 0.13 },
  { id: "abs-plastic", name: "ABS plastic", category: "plastic", densityKgM3: 1040, youngsModulusPa: 2.1e9, poissonRatio: 0.35, dampingLossFactor: 0.045, thermalConductivityWmK: 0.18 },
  { id: "nylon", name: "Nylon", category: "polymer", densityKgM3: 1150, youngsModulusPa: 2.7e9, poissonRatio: 0.39, dampingLossFactor: 0.04, thermalConductivityWmK: 0.25 },
  { id: "epoxy-resin", name: "Epoxy resin", category: "polymer", densityKgM3: 1180, youngsModulusPa: 3.2e9, poissonRatio: 0.35, dampingLossFactor: 0.03, thermalConductivityWmK: 0.2 },
  { id: "fiberglass-composite", name: "Fiberglass composite", category: "composite", densityKgM3: 1850, youngsModulusPa: 25e9, poissonRatio: 0.22, dampingLossFactor: 0.018, thermalConductivityWmK: 0.35 },
  { id: "carbon-fiber-composite", name: "Carbon fiber composite", category: "composite", densityKgM3: 1600, youngsModulusPa: 70e9, poissonRatio: 0.28, dampingLossFactor: 0.012, thermalConductivityWmK: 5 },
  { id: "borosilicate-glass", name: "Borosilicate glass", category: "glass", densityKgM3: 2230, youngsModulusPa: 64e9, poissonRatio: 0.2, dampingLossFactor: 0.004, thermalConductivityWmK: 1.2 },
  { id: "soda-lime-glass", name: "Soda lime glass", category: "glass", densityKgM3: 2500, youngsModulusPa: 70e9, poissonRatio: 0.22, dampingLossFactor: 0.005, thermalConductivityWmK: 1 },
  { id: "quartz-crystal", name: "Quartz crystal", category: "crystal", densityKgM3: 2650, youngsModulusPa: 72e9, poissonRatio: 0.17, dampingLossFactor: 0.0005, thermalConductivityWmK: 6.5 },
  { id: "sapphire-crystal", name: "Sapphire crystal", category: "crystal", densityKgM3: 3980, youngsModulusPa: 345e9, poissonRatio: 0.23, dampingLossFactor: 0.0003, thermalConductivityWmK: 35 },
  { id: "alumina-ceramic", name: "Alumina ceramic", category: "ceramic", densityKgM3: 3900, youngsModulusPa: 300e9, poissonRatio: 0.22, dampingLossFactor: 0.001, thermalConductivityWmK: 30 },
  { id: "monel-piston", name: "Monel (nickel alloy)", category: "alloy", densityKgM3: 8800, youngsModulusPa: 179e9, poissonRatio: 0.32, dampingLossFactor: 0.0018, thermalConductivityWmK: 22 },
  { id: "nitrile-rubber-gasket", name: "Nitrile rubber (gasket)", category: "rubber", densityKgM3: 1000, youngsModulusPa: 1e7, poissonRatio: 0.49, dampingLossFactor: 0.12, thermalConductivityWmK: 0.25 },
  // Cork conforms well but is stiffer than an elastomer: a good, not perfect, seat.
  { id: "cork", name: "Cork", category: "polymer", densityKgM3: 240, youngsModulusPa: 0.02e9, poissonRatio: 0.1, dampingLossFactor: 0.08, thermalConductivityWmK: 0.045 },
  // The viscous oil layer between a piston and its casing — the real seal on a
  // trumpet valve.
  { id: "valve-oil-film", name: "Valve oil film", category: "polymer", densityKgM3: 850, youngsModulusPa: 1e6, poissonRatio: 0.49, dampingLossFactor: 0.35, thermalConductivityWmK: 0.15 }
];

export const periodicElementMaterials: Material[] = elementDefinitions.map(createElementMaterial);

export const materialLibrary: Material[] = [
  ...commonEngineeringMaterials,
  ...periodicElementMaterials.filter((element) => !commonEngineeringMaterials.some((material) => material.id === element.id))
];

export function getMaterialById(id: string): Material {
  const material = materialLibrary.find((candidate) => candidate.id === id);
  if (!material) throw new Error(`Unknown material: ${id}`);
  return material;
}

const fallbackMaterial: Material = {
  id: "unknown",
  name: "Unknown material",
  category: "metal",
  densityKgM3: 8000,
  youngsModulusPa: 100e9,
  poissonRatio: 0.3,
  dampingLossFactor: 0.01,
  thermalConductivityWmK: 50
};

// Resolve a material id against a design's own material list first (so custom
// blends assigned to components work), then the global library, then a safe
// default. Never throws — used on the live solve path.
export function resolveMaterial(materials: Material[], id: string): Material {
  return materials.find((material) => material.id === id) ?? materialLibrary.find((material) => material.id === id) ?? fallbackMaterial;
}

export function createMaterialMixture(id: string, name: string, components: MaterialComponentSpec[]): Material {
  const fractionSum = components.reduce((sum, component) => sum + Math.max(component.fraction, 0), 0);
  const normalized = components.map((component): MaterialComponent => ({
    materialId: component.materialId,
    fraction: fractionSum > 0 ? Math.max(component.fraction, 0) / fractionSum : 0
  }));
  const weighted = normalized.map((component) => ({
    material: getMaterialById(component.materialId),
    fraction: component.fraction
  }));

  return {
    id,
    name,
    category: "mixture",
    densityKgM3: weightedAverage(weighted, "densityKgM3"),
    youngsModulusPa: harmonicAverage(weighted, "youngsModulusPa"),
    poissonRatio: weightedAverage(weighted, "poissonRatio"),
    dampingLossFactor: weightedAverage(weighted, "dampingLossFactor"),
    thermalConductivityWmK: harmonicAverage(weighted, "thermalConductivityWmK"),
    components: normalized
  };
}

export function estimateWallLoss(material: Material, frequencyHz: number): number {
  const normalizedFrequency = Math.sqrt(Math.max(frequencyHz, 1) / 1000);
  const stiffnessFactor = Math.sqrt(100e9 / Math.max(material.youngsModulusPa, 1));
  return material.dampingLossFactor * normalizedFrequency * stiffnessFactor;
}

function createElementMaterial(element: ElementDefinition): Material {
  const category: MaterialCategory = isMetalElement(element.atomicNumber) ? "metal" : "element";
  return {
    id: `element-${slugify(element.name)}`,
    name: `${element.name} (${element.symbol})`,
    category: "element",
    densityKgM3: element.densityKgM3,
    youngsModulusPa: estimateElementYoungsModulus(element, category),
    poissonRatio: category === "metal" ? 0.3 : 0.25,
    dampingLossFactor: element.densityKgM3 < 10 ? 0.08 : 0.006,
    thermalConductivityWmK: estimateElementThermalConductivity(element, category)
  };
}

function isMetalElement(atomicNumber: number): boolean {
  return !new Set([1, 2, 5, 6, 7, 8, 9, 10, 14, 15, 16, 17, 18, 33, 34, 35, 36, 52, 53, 54, 85, 86, 117, 118]).has(atomicNumber);
}

function estimateElementYoungsModulus(element: ElementDefinition, category: MaterialCategory): number {
  if (element.name === "Carbon") return 32e9;
  if (element.name === "Iron") return 211e9;
  if (element.name === "Uranium") return 208e9;
  if (element.densityKgM3 < 10) return 0.001e9;
  return category === "metal" ? Math.min(250e9, Math.max(10e9, element.densityKgM3 * 12e6)) : 8e9;
}

function estimateElementThermalConductivity(element: ElementDefinition, category: MaterialCategory): number {
  if (element.name === "Carbon") return 140;
  if (element.name === "Copper") return 400;
  if (element.name === "Aluminum") return 237;
  if (element.name === "Iron") return 80;
  if (element.densityKgM3 < 10) return 0.02;
  return category === "metal" ? Math.min(250, Math.max(5, element.densityKgM3 / 100)) : 0.5;
}

function weightedAverage(items: Array<{ material: Material; fraction: number }>, key: keyof Pick<Material, "densityKgM3" | "poissonRatio" | "dampingLossFactor">): number {
  return items.reduce((sum, item) => sum + Number(item.material[key]) * item.fraction, 0);
}

function harmonicAverage(items: Array<{ material: Material; fraction: number }>, key: keyof Pick<Material, "youngsModulusPa" | "thermalConductivityWmK">): number {
  const denominator = items.reduce((sum, item) => sum + item.fraction / Math.max(Number(item.material[key]), 1e-9), 0);
  return denominator > 0 ? 1 / denominator : 0;
}

function slugify(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}
