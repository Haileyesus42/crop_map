import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { PageHeader } from "../components/common/PageHeader";
import { Badge } from "../components/common/Badge";
import { Pagination } from "../components/common/Pagination";
import { LoadingState, ErrorState, EmptyState, TableSkeleton } from "../components/common/States";
import { AlertsApi } from "../api/resources";
import { formatDate, titleCase, ALERT_SEVERITY_COLOR, ALERT_TYPE_LABEL, STATUS_COLOR } from "../lib/format";
import { useAuth } from "../context/AuthContext";

const KEBELES = ["Sebatamit", "Wondata", "Zenzelma", "Tis Abay", "Meshenti", "Yiganda", "Sekelet", "Debranta", "Wogelsa", "Andasa"];

export function AlertsPage() {
  const { currentUser } = useAuth();
  const navigate = useNavigate();
  const [status, setStatus] = useState("");
  const [severity, setSeverity] = useState("");
  const [type, setType] = useState("");
  const [kebele, setKebele] = useState("");
  const [assignedToMe, setAssignedToMe] = useState(false);
  const [page, setPage] = useState(1);

  const isDa = currentUser?.role_id === "role-extension-agent";

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["alerts", status, severity, type, kebele, assignedToMe, currentUser?.id, page],
    queryFn: () => AlertsApi.list({
      status: status || undefined, severity: severity || undefined, type: type || undefined, kebele: kebele || undefined,
      assigned_to: assignedToMe ? currentUser?.id : undefined, page, limit: 25,
    }),
  });

  return (
    <div>
      <PageHeader
        title="Alerts"
        subtitle="Field-specific, calendar-aware anomaly detection — self-baseline, cohort comparison, and calendar checks"
      />

      <div className="card card-pad" style={{ marginBottom: "var(--space-4)", display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
        <div className="field-group" style={{ minWidth: 150 }}>
          <label className="field-label">Status</label>
          <select className="input" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            <option value="">Active (open, assigned, visited)</option>
            <option value="open">Open</option>
            <option value="assigned">Assigned</option>
            <option value="visited">Visited</option>
            <option value="resolved">Resolved</option>
            <option value="false_positive">False positive</option>
          </select>
        </div>
        <div className="field-group" style={{ minWidth: 130 }}>
          <label className="field-label">Severity</label>
          <select className="input" value={severity} onChange={(e) => { setSeverity(e.target.value); setPage(1); }}>
            <option value="">All</option>
            <option value="critical">Critical</option>
            <option value="alert">Alert</option>
            <option value="watch">Watch</option>
          </select>
        </div>
        <div className="field-group" style={{ minWidth: 190 }}>
          <label className="field-label">Type</label>
          <select className="input" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }}>
            <option value="">All types</option>
            {Object.entries(ALERT_TYPE_LABEL).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </div>
        <div className="field-group" style={{ minWidth: 150 }}>
          <label className="field-label">Kebele</label>
          <select className="input" value={kebele} onChange={(e) => { setKebele(e.target.value); setPage(1); }}>
            <option value="">All kebeles</option>
            {KEBELES.map((k) => <option key={k} value={k}>{k}</option>)}
          </select>
        </div>
        {isDa && (
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 600, paddingBottom: 8 }}>
            <input type="checkbox" checked={assignedToMe} onChange={(e) => { setAssignedToMe(e.target.checked); setPage(1); }} />
            Assigned to me
          </label>
        )}
      </div>

      {isLoading && <TableSkeleton cols={7} />}
      {error && <ErrorState message={(error as Error).message} onRetry={() => refetch()} />}
      {data && data.items.length === 0 && <EmptyState title="No alerts match these filters" />}
      {data && data.items.length > 0 && (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr><th>Severity</th><th>Type</th><th>Field</th><th>Kebele</th><th>Crop</th><th>Status</th><th>Last seen</th></tr>
            </thead>
            <tbody>
              {data.items.map((a) => (
                <tr key={a.id} className="clickable" onClick={() => navigate(`/alerts/${a.id}`)}>
                  <td><Badge tone={ALERT_SEVERITY_COLOR[a.severity]}>{titleCase(a.severity)}</Badge></td>
                  <td>{ALERT_TYPE_LABEL[a.type] ?? titleCase(a.type)}</td>
                  <td className="mono">{a.field_id ?? <span className="text-tertiary">— (kebele-wide)</span>}</td>
                  <td>{a.kebele}</td>
                  <td>{a.crop ? titleCase(a.crop) : <span className="text-tertiary">—</span>}</td>
                  <td><Badge tone={STATUS_COLOR[a.status] ?? "gray"}>{titleCase(a.status)}</Badge></td>
                  <td>{formatDate(a.last_seen_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && <Pagination page={page} limit={25} total={data.total} onPageChange={setPage} />}
    </div>
  );
}
