const ESCAPE_MAP: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

// Escapes a data-derived value before interpolating it into an HTML string that
// bypasses React (e.g. Leaflet's L.divIcon `html`, bindPopup, bindTooltip).
// Never needed for JSX — {value} in JSX is auto-escaped by React already.
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ESCAPE_MAP[c]);
}
