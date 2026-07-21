import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { PageHeader } from "../components/common/PageHeader";
import { SectionCard } from "../components/common/SectionCard";
import { Tabs } from "../components/common/Tabs";
import { LoadingState, ErrorState, EmptyState } from "../components/common/States";
import { ReportsApi } from "../api/resources";
import { formatDate, formatHa, titleCase } from "../lib/format";
import { downloadCSV } from "../lib/exportUtils";

type ReportTab = "land-conversion" | "flood-damage" | "kebele-season";

const KEBELES = ["Sebatamit", "Wondata", "Zenzelma", "Tis Abay", "Meshenti", "Yiganda", "Sekelet", "Debranta", "Wogelsa", "Andasa"];

export function ReportsPage() {
  const [tab, setTab] = useState<ReportTab>("land-conversion");
  const [fieldId, setFieldId] = useState("");
  const [kebele, setKebele] = useState("Sebatamit");
  const [year, setYear] = useState(2025);

  const conversionQ = useQuery({ queryKey: ["report-conversion"], queryFn: ReportsApi.landConversion, enabled: tab === "land-conversion" });
  const floodQ = useQuery({ queryKey: ["report-flood"], queryFn: ReportsApi.floodDamage, enabled: tab === "flood-damage" });
  const kebeleQ = useQuery({ queryKey: ["report-kebele", kebele, year], queryFn: () => ReportsApi.kebeleSeason(kebele, year), enabled: tab === "kebele-season" });
  const historyQ = useQuery({ queryKey: ["report-history", fieldId], queryFn: () => ReportsApi.fieldHistory(fieldId), enabled: !!fieldId });

  return (
    <div>
      <PageHeader title="Reports" subtitle="Exportable reports for woreda agronomists and the bureau" />

      <div className="card card-pad" style={{ marginBottom: "var(--space-4)", display: "flex", gap: 12, alignItems: "flex-end" }}>
        <div className="field-group" style={{ flex: 1 }}>
          <label className="field-label">Field history lookup (by Field ID)</label>
          <input className="input" placeholder="e.g. FLD-000123" value={fieldId} onChange={(e) => setFieldId(e.target.value.toUpperCase())} />
        </div>
      </div>

      {fieldId && (
        <SectionCard title={`Field history — ${fieldId}`} action={historyQ.data && (
          <button className="btn btn-secondary btn-sm" onClick={() => downloadCSV(`${fieldId}-events.csv`, historyQ.data.events)}><Download size={13} /> Export events CSV</button>
        )} padded={false}>
          {historyQ.isLoading && <LoadingState />}
          {historyQ.error && <ErrorState message="Field not found" />}
          {historyQ.data && (
            <div id="report-printable" style={{ padding: "var(--space-5)" }}>
              <div className="kv-grid" style={{ marginBottom: 16 }}>
                <dt>Farmer</dt><dd>{historyQ.data.field.farmer_name}</dd>
                <dt>Kebele</dt><dd>{historyQ.data.field.kebele}</dd>
                <dt>Area</dt><dd>{formatHa(historyQ.data.field.area_ha)}</dd>
                <dt>Status</dt><dd>{titleCase(historyQ.data.field.status)}</dd>
              </div>
              <div className="eyebrow" style={{ marginBottom: 8 }}>Seasons ({historyQ.data.seasons.length})</div>
              <div className="table-wrap" style={{ marginBottom: 16 }}>
                <table className="data-table">
                  <thead><tr><th>Year</th><th>Crop</th><th>Planted</th><th>Harvested</th><th>Status</th></tr></thead>
                  <tbody>
                    {historyQ.data.seasons.map((s: any) => (
                      <tr key={s.id}><td>{s.season_year}</td><td>{titleCase(s.crop)}</td><td>{formatDate(s.planting_date)}</td><td>{formatDate(s.actual_harvest_date)}</td><td>{titleCase(s.status)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="eyebrow" style={{ marginBottom: 8 }}>Events ({historyQ.data.events.length})</div>
            </div>
          )}
        </SectionCard>
      )}

      <div style={{ marginTop: fieldId ? "var(--space-4)" : 0 }}>
        <Tabs
          tabs={[
            { key: "land-conversion", label: "Land conversion" },
            { key: "flood-damage", label: "Flood damage" },
            { key: "kebele-season", label: "Kebele season summary" },
          ]}
          active={tab}
          onChange={setTab}
        />

        <div style={{ marginTop: "var(--space-4)" }}>
          {tab === "land-conversion" && (
            <SectionCard
              title={`Land conversion (${conversionQ.data?.count ?? "…"} fields)`}
              action={conversionQ.data && <button className="btn btn-secondary btn-sm" onClick={() => downloadCSV("land-conversion.csv", conversionQ.data.items)}><Download size={13} /> Export CSV</button>}
              padded={false}
            >
              {conversionQ.isLoading && <LoadingState />}
              {conversionQ.data?.items.length === 0 && <EmptyState title="No land conversions recorded" />}
              {conversionQ.data && conversionQ.data.items.length > 0 && (
                <div className="table-wrap" style={{ border: "none" }}>
                  <table className="data-table">
                    <thead><tr><th>Field</th><th>Kebele</th><th>Farmer</th><th>Area</th><th>Conversion date</th></tr></thead>
                    <tbody>
                      {conversionQ.data.items.map((i: any) => (
                        <tr key={i.id}><td className="mono">{i.field_id}</td><td>{i.kebele}</td><td>{i.farmer_name}</td><td>{formatHa(i.area_ha)}</td><td>{formatDate(i.event_date)}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </SectionCard>
          )}

          {tab === "flood-damage" && (
            <SectionCard
              title={`Flood damage — ${floodQ.data?.total_area_ha ?? "…"} ha across ${floodQ.data?.count ?? "…"} fields`}
              action={floodQ.data && <button className="btn btn-secondary btn-sm" onClick={() => downloadCSV("flood-damage.csv", floodQ.data.items)}><Download size={13} /> Export CSV</button>}
              padded={false}
            >
              {floodQ.isLoading && <LoadingState />}
              {floodQ.data && (
                <div className="table-wrap" style={{ border: "none" }}>
                  <table className="data-table">
                    <thead><tr><th>Field</th><th>Kebele</th><th>Farmer</th><th>Area</th><th>Flood date</th></tr></thead>
                    <tbody>
                      {floodQ.data.items.map((i: any) => (
                        <tr key={i.id}><td className="mono">{i.field_id}</td><td>{i.kebele}</td><td>{i.farmer_name}</td><td>{formatHa(i.area_ha)}</td><td>{formatDate(i.event_date)}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </SectionCard>
          )}

          {tab === "kebele-season" && (
            <SectionCard
              title={`${kebele} — ${year} meher season summary`}
              action={
                <div style={{ display: "flex", gap: 8 }}>
                  <select className="input" style={{ width: 150 }} value={kebele} onChange={(e) => setKebele(e.target.value)}>
                    {KEBELES.map((k) => <option key={k} value={k}>{k}</option>)}
                  </select>
                  <select className="input" style={{ width: 100 }} value={year} onChange={(e) => setYear(Number(e.target.value))}>
                    <option value={2023}>2023</option><option value={2024}>2024</option><option value={2025}>2025</option>
                  </select>
                </div>
              }
              padded={false}
            >
              {kebeleQ.isLoading && <LoadingState />}
              {kebeleQ.data && (
                <div className="table-wrap" style={{ border: "none" }}>
                  <table className="data-table">
                    <thead><tr><th>Crop</th><th>Status</th><th>Fields</th></tr></thead>
                    <tbody>
                      {kebeleQ.data.season_breakdown.map((r: any, i: number) => (
                        <tr key={i}><td>{titleCase(r.crop)}</td><td>{titleCase(r.status)}</td><td>{r.c}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </SectionCard>
          )}
        </div>
      </div>
    </div>
  );
}
