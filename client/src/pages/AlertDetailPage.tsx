import { useState } from "react";
import { useParams, Link } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Sparkles } from "lucide-react";
import { PageHeader } from "../components/common/PageHeader";
import { SectionCard } from "../components/common/SectionCard";
import { Badge } from "../components/common/Badge";
import { LoadingState, ErrorState, EmptyState } from "../components/common/States";
import { FieldIndexChart } from "../components/charts/FieldIndexChart";
import { AlertsApi } from "../api/resources";
import { useAuth } from "../context/AuthContext";
import {
  formatDate, formatDateTime, titleCase, ALERT_SEVERITY_COLOR, ALERT_TYPE_LABEL, STATUS_COLOR, RESOLUTION_CODES,
} from "../lib/format";

export function AlertDetailPage() {
  const { id = "" } = useParams();
  const { currentUser } = useAuth();
  const queryClient = useQueryClient();
  const [resolutionCode, setResolutionCode] = useState<string>("");
  const [notes, setNotes] = useState("");

  const { data: alert, isLoading, error, refetch } = useQuery({ queryKey: ["alert", id], queryFn: () => AlertsApi.get(id) });

  const assignMutation = useMutation({
    mutationFn: () => AlertsApi.assign(id, currentUser!.id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["alert", id] }),
  });
  const resolveMutation = useMutation({
    mutationFn: (status: string) => AlertsApi.resolve(id, { status, resolution_code: resolutionCode, notes, userId: currentUser?.id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["alert", id] });
      queryClient.invalidateQueries({ queryKey: ["alerts"] });
    },
  });

  if (isLoading) return <LoadingState label="Loading alert…" />;
  if (error || !alert) return <ErrorState message={(error as Error)?.message ?? "Alert not found"} onRetry={() => refetch()} />;

  const explanation = alert.context_json?.explanation as string | undefined;
  const contextEntries = Object.entries(alert.context_json ?? {}).filter(([k]) => k !== "explanation");
  const isActive = alert.status === "open" || alert.status === "assigned" || alert.status === "visited";
  const canResolve = isActive && resolutionCode;

  return (
    <div>
      <PageHeader
        title={alert.field_id ? `${ALERT_TYPE_LABEL[alert.type]} — ${alert.field_id}` : `${ALERT_TYPE_LABEL[alert.type]} — ${alert.kebele}`}
        subtitle={`Detected ${formatDate(alert.detected_at)} · last seen ${formatDate(alert.last_seen_at)}`}
        actions={<Link to="/alerts" className="btn btn-secondary btn-sm"><ArrowLeft size={14} /> Back to alerts</Link>}
      />

      <div className="pill-row" style={{ marginBottom: "var(--space-4)" }}>
        <Badge tone={ALERT_SEVERITY_COLOR[alert.severity]}>{titleCase(alert.severity)}</Badge>
        <Badge tone={STATUS_COLOR[alert.status] ?? "gray"}>{titleCase(alert.status)}</Badge>
        {alert.crop && <Badge tone="gray">{titleCase(alert.crop)}</Badge>}
        <Badge tone="gray">{alert.kebele}</Badge>
        {alert.assigned_to_name && <Badge tone="blue">Assigned: {alert.assigned_to_name}</Badge>}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: alert.field_id ? "1.4fr 1fr" : "1fr", gap: "var(--space-4)" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
          {alert.field_id && alert.field ? (
            <>
              <SectionCard title="Field" subtitle={`${alert.field.farmer_name} · ${alert.field.parcel_number ?? "no parcel number"}`}>
                <div className="kv-grid">
                  <dt>Area</dt><dd>{alert.field.area_ha} ha</dd>
                  <dt>Irrigation</dt><dd>{titleCase(alert.field.irrigation)}</dd>
                  <dt>Current crop</dt><dd>{alert.current_season ? titleCase(alert.current_season.crop) : "—"}</dd>
                  <dt>Planted</dt><dd>{alert.current_season ? formatDate(alert.current_season.planting_date) : "—"}</dd>
                </div>
                <div style={{ marginTop: 12 }}>
                  <Link to={`/fields/${alert.field_id}`} className="btn btn-secondary btn-sm">Open full field detail</Link>
                </div>
              </SectionCard>

              <SectionCard title="NDVI / NDMI time series" subtitle="Anomaly window highlighted; dashed line is this field's 3-year self-baseline">
                {alert.series.length > 0 ? (
                  <FieldIndexChart
                    points={alert.series}
                    seasons={alert.current_season ? [alert.current_season] : []}
                    calendar={alert.calendar}
                    anomalyWindow={{ start: alert.detected_at, end: alert.last_seen_at, label: ALERT_TYPE_LABEL[alert.type] }}
                    baselineMedian={typeof alert.context_json?.baseline_median === "number" ? alert.context_json.baseline_median : null}
                  />
                ) : (
                  <EmptyState title="No index data in this window" />
                )}
              </SectionCard>
            </>
          ) : (
            <SectionCard title="Affected fields" subtitle="This is a kebele/crop-cohort-level watch, not a single field">
              {Array.isArray(alert.context_json?.flagged_field_ids) && alert.context_json.flagged_field_ids.length > 0 ? (
                <div className="pill-row">
                  {alert.context_json.flagged_field_ids.map((fid: string) => (
                    <Link key={fid} to={`/fields/${fid}`} className="badge badge-gray mono">{fid}</Link>
                  ))}
                </div>
              ) : (
                <EmptyState title="No affected fields listed" />
              )}
            </SectionCard>
          )}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
          <SectionCard title="Why this fired">
            <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
              <Sparkles size={16} style={{ flexShrink: 0, marginTop: 2, color: "var(--brand-600)" }} />
              <p style={{ fontSize: 13.5, lineHeight: 1.55 }}>{explanation ?? "No explanation available."}</p>
            </div>
            {contextEntries.length > 0 && (
              <div className="kv-grid" style={{ marginTop: 14 }}>
                {contextEntries.map(([k, v]) => (
                  <>
                    <dt key={`${k}-k`}>{titleCase(k)}</dt>
                    <dd key={`${k}-v`}>{Array.isArray(v) ? v.join(", ") : typeof v === "number" ? v.toFixed(3) : String(v)}</dd>
                  </>
                ))}
              </div>
            )}
          </SectionCard>

          <SectionCard title="Assign">
            {alert.assigned_to_name ? (
              <p className="text-secondary" style={{ fontSize: 13 }}>Assigned to <strong>{alert.assigned_to_name}</strong>.</p>
            ) : (
              <p className="text-secondary" style={{ fontSize: 13, marginBottom: 10 }}>Not yet assigned.</p>
            )}
            {isActive && (
              <button className="btn btn-secondary btn-sm" disabled={assignMutation.isPending} onClick={() => assignMutation.mutate()}>
                Assign to me{currentUser ? ` (${currentUser.name})` : ""}
              </button>
            )}
          </SectionCard>

          {isActive ? (
            <SectionCard title="Resolve">
              <div className="field-group" style={{ marginBottom: 12 }}>
                <label className="field-label">Resolution code</label>
                <select className="input" value={resolutionCode} onChange={(e) => setResolutionCode(e.target.value)}>
                  <option value="">Select a reason…</option>
                  {RESOLUTION_CODES.map((c) => <option key={c} value={c}>{titleCase(c)}</option>)}
                </select>
              </div>
              <div className="field-group" style={{ marginBottom: 14 }}>
                <label className="field-label">Notes</label>
                <textarea className="input" rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="What did you find on the field visit?" />
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button className="btn btn-success" style={{ flex: 1 }} disabled={!canResolve || resolveMutation.isPending} onClick={() => resolveMutation.mutate("resolved")}>Resolve</button>
                <button className="btn btn-secondary" style={{ flex: 1 }} disabled={!canResolve || resolveMutation.isPending} onClick={() => resolveMutation.mutate("visited")}>Mark Visited</button>
                <button className="btn btn-ghost" style={{ flex: 1 }} disabled={!canResolve || resolveMutation.isPending} onClick={() => resolveMutation.mutate("false_positive")}>False Positive</button>
              </div>
              {!resolutionCode && <p className="text-tertiary" style={{ fontSize: 12, marginTop: 8 }}>Select a resolution code to enable these actions.</p>}
            </SectionCard>
          ) : (
            <SectionCard title="Resolution">
              <div className="kv-grid">
                <dt>Status</dt><dd>{titleCase(alert.status)}</dd>
                <dt>Resolution code</dt><dd>{alert.resolution_code ? titleCase(alert.resolution_code) : "—"}</dd>
                <dt>Resolved</dt><dd>{formatDateTime(alert.updated_at)}</dd>
              </div>
              {alert.resolution_notes && <p className="text-secondary" style={{ fontSize: 13, marginTop: 10 }}>{alert.resolution_notes}</p>}
            </SectionCard>
          )}
        </div>
      </div>
    </div>
  );
}
