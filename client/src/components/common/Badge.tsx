export function Badge({ tone = "gray", children, dot = false }: { tone?: string; children?: React.ReactNode; dot?: boolean }) {
  return (
    <span className={`badge badge-${tone}`}>
      {dot && <span className="badge-dot" />}
      {children}
    </span>
  );
}

export function ConfidenceBar({ value, width = 64 }: { value: number; width?: number }) {
  const pct = Math.round(value * 100);
  const color = value >= 0.85 ? "var(--success-500)" : value >= 0.65 ? "var(--warning-500)" : "var(--danger-500)";
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <div className="confidence-bar" style={{ width }}>
        <div className="confidence-bar-fill" style={{ width: `${pct}%`, background: color }} />
      </div>
      <span className="mono text-secondary">{pct}%</span>
    </div>
  );
}
