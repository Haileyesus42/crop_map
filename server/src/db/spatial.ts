// Shared spatial math for anything doing proximity queries against fields.centroid_lat/lng.
// Pattern: use boundingBox() as a cheap SQL prefilter (hits the centroid index), then
// haversineMeters() on the reduced candidate set for exact distance/sorting.

const METERS_PER_DEGREE_LAT = 111_320;

export function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6_371_000;
  const toRad = (v: number) => (v * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export interface BoundingBox {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

export function boundingBox(lat: number, lng: number, radiusM: number): BoundingBox {
  const latDelta = radiusM / METERS_PER_DEGREE_LAT;
  const lngDelta = radiusM / (METERS_PER_DEGREE_LAT * Math.cos((lat * Math.PI) / 180));
  return {
    minLat: lat - latDelta,
    maxLat: lat + latDelta,
    minLng: lng - lngDelta,
    maxLng: lng + lngDelta,
  };
}
