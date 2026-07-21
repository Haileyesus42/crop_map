import { CircleMarker, Tooltip } from "react-leaflet";

// Renders whatever /api/map/alerts returns. It's an empty placeholder until the
// Prompt-2 anomaly engine populates the `alerts` table — this component doesn't
// need to change when that lands, it just starts rendering real markers.
interface AlertItem {
  id: string; field_id: string; severity: string; centroid_lat: number; centroid_lng: number; type: string;
}

const SEVERITY_COLOR: Record<string, string> = { watch: "#b8860b", alert: "#d95926", critical: "#c0392b" };

export function AlertsLayer({ items, onFieldClick }: { items: AlertItem[]; onFieldClick: (id: string) => void }) {
  return (
    <>
      {items.map((a) => (
        <CircleMarker
          key={a.id}
          center={[a.centroid_lat, a.centroid_lng]}
          radius={8}
          pathOptions={{ color: SEVERITY_COLOR[a.severity] ?? "#c0392b", weight: 2, fillColor: SEVERITY_COLOR[a.severity] ?? "#c0392b", fillOpacity: 0.55 }}
          eventHandlers={{ click: () => onFieldClick(a.field_id) }}
        >
          <Tooltip sticky>{a.field_id} — {a.type} ({a.severity})</Tooltip>
        </CircleMarker>
      ))}
    </>
  );
}
