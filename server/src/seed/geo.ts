import { Rng } from "./rng.js";

export interface KebeleDef {
  name: string;
  code: string; // short code for parcel numbers
  lat: number;
  lng: number;
  spreadDeg: number;
  lakeshore: boolean; // near Lake Tana or a river (Blue Nile / Andasa) — biases toward irrigation
}

// Approximate placements within the pilot woreda's bounding box (lat 11.35-11.75,
// lng 37.15-37.65), arranged around Bahir Dar city (~11.593, 37.390). Not surveyed
// cadastral centers — synthetic but internally consistent for demo purposes.
export const KEBELES: KebeleDef[] = [
  { name: "Sebatamit", code: "SBT", lat: 11.660, lng: 37.280, spreadDeg: 0.030, lakeshore: true },
  { name: "Wondata", code: "WND", lat: 11.400, lng: 37.200, spreadDeg: 0.028, lakeshore: false },
  { name: "Zenzelma", code: "ZNZ", lat: 11.680, lng: 37.360, spreadDeg: 0.025, lakeshore: true },
  { name: "Tis Abay", code: "TSB", lat: 11.480, lng: 37.570, spreadDeg: 0.030, lakeshore: true },
  { name: "Meshenti", code: "MSH", lat: 11.550, lng: 37.220, spreadDeg: 0.028, lakeshore: false },
  { name: "Yiganda", code: "YGD", lat: 11.620, lng: 37.550, spreadDeg: 0.030, lakeshore: false },
  { name: "Sekelet", code: "SKL", lat: 11.440, lng: 37.420, spreadDeg: 0.026, lakeshore: false },
  { name: "Debranta", code: "DBR", lat: 11.720, lng: 37.450, spreadDeg: 0.028, lakeshore: false },
  { name: "Wogelsa", code: "WGL", lat: 11.380, lng: 37.600, spreadDeg: 0.030, lakeshore: false },
  { name: "Andasa", code: "AND", lat: 11.520, lng: 37.470, spreadDeg: 0.026, lakeshore: true },
];

export function kebeleWeights(): [KebeleDef, number][] {
  // Kebeles nearer the lakeshore/river tend to have denser, smaller irrigated plots.
  return KEBELES.map((k) => [k, k.lakeshore ? 12 : 9]);
}

const METERS_PER_DEG_LAT = 111_320;

export function metersPerDegLng(lat: number): number {
  return 111_320 * Math.cos((lat * Math.PI) / 180);
}

export function randomPointInKebele(kebele: KebeleDef, rng: Rng): { lat: number; lng: number } {
  // Roughly gaussian-ish clustering toward the kebele center via averaged uniform samples.
  const jitter = () => (rng.float(-1, 1) + rng.float(-1, 1)) / 2;
  return {
    lat: kebele.lat + jitter() * kebele.spreadDeg,
    lng: kebele.lng + jitter() * kebele.spreadDeg,
  };
}

export function offsetPoint(lat: number, lng: number, meters: number, bearingDeg: number) {
  const bearing = (bearingDeg * Math.PI) / 180;
  const dLat = (meters * Math.cos(bearing)) / METERS_PER_DEG_LAT;
  const dLng = (meters * Math.sin(bearing)) / metersPerDegLng(lat);
  return { lat: lat + dLat, lng: lng + dLng };
}

/** Builds a small, slightly irregular polygon (GeoJSON Polygon) around a centroid for a given area in hectares. */
export function makeFieldBoundary(centroidLat: number, centroidLng: number, areaHa: number, rng: Rng) {
  const areaSqm = areaHa * 10_000;
  const side = Math.sqrt(areaSqm);
  const halfDiag = (Math.sqrt(2) * side) / 2;
  const rotation = rng.float(0, 360);
  const vertexCount = rng.int(4, 6);
  const angleStep = 360 / vertexCount;
  const corners = Array.from({ length: vertexCount }, (_, i) => {
    const irregularity = rng.float(0.82, 1.18);
    const bearing = rotation + i * angleStep + rng.float(-8, 8);
    const { lat, lng } = offsetPoint(centroidLat, centroidLng, halfDiag * irregularity, bearing);
    return [Number(lng.toFixed(7)), Number(lat.toFixed(7))];
  });
  corners.push(corners[0]);
  return {
    type: "Polygon" as const,
    coordinates: [corners],
  };
}

export function plusCodeLike(rng: Rng): string {
  const chars = "23456789CFGHJMPQRVWX";
  const part = (n: number) => Array.from({ length: n }, () => chars[rng.int(0, chars.length - 1)]).join("");
  return `${part(4)}+${part(2)}`;
}

export function parcelNumber(kebeleCode: string, year: number, seq: number): string {
  return `BDZ-${kebeleCode}-${year}-${String(seq).padStart(5, "0")}`;
}
