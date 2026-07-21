// Fixed categorical assignment — color follows the crop identity, never chart rank,
// so filtering the view never repaints the surviving series' colors.
const CROP_ORDER = ["teff", "maize", "wheat", "barley", "finger_millet", "chickpea", "khat", "vegetables"];

export function cropColor(crop: string, series: string[]): string {
  const idx = CROP_ORDER.indexOf(crop);
  return idx >= 0 ? series[idx] : "#9aa196"; // fallow / unknown -> neutral gray
}
