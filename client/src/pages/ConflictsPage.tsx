import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { PageHeader } from "../components/common/PageHeader";
import { Badge } from "../components/common/Badge";
import { Drawer } from "../components/common/Drawer";
import { Pagination } from "../components/common/Pagination";
import { LoadingState, ErrorState, EmptyState, TableSkeleton } from "../components/common/States";
import { ConflictsApi } from "../api/resources";
import { formatDate, titleCase, PRIORITY_COLOR, STATUS_COLOR } from "../lib/format";
import { useAuth } from "../context/AuthContext";
import type { Conflict } from "../types";

export function ConflictsPage() {
  const { currentUser } = useAuth();
  const [status, setStatus] = useState("open");
  const [type, setType] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Conflict | null>(null);
  const [notes, setNotes] = useState("");
  const queryClient = useQueryClient();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["conflicts", status, type, page],
    queryFn: () => ConflictsApi.list({ status: status || undefined, type: type || undefined, page, limit: 20 }),
  });

  const resolveMutation = useMutation({
    mutationFn: ({ id, newStatus }: { id: string; newStatus: string }) =>
      ConflictsApi.resolve(id, { status: newStatus, resolution_notes: notes, resolved_by: currentUser?.id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["conflicts"] });
      setSelected(null);
      setNotes("");
    },
  });

  return (
    <div>
      <PageHeader title="Conflicts" subtitle="Discrepancies between recorded and detected field state" />

      <div className="card card-pad" style={{ marginBottom: "var(--space-4)", display: "flex", gap: 12 }}>
        <div className="field-group" style={{ minWidth: 160 }}>
          <label className="field-label">Status</label>
          <select className="input" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            <option value="">All</option>
            <option value="open">Open</option>
            <option value="investigating">Investigating</option>
            <option value="resolved">Resolved</option>
            <option value="dismissed">Dismissed</option>
          </select>
        </div>
        <div className="field-group" style={{ minWidth: 190 }}>
          <label className="field-label">Type</label>
          <select className="input" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }}>
            <option value="">All types</option>
            <option value="crop_mismatch">Crop mismatch</option>
            <option value="boundary_mismatch">Boundary mismatch</option>
            <option value="duplicate_field">Duplicate field</option>
            <option value="season_inconsistency">Season inconsistency</option>
          </select>
        </div>
      </div>

      {isLoading && <TableSkeleton cols={6} />}
      {error && <ErrorState message={(error as Error).message} onRetry={() => refetch()} />}
      {data && data.items.length === 0 && <EmptyState title="No conflicts for these filters" />}
      {data && data.items.length > 0 && (
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Field</th><th>Kebele</th><th>Type</th><th>Priority</th><th>Status</th><th>Detected</th></tr></thead>
            <tbody>
              {data.items.map((c) => (
                <tr key={c.id} className="clickable" onClick={() => setSelected(c)}>
                  <td className="mono">{c.field_id}</td>
                  <td>{c.kebele}</td>
                  <td>{titleCase(c.conflict_type)}</td>
                  <td><Badge tone={PRIORITY_COLOR[c.priority]}>{titleCase(c.priority)}</Badge></td>
                  <td><Badge tone={STATUS_COLOR[c.status]}>{titleCase(c.status)}</Badge></td>
                  <td>{formatDate(c.detected_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && <Pagination page={page} limit={20} total={data.total} onPageChange={setPage} />}

      <Drawer
        open={!!selected}
        onClose={() => setSelected(null)}
        title={selected?.id ?? ""}
        subtitle={selected ? titleCase(selected.conflict_type) : undefined}
        footer={selected && (selected.status === "open" || selected.status === "investigating") && (
          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn btn-success" style={{ flex: 1 }} onClick={() => resolveMutation.mutate({ id: selected.id, newStatus: "resolved" })}>Resolve</button>
            <button className="btn btn-secondary" style={{ flex: 1 }} onClick={() => resolveMutation.mutate({ id: selected.id, newStatus: "investigating" })}>Investigate</button>
            <button className="btn btn-ghost" style={{ flex: 1 }} onClick={() => resolveMutation.mutate({ id: selected.id, newStatus: "dismissed" })}>Dismiss</button>
          </div>
        )}
      >
        {selected && (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <p style={{ fontSize: 13.5 }}>{selected.description}</p>
            <div className="kv-grid">
              <dt>Field</dt><dd><Link to={`/fields/${selected.field_id}`} style={{ color: "var(--brand-600)" }}>{selected.field_id}</Link></dd>
              <dt>Kebele</dt><dd>{selected.kebele}</dd>
              <dt>Farmer</dt><dd>{selected.farmer_name}</dd>
              <dt>Detected</dt><dd>{formatDate(selected.detected_at)}</dd>
              {selected.resolved_by_name && (<><dt>Resolved by</dt><dd>{selected.resolved_by_name}</dd></>)}
            </div>
            {(selected.status === "open" || selected.status === "investigating") && (
              <div className="field-group">
                <label className="field-label">Resolution notes</label>
                <textarea className="input" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Describe how this was reconciled…" />
              </div>
            )}
            {selected.resolution_notes && (
              <div>
                <div className="eyebrow" style={{ marginBottom: 6 }}>Resolution notes</div>
                <p className="text-secondary" style={{ fontSize: 13 }}>{selected.resolution_notes}</p>
              </div>
            )}
          </div>
        )}
      </Drawer>
    </div>
  );
}
