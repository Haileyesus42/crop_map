import { useTheme } from "../../context/ThemeContext";

// Recharts renders these as raw SVG presentation attributes (fill/stroke), which do
// NOT resolve CSS custom properties the way an inline `style` prop does — so chart
// colors must be plain hex, mirrored here from tokens.css for each theme.
const LIGHT = {
  series: ["#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4", "#008300", "#4a3aa7", "#e34948"],
  grid: "#e1e0d9",
  axis: "#c3c2b7",
  muted: "#898781",
  surface: "#ffffff",
};

const DARK = {
  series: ["#3987e5", "#d95926", "#199e70", "#c98500", "#d55181", "#008300", "#9085e9", "#e66767"],
  grid: "#2c2c2a",
  axis: "#383835",
  muted: "#898781",
  surface: "#1a251e",
};

export function useChartColors() {
  const { theme } = useTheme();
  return theme === "dark" ? DARK : LIGHT;
}

export function chartAxisProps(muted: string, axis: string) {
  return {
    tick: { fontSize: 11, fill: muted },
    tickLine: false,
    axisLine: { stroke: axis },
  };
}

export function chartGridProps(grid: string) {
  return {
    stroke: grid,
    strokeDasharray: "3 3",
    vertical: false,
  };
}
