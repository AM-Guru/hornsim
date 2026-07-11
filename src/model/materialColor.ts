import type { Material, MaterialCategory } from "./types";

export interface MaterialAccent {
  css: string;
  hex: number;
}

// A stable color per material family so the blueprint, network, and 3D views
// all shade the same part the same way. Rubber/cork/plastic seals read warm and
// soft; metals read like brass/steel; glass/crystal cool; composites earthy.
export function materialAccentForCategory(category: MaterialCategory): MaterialAccent {
  switch (category) {
    case "rubber":
      return { css: "#7a4b3a", hex: 0x7a4b3a };
    case "plastic":
    case "polymer":
      return { css: "#4f7d86", hex: 0x4f7d86 };
    case "glass":
    case "crystal":
      return { css: "#8ab7c2", hex: 0x8ab7c2 };
    case "composite":
    case "ceramic":
      return { css: "#6c6f58", hex: 0x6c6f58 };
    case "element":
      return { css: "#8a8f98", hex: 0x8a8f98 };
    case "mixture":
      return { css: "#9a7b52", hex: 0x9a7b52 };
    case "metal":
    case "alloy":
    default:
      return { css: "#b08d57", hex: 0xb08d57 };
  }
}

export function materialAccent(material: Material | undefined): MaterialAccent {
  if (!material) return { css: "#9a8f68", hex: 0x9a8f68 };
  return materialAccentForCategory(material.category);
}

export function materialAccentById(materials: Material[], materialId: string): MaterialAccent {
  return materialAccent(materials.find((material) => material.id === materialId));
}
