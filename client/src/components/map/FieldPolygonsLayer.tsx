import { useMemo } from "react";
import { GeoJSON } from "react-leaflet";
import type { Layer, LeafletMouseEvent } from "leaflet";
import { escapeHtml } from "../../lib/escapeHtml";
import { titleCase } from "../../lib/format";
import { conditionColor } from "./mapColors";

interface FieldMapItem {
  id: string; kebele: string; boundary_geojson: any; condition: string;
  current_crop?: string; irrigation: string; status: string;
}

export function FieldPolygonsLayer({ fields, onFieldClick }: { fields: FieldMapItem[]; onFieldClick: (id: string) => void }) {
  const featureCollection = useMemo(() => ({
    type: "FeatureCollection" as const,
    features: fields.map((f) => ({
      type: "Feature" as const,
      geometry: f.boundary_geojson,
      properties: { id: f.id, kebele: f.kebele, condition: f.condition, crop: f.current_crop, irrigation: f.irrigation, status: f.status },
    })),
  }), [fields]);

  return (
    <GeoJSON
      key={fields.length}
      data={featureCollection as any}
      style={(feature: any) => {
        const isAbandonedOrConverted = feature.properties.status === "abandoned" || feature.properties.status === "converted";
        return {
          color: isAbandonedOrConverted ? "#7a7a72" : conditionColor(feature.properties.condition),
          weight: 1.4,
          fillOpacity: 0.45,
          fillColor: isAbandonedOrConverted ? "#7a7a72" : conditionColor(feature.properties.condition),
        };
      }}
      onEachFeature={(feature: any, layer: Layer) => {
        const p = feature.properties;
        const safeId = escapeHtml(String(p.id));
        const safeKebele = escapeHtml(String(p.kebele ?? ""));
        const safeCrop = escapeHtml(titleCase(p.crop ?? "fallow"));
        const safeCondition = escapeHtml(titleCase(p.condition));
        layer.bindTooltip(
          `<strong>${safeId}</strong><br/>${safeKebele} · ${safeCrop}<br/>Condition: ${safeCondition}`,
          { sticky: true }
        );
        layer.on("click", (_e: LeafletMouseEvent) => onFieldClick(p.id));
      }}
    />
  );
}
