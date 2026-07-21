import type { ReactNode } from "react";
import { Inbox, AlertCircle, RefreshCw } from "lucide-react";

export function LoadingState({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="state-block">
      <div className="spinner" />
      <span className="state-title">{label}</span>
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  return (
    <div className="state-block">
      <AlertCircle size={30} className="state-icon" />
      <span className="state-title">Something went wrong</span>
      <span>{message ?? "Failed to load data from the API."}</span>
      {onRetry && (
        <button className="btn btn-secondary btn-sm" onClick={onRetry}>
          <RefreshCw size={13} /> Retry
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  icon, title, message, action,
}: { icon?: ReactNode; title: string; message?: string; action?: ReactNode }) {
  return (
    <div className="state-block">
      {icon ?? <Inbox size={30} className="state-icon" />}
      <span className="state-title">{title}</span>
      {message && <span>{message}</span>}
      {action}
    </div>
  );
}

export function TableSkeleton({ rows = 6, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div className="table-wrap">
      <table className="data-table">
        <tbody>
          {Array.from({ length: rows }).map((_, r) => (
            <tr key={r}>
              {Array.from({ length: cols }).map((__, c) => (
                <td key={c}><div className="skeleton" style={{ height: 14, width: c === 0 ? "70%" : "90%" }} /></td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
