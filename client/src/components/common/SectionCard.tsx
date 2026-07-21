import type { ReactNode } from "react";

export function SectionCard({
  title, subtitle, action, children, padded = true, bodyStyle,
}: { title?: string; subtitle?: string; action?: ReactNode; children: ReactNode; padded?: boolean; bodyStyle?: React.CSSProperties }) {
  return (
    <div className="card">
      {title && (
        <div className="card-header">
          <div>
            <div className="section-title">{title}</div>
            {subtitle && <div className="page-subtitle" style={{ marginTop: 1 }}>{subtitle}</div>}
          </div>
          {action}
        </div>
      )}
      <div className={padded ? "card-body" : ""} style={bodyStyle}>{children}</div>
    </div>
  );
}
