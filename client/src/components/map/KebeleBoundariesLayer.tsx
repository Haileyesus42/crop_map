import { useMemo } from "react";
import { Polygon, Tooltip } from "react-leaflet";
import { convexHull } from "../../lib/geo";

interface FieldPoint { kebele: string; centroid_lat: number; centroid_lng: number; }

export function KebeleBoundariesLayer({ fields }: { fields: FieldPoint[] }) {
  const hulls = useMemo(() => {
    const byKebele = new Map<string, FieldPoint[]>();
    for (const f of fields) {
      const arr = byKebele.get(f.kebele) ?? [];
      arr.push(f);
      byKebele.set(f.kebele, arr);
    }
    return [...byKebele.entries()].map(([kebele, pts]) => ({
      kebele,
      hull: convexHull(pts.map((p) => ({ lat: p.centroid_lat, lng: p.centroid_lng }))),
      count: pts.length,
    })).filter((h) => h.hull.length >= 3);
  }, [fields]);

  return (
    <>
      {hulls.map((h) => (
        <Polygon
          key={h.kebele}
          positions={h.hull.map((p) => [p.lat, p.lng])}
          pathOptions={{ color: "#1b4d28", weight: 1.5, dashArray: "6 4", fill: false }}
        >
          <Tooltip sticky>{h.kebele} ({h.count} fields) — approximate boundary</Tooltip>
        </Polygon>
      ))}
    </>
  );
}
