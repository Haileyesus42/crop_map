export const CONDITION_HEX: Record<string, string> = {
  good: "#2f7d42",
  watch: "#b8860b",
  stress: "#c0392b",
  no_data: "#9aa196",
};

export function conditionColor(condition: string | undefined): string {
  return CONDITION_HEX[condition ?? "no_data"] ?? CONDITION_HEX.no_data;
}
