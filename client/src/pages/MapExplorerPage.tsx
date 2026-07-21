import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { MapContainer, TileLayer } from "react-leaflet";
import { MapApi } from "../api/resources";
import { FieldPolygonsLayer } from "../components/map/FieldPolygonsLayer";
import { KebeleBoundariesLayer } from "../components/map/KebeleBoundariesLayer";
import { FloodLayer } from "../components/map/FloodLayer";
import { AlertsLayer } from "../components/map/AlertsLayer";
import { MapLayerControl, MapLegend, type MapLayerToggles } from "../components/map/MapLayerControl";
import { FieldQuickPanel } from "../components/map/FieldQuickPanel";
import { LoadingState, ErrorState } from "../components/common/States";

const BAHIR_DAR_ZURIA_CENTER: [number, number] = [11.55, 37.4];

export function MapExplorerPage() {
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(null);
  const [layers, setLayers] = useState<MapLayerToggles>({ fields: true, alerts: true, flood: true, kebeleBoundaries: false });

  const fieldsQuery = useQuery({ queryKey: ["map-fields"], queryFn: () => MapApi.fields() });
  const alertsQuery = useQuery({ queryKey: ["map-alerts"], queryFn: MapApi.alerts, enabled: layers.alerts });
  const floodQuery = useQuery({ queryKey: ["map-flood"], queryFn: MapApi.flood, enabled: layers.flood });

  const fields = fieldsQuery.data?.items ?? [];
  const kebelePoints = useMemo(() => fields.map((f) => ({ kebele: f.kebele, centroid_lat: f.centroid_lat, centroid_lng: f.centroid_lng })), [fields]);

  if (fieldsQuery.isLoading) return <div style={{ padding: "var(--space-6)" }}><LoadingState label="Loading map…" /></div>;
  if (fieldsQuery.error) return <div style={{ padding: "var(--space-6)" }}><ErrorState message={(fieldsQuery.error as Error).message} onRetry={() => fieldsQuery.refetch()} /></div>;

  return (
    <div style={{ position: "relative", height: "calc(100vh - var(--topbar-height))", width: "100%" }}>
      <MapContainer center={BAHIR_DAR_ZURIA_CENTER} zoom={12} style={{ height: "100%", width: "100%" }} preferCanvas>
        <TileLayer
          attribution="Tiles &copy; Esri — Source: Esri, Maxar, Earthstar Geographics"
          url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
        />
        {layers.fields && <FieldPolygonsLayer fields={fields as any} onFieldClick={setSelectedFieldId} />}
        {layers.kebeleBoundaries && <KebeleBoundariesLayer fields={kebelePoints} />}
        {layers.flood && floodQuery.data && <FloodLayer items={floodQuery.data.items} onFieldClick={setSelectedFieldId} />}
        {layers.alerts && alertsQuery.data && <AlertsLayer items={alertsQuery.data.items} fields={kebelePoints} onFieldClick={setSelectedFieldId} />}
      </MapContainer>

      <MapLayerControl value={layers} onChange={setLayers} />
      <MapLegend />
      <FieldQuickPanel fieldId={selectedFieldId} onClose={() => setSelectedFieldId(null)} />
    </div>
  );
}
