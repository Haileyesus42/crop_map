import { ChevronLeft, ChevronRight } from "lucide-react";

export function Pagination({
  page, limit, total, onPageChange,
}: { page: number; limit: number; total: number; onPageChange: (p: number) => void }) {
  const pageCount = Math.max(1, Math.ceil(total / limit));
  if (pageCount <= 1) return null;
  const start = (page - 1) * limit + 1;
  const end = Math.min(total, page * limit);

  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 4px" }}>
      <span className="text-secondary" style={{ fontSize: 12.5 }}>
        Showing <strong>{start.toLocaleString()}</strong>–<strong>{end.toLocaleString()}</strong> of <strong>{total.toLocaleString()}</strong>
      </span>
      <div style={{ display: "flex", gap: 6 }}>
        <button className="btn btn-secondary btn-sm" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
          <ChevronLeft size={14} /> Prev
        </button>
        <span className="btn btn-sm" style={{ pointerEvents: "none", background: "var(--bg-subtle)" }}>
          Page {page} / {pageCount}
        </span>
        <button className="btn btn-secondary btn-sm" disabled={page >= pageCount} onClick={() => onPageChange(page + 1)}>
          Next <ChevronRight size={14} />
        </button>
      </div>
    </div>
  );
}
