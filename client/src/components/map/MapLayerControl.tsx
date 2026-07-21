import "./MapLayerControl.css";

export interface MapLayerToggles {
  fields: boolean; alerts: boolean; flood: boolean; kebeleBoundaries: boolean;
}

export function MapLayerControl({ value, onChange }: { value: MapLayerToggles; onChange: (v: MapLayerToggles) => void }) {
  const toggle = (key: keyof MapLayerToggles) => onChange({ ...value, [key]: !value[key] });
  return (
    <div className="map-layer-control">
      <div className="map-layer-control-title">Layers</div>
      <label><input type="checkbox" checked={value.fields} onChange={() => toggle("fields")} /> Field boundaries</label>
      <label><input type="checkbox" checked={value.alerts} onChange={() => toggle("alerts")} /> Alerts</label>
      <label><input type="checkbox" checked={value.flood} onChange={() => toggle("flood")} /> Flood-affected</label>
      <label><input type="checkbox" checked={value.kebeleBoundaries} onChange={() => toggle("kebeleBoundaries")} /> Kebele boundaries</label>
    </div>
  );
}

export function MapLegend() {
  return (
    <div className="map-legend">
      <div className="map-layer-control-title">Condition (field fill)</div>
      <div className="map-legend-row"><span className="map-legend-swatch" style={{ background: "#2f7d42" }} /> Good</div>
      <div className="map-legend-row"><span className="map-legend-swatch" style={{ background: "#b8860b" }} /> Watch</div>
      <div className="map-legend-row"><span className="map-legend-swatch" style={{ background: "#c0392b" }} /> Stress</div>
      <div className="map-legend-row"><span className="map-legend-swatch" style={{ background: "#9aa196" }} /> No data (cloud)</div>
      <div className="map-legend-row"><span className="map-legend-swatch" style={{ background: "#7a7a72" }} /> Abandoned / converted</div>
      <div className="map-layer-control-title" style={{ marginTop: 8 }}>Alerts (marker outline)</div>
      <div className="map-legend-row"><span className="map-legend-swatch" style={{ background: "#b8860b", borderRadius: "50%" }} /> Watch</div>
      <div className="map-legend-row"><span className="map-legend-swatch" style={{ background: "#d95926", borderRadius: "50%" }} /> Alert</div>
      <div className="map-legend-row"><span className="map-legend-swatch" style={{ background: "#c0392b", borderRadius: "50%" }} /> Critical / kebele watch</div>
    </div>
  );
}
