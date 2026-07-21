export interface LatLng { lat: number; lng: number; }

// Andrew's monotone chain — used only to approximate a kebele outline from its
// fields' centroids for the map's "kebele boundaries" layer; we don't have real
// administrative GIS boundaries for Bahir Dar Zuria's kebeles in this dataset.
export function convexHull(points: LatLng[]): LatLng[] {
  if (points.length < 3) return points;
  const pts = [...points].sort((a, b) => (a.lng - b.lng) || (a.lat - b.lat));
  const cross = (o: LatLng, a: LatLng, b: LatLng) => (a.lng - o.lng) * (b.lat - o.lat) - (a.lat - o.lat) * (b.lng - o.lng);

  const lower: LatLng[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: LatLng[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  upper.pop();
  lower.pop();
  return [...lower, ...upper];
}
