import { useState } from "react";
import { useParams, Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, MapPinned } from "lucide-react";
import { PageHeader } from "../components/common/PageHeader";
import { SectionCard } from "../components/common/SectionCard";
import { Badge, ConfidenceBar } from "../components/common/Badge";
import { Tabs } from "../components/common/Tabs";
import { LoadingState, ErrorState, EmptyState } from "../components/common/States";
import { FieldIndexChart } from "../components/charts/FieldIndexChart";
import { EventTimeline } from "../components/timeline/EventTimeline";
import { FieldsApi } from "../api/resources";
import { formatDate, formatHa, titleCase, STATUS_COLOR, CONDITION_COLOR } from "../lib/format";

type Tab = "overview" | "history" | "conflicts";

export function FieldDetailPage() {
  const { id = "" } = useParams();
  const [tab, setTab] = useState<Tab>("overview");
  const [years, setYears] = useState<number[]>([2023, 2024, 2025]);

  const fieldQuery = useQuery({ queryKey: ["field", id], queryFn: () => FieldsApi.get(id) });
  const seriesQuery = useQuery({
    queryKey: ["field-series", id, years],
    queryFn: () => FieldsApi.series(id, { index: "ndvi", years: years.join(",") }),
  });
  const timelineQuery = useQuery({ queryKey: ["field-timeline", id], queryFn: () => FieldsApi.timeline(id), enabled: tab === "history" });

  if (fieldQuery.isLoading) return <LoadingState label="Loading field…" />;
  if (fieldQuery.error || !fieldQuery.data) return <ErrorState message={(fieldQuery.error as Error)?.message ?? "Field not found"} onRetry={() => fieldQuery.refetch()} />;

  const field = fieldQuery.data;
  const toggleYear = (y: number) => setYears((prev) => (prev.includes(y) ? prev.filter((v) => v !== y) : [...prev, y].sort()));

  return (
    <div>
      <PageHeader
        title={`${field.id} — ${field.farmer_name}`}
        subtitle={`${field.kebele} kebele · ${field.parcel_number ?? "no parcel number"} · ${field.plus_code}`}
        actions={<Link to="/fields" className="btn btn-secondary btn-sm"><ArrowLeft size={14} /> Back to fields</Link>}
      />

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: "var(--space-3)", marginBottom: "var(--space-4)" }}>
        <div className="card card-pad">
          <div className="eyebrow">Status</div>
          <div style={{ marginTop: 6 }}><Badge tone={STATUS_COLOR[field.status]}>{titleCase(field.status)}</Badge></div>
        </div>
        <div className="card card-pad">
          <div className="eyebrow">Condition</div>
          <div style={{ marginTop: 6, display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ width: 10, height: 10, borderRadius: 3, background: field.condition ? CONDITION_COLOR[field.condition] : CONDITION_COLOR.no_data }} />
            {field.condition ? titleCase(field.condition) : "No data"}
          </div>
        </div>
        <div className="card card-pad">
          <div className="eyebrow">Area</div>
          <div style={{ marginTop: 6, fontWeight: 700 }}>{formatHa(field.area_ha)}</div>
        </div>
        <div className="card card-pad">
          <div className="eyebrow">Irrigation</div>
          <div style={{ marginTop: 6, fontWeight: 700 }}>{titleCase(field.irrigation)}</div>
        </div>
        <div className="card card-pad">
          <div className="eyebrow">Soil class</div>
          <div style={{ marginTop: 6, fontWeight: 700 }}>{titleCase(field.soil_class)}</div>
        </div>
        <div className="card card-pad">
          <div className="eyebrow">Confidence</div>
          <div style={{ marginTop: 8 }}><ConfidenceBar value={field.confidence} width={70} /></div>
        </div>
      </div>

      <Tabs tabs={[
        { key: "overview", label: "Overview" },
        { key: "history", label: "Full timeline", count: field.event_count },
        { key: "conflicts", label: "Conflicts", count: field.conflicts.length },
      ]} active={tab} onChange={setTab} />

      <div style={{ marginTop: "var(--space-4)" }}>
        {tab === "overview" && (
          <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
            <SectionCard
              title="NDVI / NDMI time series"
              subtitle="Cloud-masked Sentinel-2 optical indices at 5-day cadence · shaded bands are crop-calendar sow/peak windows"
              action={
                <div className="pill-row">
                  {[2023, 2024, 2025].map((y) => (
                    <button key={y} className={`btn btn-sm ${years.includes(y) ? "btn-primary" : "btn-secondary"}`} onClick={() => toggleYear(y)}>{y}</button>
                  ))}
                </div>
              }
            >
              {seriesQuery.isLoading && <LoadingState label="Loading series…" />}
              {seriesQuery.data && (
                seriesQuery.data.points.length > 0
                  ? <FieldIndexChart points={seriesQuery.data.points} seasons={seriesQuery.data.seasons} calendar={seriesQuery.data.calendar} />
                  : <EmptyState title="No index data for the selected years" />
              )}
            </SectionCard>

            <SectionCard title="Season history" padded={false}>
              <div className="table-wrap" style={{ border: "none", borderRadius: 0 }}>
                <table className="data-table">
                  <thead>
                    <tr><th>Year</th><th>Crop</th><th>Variety</th><th>Planted</th><th>Expected harvest</th><th>Actual harvest</th><th>Status</th></tr>
                  </thead>
                  <tbody>
                    {field.seasons.map((s) => (
                      <tr key={s.id}>
                        <td className="mono">{s.season_year}</td>
                        <td>{titleCase(s.crop)}</td>
                        <td>{s.variety ?? <span className="text-tertiary">—</span>}</td>
                        <td>{formatDate(s.planting_date)}</td>
                        <td>{formatDate(s.expected_harvest_date)}</td>
                        <td>{formatDate(s.actual_harvest_date)}</td>
                        <td><Badge tone={STATUS_COLOR[s.status] ?? "gray"}>{titleCase(s.status)}</Badge></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </SectionCard>

            <SectionCard title="Recent events" action={<button className="btn btn-secondary btn-sm" onClick={() => setTab("history")}>View full timeline</button>}>
              <EventTimeline events={field.recent_events} />
            </SectionCard>

            <SectionCard title="Location">
              <div className="kv-grid">
                <dt><MapPinned size={13} style={{ verticalAlign: -2 }} /> Centroid</dt>
                <dd className="mono">{field.centroid_lat.toFixed(5)}, {field.centroid_lng.toFixed(5)}</dd>
                <dt>Woreda</dt><dd>{field.woreda}</dd>
                <dt>Cooperative</dt><dd>{field.cooperative_id ?? <span className="text-tertiary">Not a member</span>}</dd>
              </div>
            </SectionCard>
          </div>
        )}

        {tab === "history" && (
          <SectionCard>
            {timelineQuery.isLoading && <LoadingState label="Loading timeline…" />}
            {timelineQuery.data && <EventTimeline events={timelineQuery.data.events} />}
          </SectionCard>
        )}

        {tab === "conflicts" && (
          <SectionCard>
            {field.conflicts.length === 0
              ? <EmptyState title="No conflicts recorded for this field" />
              : (
                <div className="table-wrap" style={{ border: "none" }}>
                  <table className="data-table">
                    <thead><tr><th>Type</th><th>Priority</th><th>Status</th><th>Detected</th><th>Description</th></tr></thead>
                    <tbody>
                      {field.conflicts.map((c) => (
                        <tr key={c.id}>
                          <td>{titleCase(c.conflict_type)}</td>
                          <td><Badge tone={c.priority === "critical" || c.priority === "high" ? "red" : c.priority === "medium" ? "amber" : "gray"}>{titleCase(c.priority)}</Badge></td>
                          <td><Badge tone={STATUS_COLOR[c.status]}>{titleCase(c.status)}</Badge></td>
                          <td>{formatDate(c.detected_at)}</td>
                          <td style={{ maxWidth: 420 }}>{c.description}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
          </SectionCard>
        )}
      </div>
    </div>
  );
}
