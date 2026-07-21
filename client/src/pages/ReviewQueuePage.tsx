import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { PageHeader } from "../components/common/PageHeader";
import { Badge } from "../components/common/Badge";
import { Drawer } from "../components/common/Drawer";
import { Pagination } from "../components/common/Pagination";
import { LoadingState, ErrorState, EmptyState, TableSkeleton } from "../components/common/States";
import { ReviewQueueApi } from "../api/resources";
import { formatDateTime, titleCase, PRIORITY_COLOR } from "../lib/format";
import { useAuth } from "../context/AuthContext";
import type { ReviewQueueItem } from "../types";

export function ReviewQueuePage() {
  const { currentUser } = useAuth();
  const [status, setStatus] = useState("pending");
  const [priority, setPriority] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<ReviewQueueItem | null>(null);
  const [notes, setNotes] = useState("");
  const queryClient = useQueryClient();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["review-queue", status, priority, page],
    queryFn: () => ReviewQueueApi.list({ status: status || undefined, priority: priority || undefined, page, limit: 20 }),
  });

  const resolveMutation = useMutation({
    mutationFn: ({ id, action }: { id: string; action: string }) => ReviewQueueApi.resolve(id, { action, notes, userId: currentUser?.id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["review-queue"] });
      setSelected(null);
      setNotes("");
    },
  });

  return (
    <div>
      <PageHeader title="Review Queue" subtitle="Farmer self-reports and cooperative records awaiting DA confirmation" />

      <div className="card card-pad" style={{ marginBottom: "var(--space-4)", display: "flex", gap: 12 }}>
        <div className="field-group" style={{ minWidth: 160 }}>
          <label className="field-label">Status</label>
          <select className="input" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            <option value="">All</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
            <option value="escalated">Escalated</option>
          </select>
        </div>
        <div className="field-group" style={{ minWidth: 140 }}>
          <label className="field-label">Priority</label>
          <select className="input" value={priority} onChange={(e) => { setPriority(e.target.value); setPage(1); }}>
            <option value="">All</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </div>
      </div>

      {isLoading && <TableSkeleton cols={6} />}
      {error && <ErrorState message={(error as Error).message} onRetry={() => refetch()} />}
      {data && data.items.length === 0 && <EmptyState title="Nothing in the queue for these filters" />}
      {data && data.items.length > 0 && (
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Source</th><th>Candidate field</th><th>Match score</th><th>Priority</th><th>Status</th><th>Submitted</th></tr></thead>
            <tbody>
              {data.items.map((r) => (
                <tr key={r.id} className="clickable" onClick={() => setSelected(r)}>
                  <td>{titleCase(r.source_type)}</td>
                  <td className="mono">{r.candidate_field_id ?? <span className="text-tertiary">No match</span>}</td>
                  <td>{Math.round(r.match_score * 100)}%</td>
                  <td><Badge tone={PRIORITY_COLOR[r.priority]}>{titleCase(r.priority)}</Badge></td>
                  <td><Badge tone={r.status === "pending" ? "amber" : r.status === "approved" ? "green" : "red"}>{titleCase(r.status)}</Badge></td>
                  <td>{formatDateTime(r.created_at)}</td>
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
        subtitle={selected ? titleCase(selected.source_type) : undefined}
        footer={selected?.status === "pending" && (
          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn btn-success" style={{ flex: 1 }} disabled={resolveMutation.isPending} onClick={() => resolveMutation.mutate({ id: selected.id, action: "approve" })}>Approve</button>
            <button className="btn btn-danger" style={{ flex: 1 }} disabled={resolveMutation.isPending} onClick={() => resolveMutation.mutate({ id: selected.id, action: "reject" })}>Reject</button>
            <button className="btn btn-secondary" style={{ flex: 1 }} disabled={resolveMutation.isPending} onClick={() => resolveMutation.mutate({ id: selected.id, action: "escalate" })}>Escalate</button>
          </div>
        )}
      >
        {selected && (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div className="kv-grid">
              <dt>Match score</dt><dd>{Math.round(selected.match_score * 100)}%</dd>
              <dt>Kebele match</dt><dd>{selected.score_breakdown_json.kebele_match ? "Yes" : "No"}</dd>
              <dt>Name similarity</dt><dd>{Math.round(selected.score_breakdown_json.name_similarity * 100)}%</dd>
              <dt>Area similarity</dt><dd>{Math.round(selected.score_breakdown_json.area_similarity * 100)}%</dd>
              <dt>Distance</dt><dd>{Math.round(selected.score_breakdown_json.distance_m)} m</dd>
            </div>
            <div>
              <div className="eyebrow" style={{ marginBottom: 6 }}>Submitted record</div>
              <div className="card card-pad" style={{ background: "var(--bg-subtle)" }}>
                {Object.entries(selected.source_record_json).map(([k, v]) => (
                  <div key={k} style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, padding: "3px 0" }}>
                    <span className="text-secondary">{titleCase(k)}</span><span>{String(v)}</span>
                  </div>
                ))}
              </div>
            </div>
            {selected.status === "pending" && (
              <div className="field-group">
                <label className="field-label">Notes (optional)</label>
                <textarea className="input" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Add resolution notes…" />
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
