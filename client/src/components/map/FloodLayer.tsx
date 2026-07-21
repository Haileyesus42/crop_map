import { CircleMarker, Tooltip } from "react-leaflet";

interface FloodItem {
  event_id: string; field_id: string; event_date: string; kebele: string;
  centroid_lat: number; centroid_lng: number; area_ha: number;
}

export function FloodLayer({ items, onFieldClick }: { items: FloodItem[]; onFieldClick: (id: string) => void }) {
  return (
    <>
      {items.map((f) => (
        <CircleMarker
          key={f.event_id}
          center={[f.centroid_lat, f.centroid_lng]}
          radius={9}
          pathOptions={{ color: "#1d4ed8", weight: 2, fillColor: "#3b82f6", fillOpacity: 0.55 }}
          eventHandlers={{ click: () => onFieldClick(f.field_id) }}
        >
          <Tooltip sticky>
            <strong>{f.field_id}</strong> — {f.kebele}<br />
            Flood affected on {f.event_date} ({f.area_ha} ha)
          </Tooltip>
        </CircleMarker>
      ))}
    </>
  );
}
