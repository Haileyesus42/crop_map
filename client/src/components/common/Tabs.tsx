export function Tabs<T extends string>({
  tabs, active, onChange,
}: { tabs: { key: T; label: string; count?: number }[]; active: T; onChange: (k: T) => void }) {
  return (
    <div className="tabs">
      {tabs.map((t) => (
        <div key={t.key} className={`tab ${active === t.key ? "active" : ""}`} onClick={() => onChange(t.key)}>
          {t.label}
          {t.count !== undefined && <span className="text-tertiary" style={{ marginLeft: 5 }}>({t.count})</span>}
        </div>
      ))}
    </div>
  );
}
