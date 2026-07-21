export const CROPS = [
  "teff", "maize", "wheat", "barley", "finger_millet", "chickpea", "khat", "vegetables",
] as const;
export type Crop = (typeof CROPS)[number] | "fallow";

export const SOIL_CLASSES = ["vertisol", "nitisol", "luvisol", "cambisol"] as const;
export const IRRIGATION_TYPES = ["rainfed", "irrigated", "partially_irrigated"] as const;

export interface CropCalendarDef {
  crop: string;
  season: string;
  sowStartDoy: number;
  sowEndDoy: number;
  harvestStartDoy: number;
  harvestEndDoy: number;
  peakStartDoy: number;
  peakEndDoy: number;
}

// Realistic-order-of-magnitude meher (main-season) windows for the Ethiopian highlands.
// Khat and vegetables are grown near-continuously (irrigated smallholder plots), so their
// windows are left permissive; the seed generator treats their NDVI curves differently
// (near-evergreen / short multi-cropping cycles) rather than a single double-logistic season.
export const CROP_CALENDAR: CropCalendarDef[] = [
  { crop: "teff", season: "meher", sowStartDoy: 172, sowEndDoy: 215, harvestStartDoy: 305, harvestEndDoy: 350, peakStartDoy: 260, peakEndDoy: 285 },
  { crop: "maize", season: "meher", sowStartDoy: 121, sowEndDoy: 165, harvestStartDoy: 274, harvestEndDoy: 305, peakStartDoy: 220, peakEndDoy: 245 },
  { crop: "wheat", season: "meher", sowStartDoy: 152, sowEndDoy: 196, harvestStartDoy: 288, harvestEndDoy: 320, peakStartDoy: 240, peakEndDoy: 265 },
  { crop: "barley", season: "meher", sowStartDoy: 152, sowEndDoy: 190, harvestStartDoy: 280, harvestEndDoy: 310, peakStartDoy: 235, peakEndDoy: 258 },
  { crop: "finger_millet", season: "meher", sowStartDoy: 166, sowEndDoy: 205, harvestStartDoy: 300, harvestEndDoy: 340, peakStartDoy: 255, peakEndDoy: 280 },
  { crop: "chickpea", season: "meher", sowStartDoy: 245, sowEndDoy: 270, harvestStartDoy: 345, harvestEndDoy: 365, peakStartDoy: 300, peakEndDoy: 320 },
  { crop: "khat", season: "meher", sowStartDoy: 1, sowEndDoy: 365, harvestStartDoy: 1, harvestEndDoy: 365, peakStartDoy: 170, peakEndDoy: 190 },
  { crop: "vegetables", season: "meher", sowStartDoy: 1, sowEndDoy: 365, harvestStartDoy: 1, harvestEndDoy: 365, peakStartDoy: 180, peakEndDoy: 200 },
];

// Peak-season NDVI range per crop (canopy density proxy), used by the seed generator's
// double-logistic curve. Bare-soil floor (post-harvest / pre-emergence) is universal.
export const PEAK_NDVI_RANGE: Record<string, [number, number]> = {
  teff: [0.55, 0.68],
  maize: [0.70, 0.85],
  wheat: [0.65, 0.80],
  barley: [0.62, 0.78],
  finger_millet: [0.58, 0.72],
  chickpea: [0.55, 0.70],
  khat: [0.45, 0.60],
  vegetables: [0.60, 0.78],
};
export const BARE_SOIL_NDVI_RANGE: [number, number] = [0.12, 0.25];

export const VARIETIES_BY_CROP: Record<string, string[]> = {
  teff: ["Quncho", "Boset", "Dagim", "Kena"],
  maize: ["BH540", "BH661", "Melkassa-2", "Shone"],
  wheat: ["Kubsa", "Digalu", "Danda'a"],
  barley: ["Bahati", "HB-1307", "Traditional (local)"],
  finger_millet: ["Padet", "Tadesse", "Local"],
  chickpea: ["Arerti", "Habru", "Local"],
  khat: [],
  vegetables: ["Mixed vegetables"],
};

// Rotation weights: teff-dominant meher rotation on rainfed fields.
export const RAINFED_CROP_WEIGHTS: [string, number][] = [
  ["teff", 40], ["maize", 20], ["wheat", 14], ["barley", 12], ["finger_millet", 8], ["chickpea", 6],
];
// Irrigated / partially-irrigated fields skew toward khat and vegetables, but still grow staples.
export const IRRIGATED_CROP_WEIGHTS: [string, number][] = [
  ["vegetables", 35], ["khat", 25], ["teff", 15], ["maize", 15], ["wheat", 10],
];

export function calendarFor(crop: string): CropCalendarDef | undefined {
  return CROP_CALENDAR.find((c) => c.crop === crop);
}
