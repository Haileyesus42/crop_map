import type { ReactNode } from "react";
import { X } from "lucide-react";

export function Drawer({
  open, onClose, title, subtitle, children, footer, width,
}: { open: boolean; onClose: () => void; title: ReactNode; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode; width?: number }) {
  if (!open) return null;
  return (
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="drawer" style={width ? { width: Math.min(width, window.innerWidth) } : undefined}>
        <div className="card-header" style={{ flexShrink: 0 }}>
          <div>
            <div className="section-title">{title}</div>
            {subtitle && <div className="page-subtitle" style={{ marginTop: 1 }}>{subtitle}</div>}
          </div>
          <button className="btn btn-icon btn-ghost" onClick={onClose} aria-label="Close"><X size={17} /></button>
        </div>
        <div className="scroll-thin" style={{ flex: 1, overflowY: "auto", padding: "var(--space-5)" }}>{children}</div>
        {footer && <div style={{ padding: "var(--space-4) var(--space-5)", borderTop: "1px solid var(--border-default)", flexShrink: 0 }}>{footer}</div>}
      </div>
    </div>
  );
}
