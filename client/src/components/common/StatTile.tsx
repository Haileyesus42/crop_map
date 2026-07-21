import type { ReactNode } from "react";
import { ArrowUpRight, ArrowDownRight } from "lucide-react";

interface StatTileProps {
  icon: ReactNode;
  label: string;
  value: string | number;
  tone?: "brand" | "success" | "warning" | "danger" | "info" | "accent";
  delta?: { value: string; direction: "up" | "down"; goodDirection?: "up" | "down" };
  onClick?: () => void;
}

const TONE_BG: Record<string, string> = {
  brand: "var(--brand-100)",
  success: "var(--success-100)",
  warning: "var(--warning-100)",
  danger: "var(--danger-100)",
  info: "var(--info-100)",
  accent: "var(--accent-100)",
};
const TONE_FG: Record<string, string> = {
  brand: "var(--brand-700)",
  success: "var(--success-600)",
  warning: "var(--warning-600)",
  danger: "var(--danger-600)",
  info: "var(--info-600)",
  accent: "var(--accent-600)",
};

export function StatTile({ icon, label, value, tone = "brand", delta, onClick }: StatTileProps) {
  const good = delta ? (delta.goodDirection ?? "up") === delta.direction : true;
  return (
    <div className="card stat-tile" onClick={onClick} style={onClick ? { cursor: "pointer" } : undefined}>
      <div className="stat-tile-head">
        <div className="stat-tile-icon" style={{ background: TONE_BG[tone], color: TONE_FG[tone] }}>
          {icon}
        </div>
        {delta && (
          <span className="stat-tile-delta" style={{ color: good ? "var(--success-600)" : "var(--danger-600)" }}>
            {delta.direction === "up" ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}
            {delta.value}
          </span>
        )}
      </div>
      <div className="stat-tile-value">{value}</div>
      <div className="stat-tile-label">{label}</div>
    </div>
  );
}
