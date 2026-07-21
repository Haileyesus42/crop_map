import { useMemo } from "react";
import { CircleMarker, Polygon, Tooltip } from "react-leaflet";
import { convexHull } from "../../lib/geo";

interface AlertItem {
  id: string; field_id: string | null; kebele: string; type: string; severity: string;
  centroid_lat: number | null; centroid_lng: number | null; explanation?: string | null;
}
interface FieldPoint { kebele: string; centroid_lat: number; centroid_lng: number; }

const SEVERITY_COLOR: Record<string, string> = { watch: "#b8860b", alert: "#d95926", critical: "#c0392b" };

// Field-level alerts render as point markers; a kebele_drought_watch (no single field —
// a whole crop cohort in a kebele is declining) renders as a highlighted kebele boundary
// instead, per the spec: it's a regional condition, not 200 individual field pins.
export function AlertsLayer({
  items, fields, onFieldClick,
}: { items: AlertItem[]; fields: FieldPoint[]; onFieldClick: (id: string) => void }) {
  const fieldLevel = items.filter((a) => a.field_id && a.centroid_lat != null && a.centroid_lng != null);
  const kebeleLevel = items.filter((a) => !a.field_id);

  const kebeleHulls = useMemo(() => {
    if (!kebeleLevel.length) return [];
    const byKebele = new Map<string, FieldPoint[]>();
    for (const f of fields) {
      const arr = byKebele.get(f.kebele) ?? [];
      arr.push(f);
      byKebele.set(f.kebele, arr);
    }
    return kebeleLevel.map((a) => ({
      alert: a,
      hull: convexHull((byKebele.get(a.kebele) ?? []).map((p) => ({ lat: p.centroid_lat, lng: p.centroid_lng }))),
    })).filter((h) => h.hull.length >= 3);
  }, [kebeleLevel, fields]);

  return (
    <>
      {fieldLevel.map((a) => (
        <CircleMarker
          key={a.id}
          center={[a.centroid_lat as number, a.centroid_lng as number]}
          radius={8}
          pathOptions={{ color: SEVERITY_COLOR[a.severity] ?? "#c0392b", weight: 2, fillColor: SEVERITY_COLOR[a.severity] ?? "#c0392b", fillOpacity: 0.55 }}
          eventHandlers={{ click: () => onFieldClick(a.field_id!) }}
        >
          <Tooltip sticky>{a.field_id} — {a.type.replace(/_/g, " ")} ({a.severity})</Tooltip>
        </CircleMarker>
      ))}
      {kebeleHulls.map(({ alert, hull }) => (
        <Polygon
          key={alert.id}
          positions={hull.map((p) => [p.lat, p.lng])}
          pathOptions={{ color: SEVERITY_COLOR[alert.severity] ?? "#c0392b", weight: 2, fillColor: SEVERITY_COLOR[alert.severity] ?? "#c0392b", fillOpacity: 0.15, dashArray: "6 4" }}
        >
          <Tooltip sticky>
            <strong>{alert.kebele}</strong> — kebele drought watch ({alert.severity})<br />
            {alert.explanation}
          </Tooltip>
        </Polygon>
      ))}
    </>
  );
}
