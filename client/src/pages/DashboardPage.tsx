import { useQuery } from "@tanstack/react-query";
import { PieChart, Pie, Cell, Tooltip, Legend, ResponsiveContainer } from "recharts";
import { Sprout, MapPinned, BellRing, Waves, Inbox, GitMerge, Activity, ChevronRight } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { PageHeader } from "../components/common/PageHeader";
import { StatTile } from "../components/common/StatTile";
import { SectionCard } from "../components/common/SectionCard";
import { Badge } from "../components/common/Badge";
import { LoadingState, ErrorState, EmptyState } from "../components/common/States";
import { DashboardApi } from "../api/resources";
import { formatHa, formatNumber, EVENT_TYPE_LABEL, timeAgo, titleCase, ALERT_SEVERITY_COLOR, ALERT_TYPE_LABEL } from "../lib/format";
import { cropColor } from "../lib/cropColors";
import { useChartColors } from "../components/charts/chartTheme";

export function DashboardPage() {
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ["dashboard-summary"], queryFn: DashboardApi.summary });
  const colors = useChartColors();
  const navigate = useNavigate();

  if (isLoading) return <LoadingState label="Loading dashboard…" />;
  if (error || !data) return <ErrorState message={(error as Error)?.message} onRetry={() => refetch()} />;

  const { totals, crop_distribution, recent_events, top_alerts } = data;
  const cultivatedPct = totals.total_fields > 0 ? Math.round((totals.cultivated / totals.total_fields) * 100) : 0;

  return (
    <div>
      <PageHeader title="Dashboard" subtitle="Bahir Dar Zuria woreda — pilot crop monitoring overview" />

      <div className="stat-grid" style={{ marginBottom: "var(--space-5)" }}>
        <StatTile icon={<MapPinned size={17} />} label="Total fields" value={formatNumber(totals.total_fields)} tone="brand" />
        <StatTile icon={<Sprout size={17} />} label="Total area monitored" value={formatHa(totals.total_area_ha)} tone="success" />
        <StatTile icon={<BellRing size={17} />} label="Open alerts" value={formatNumber(totals.active_alerts)} tone="warning" onClick={() => navigate("/alerts")} />
        <StatTile icon={<Waves size={17} />} label="Flood-affected area" value={formatHa(totals.flood_affected_ha)} tone="info" />
        <StatTile icon={<Inbox size={17} />} label="Pending reviews" value={formatNumber(totals.pending_reviews)} tone="accent" />
        <StatTile icon={<GitMerge size={17} />} label="Open conflicts" value={formatNumber(totals.open_conflicts)} tone="danger" />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1.1fr 1fr", gap: "var(--space-4)", marginBottom: "var(--space-4)" }}>
        <SectionCard title="Current-season crop distribution" subtitle="Share of fields by crop (excludes fallow)">
          <ResponsiveContainer width="100%" height={260}>
            <PieChart>
              <Pie
                data={crop_distribution} dataKey="c" nameKey="crop" innerRadius={62} outerRadius={92}
                paddingAngle={2} cornerRadius={4} strokeWidth={2} stroke={colors.surface} isAnimationActive={false}
              >
                {crop_distribution.map((d: any) => <Cell key={d.crop} fill={cropColor(d.crop, colors.series)} />)}
              </Pie>
              <Tooltip formatter={(v: number, n: string) => [`${v} fields`, titleCase(n)]} />
              <Legend formatter={(v: string) => titleCase(v)} wrapperStyle={{ fontSize: 12 }} />
            </PieChart>
          </ResponsiveContainer>
        </SectionCard>

        <SectionCard title="Field status" subtitle="Cultivated vs. fallow, abandoned, converted">
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, marginBottom: 6 }}>
                <span className="text-secondary">Planting progress (2025 meher)</span>
                <strong>{totals.planting_progress_pct}%</strong>
              </div>
              <div className="confidence-bar" style={{ height: 10 }}>
                <div className="confidence-bar-fill" style={{ width: `${totals.planting_progress_pct}%`, background: "var(--series-1)" }} />
              </div>
            </div>
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, marginBottom: 6 }}>
                <span className="text-secondary">Cultivated fields</span>
                <strong>{cultivatedPct}%</strong>
              </div>
              <div className="confidence-bar" style={{ height: 10 }}>
                <div className="confidence-bar-fill" style={{ width: `${cultivatedPct}%`, background: "var(--series-6)" }} />
              </div>
            </div>
            <div className="kv-grid">
              <dt>Cultivated</dt><dd>{formatNumber(totals.cultivated)} fields</dd>
              <dt>Fallow (this season)</dt><dd>{formatNumber(totals.fallow)} fields</dd>
              <dt>Abandoned</dt><dd>{formatNumber(totals.abandoned)} fields</dd>
              <dt>Converted (non-ag)</dt><dd>{formatNumber(totals.converted)} fields</dd>
            </div>
          </div>
        </SectionCard>
      </div>

      <SectionCard
        title="Top fields needing a visit"
        subtitle="Highest-severity open alerts"
        action={<Link to="/alerts" className="btn btn-secondary btn-sm">View all alerts</Link>}
        padded={false}
        bodyStyle={{ marginBottom: "var(--space-4)" }}
      >
        {(!top_alerts || top_alerts.length === 0) ? (
          <div style={{ padding: "var(--space-5)" }}><EmptyState title="No open field alerts right now" /></div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column" }}>
            {top_alerts.map((a: any) => (
              <Link key={a.id} to={`/alerts/${a.id}`} className="dash-row" style={{ padding: "10px 20px", borderBottom: "1px solid var(--border-default)" }}>
                <Badge tone={ALERT_SEVERITY_COLOR[a.severity]}>{titleCase(a.severity)}</Badge>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>{ALERT_TYPE_LABEL[a.type] ?? titleCase(a.type)}</div>
                  <div className="text-secondary" style={{ fontSize: 12 }}>{a.field_id} · {a.kebele} · {a.farmer_name}</div>
                </div>
                <span className="text-tertiary" style={{ fontSize: 11.5, flexShrink: 0 }}>{timeAgo(a.last_seen_at)}</span>
                <ChevronRight size={15} className="text-tertiary" />
              </Link>
            ))}
          </div>
        )}
      </SectionCard>

      <SectionCard title="Recent activity" action={<Link to="/timeline" className="btn btn-secondary btn-sm">View timeline</Link>} padded={false}>
        <div style={{ display: "flex", flexDirection: "column" }}>
          {recent_events.slice(0, 10).map((e: any) => (
            <Link key={e.id} to={`/fields/${e.field_id}`} className="dash-row" style={{ padding: "10px 20px", borderBottom: "1px solid var(--border-default)" }}>
              <div className="stat-tile-icon" style={{ width: 28, height: 28, background: "var(--brand-100)", color: "var(--brand-700)", flexShrink: 0 }}>
                <Activity size={14} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 600 }}>{EVENT_TYPE_LABEL[e.event_type] ?? titleCase(e.event_type)}</div>
                <div className="text-secondary" style={{ fontSize: 12 }}>{e.field_id} · {e.kebele} · {e.farmer_name}</div>
              </div>
              <span className="text-tertiary" style={{ fontSize: 11.5, flexShrink: 0 }}>{timeAgo(e.created_at)}</span>
            </Link>
          ))}
        </div>
      </SectionCard>
    </div>
  );
}
