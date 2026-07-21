import { Link } from "react-router-dom";
import { Drawer } from "../common/Drawer";
import { Badge } from "../common/Badge";
import { LoadingState, ErrorState } from "../common/States";
import { formatDate, formatHa, titleCase, CONDITION_COLOR, STATUS_COLOR } from "../../lib/format";
import { useQuery } from "@tanstack/react-query";
import { FieldsApi } from "../../api/resources";

export function FieldQuickPanel({ fieldId, onClose }: { fieldId: string | null; onClose: () => void }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ["field", fieldId],
    queryFn: () => FieldsApi.get(fieldId!),
    enabled: !!fieldId,
  });

  return (
    <Drawer open={!!fieldId} onClose={onClose} title={fieldId ?? ""} subtitle={data?.kebele} width={380}
      footer={fieldId && <Link to={`/fields/${fieldId}`} className="btn btn-primary" style={{ width: "100%" }}>Open full field detail</Link>}>
      {isLoading && <LoadingState />}
      {error && <ErrorState message={(error as Error).message} />}
      {data && (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div className="pill-row">
            <Badge tone={STATUS_COLOR[data.status]}>{titleCase(data.status)}</Badge>
            {data.condition && <Badge tone={data.condition === "good" ? "green" : data.condition === "watch" ? "amber" : data.condition === "stress" ? "red" : "gray"}>{titleCase(data.condition)}</Badge>}
            <Badge tone="gray">{titleCase(data.irrigation)}</Badge>
          </div>
          <div className="kv-grid">
            <dt>Farmer</dt><dd>{data.farmer_name}</dd>
            <dt>Area</dt><dd>{formatHa(data.area_ha)}</dd>
            <dt>Soil class</dt><dd>{titleCase(data.soil_class)}</dd>
            <dt>Current crop</dt><dd>{data.current_crop ? titleCase(data.current_crop) : "—"}</dd>
            <dt>Planted</dt><dd>{formatDate(data.current_planting_date)}</dd>
            <dt>Latest NDVI</dt><dd>{data.latest_ndvi ? `${data.latest_ndvi.ndvi.toFixed(2)} (${formatDate(data.latest_ndvi.obs_date)})` : "—"}</dd>
          </div>
          {data.condition && (
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5 }}>
              <span style={{ width: 10, height: 10, borderRadius: 3, background: CONDITION_COLOR[data.condition] }} />
              <span className="text-secondary">Condition derived from the last 30 days of Sentinel-2 passes</span>
            </div>
          )}
        </div>
      )}
    </Drawer>
  );
}
