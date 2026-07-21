import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ResponsiveContainer, LineChart, Line, BarChart, Bar, XAxis, YAxis, Tooltip, Legend, CartesianGrid,
} from "recharts";
import { PageHeader } from "../components/common/PageHeader";
import { SectionCard } from "../components/common/SectionCard";
import { LoadingState, ErrorState } from "../components/common/States";
import { AnalyticsApi } from "../api/resources";
import { useChartColors, chartAxisProps, chartGridProps } from "../components/charts/chartTheme";
import { ChartTooltip } from "../components/charts/ChartTooltip";
import { titleCase } from "../lib/format";
import { cropColor } from "../lib/cropColors";

export function AnalyticsPage() {
  const [seasonYear, setSeasonYear] = useState(2025);
  const colors = useChartColors();
  const axisProps = chartAxisProps(colors.muted, colors.axis);
  const gridProps = chartGridProps(colors.grid);

  const cropQ = useQuery({ queryKey: ["analytics-crop"], queryFn: AnalyticsApi.cropDistribution });
  const kebeleQ = useQuery({ queryKey: ["analytics-kebele"], queryFn: AnalyticsApi.kebeleComparison });
  const trendQ = useQuery({ queryKey: ["analytics-trend"], queryFn: AnalyticsApi.conditionTrends });
  const progressQ = useQuery({ queryKey: ["analytics-progress", seasonYear], queryFn: () => AnalyticsApi.seasonProgress(seasonYear) });

  const loading = cropQ.isLoading || kebeleQ.isLoading || trendQ.isLoading;
  if (loading) return <LoadingState label="Loading analytics…" />;
  if (cropQ.error || kebeleQ.error || trendQ.error) return <ErrorState message="Failed to load analytics" />;

  return (
    <div>
      <PageHeader title="Analytics" subtitle="Woreda-wide crop, kebele, and condition trends" />

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--space-4)", marginBottom: "var(--space-4)" }}>
        <SectionCard title="Crop mix by season year" subtitle="Field counts per crop, 2023-2025">
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={pivotBySeasonYear(cropQ.data?.by_season_year ?? [])} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid {...gridProps} />
              <XAxis dataKey="season_year" {...axisProps} />
              <YAxis {...axisProps} width={34} />
              <Tooltip content={<ChartTooltip />} />
              <Legend wrapperStyle={{ fontSize: 11.5 }} formatter={(v: string) => titleCase(v)} />
              {CROP_KEYS.map((crop) => (
                <Bar key={crop} dataKey={crop} stackId="a" fill={cropColor(crop, colors.series)} radius={[0, 0, 0, 0]} isAnimationActive={false} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </SectionCard>

        <SectionCard title="Woreda-wide NDVI trend" subtitle="Monthly average valid-observation NDVI (S2)">
          <ResponsiveContainer width="100%" height={280}>
            <LineChart data={trendQ.data?.monthly ?? []} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid {...gridProps} />
              <XAxis dataKey="month" {...axisProps} minTickGap={30} />
              <YAxis {...axisProps} width={34} domain={[0, 1]} />
              <Tooltip content={<ChartTooltip formatter={(v: number) => v?.toFixed(3)} />} />
              <Line type="monotone" dataKey="avg_ndvi" name="Avg NDVI" stroke={colors.series[0]} strokeWidth={2} dot={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </SectionCard>
      </div>

      <SectionCard
        title="Season progress"
        subtitle="Field season status breakdown"
        action={
          <select className="input" style={{ width: 120 }} value={seasonYear} onChange={(e) => setSeasonYear(Number(e.target.value))}>
            <option value={2023}>2023</option>
            <option value={2024}>2024</option>
            <option value={2025}>2025</option>
          </select>
        }
      >
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={progressQ.data?.by_status ?? []} layout="vertical" margin={{ top: 8, right: 24, left: 24, bottom: 0 }}>
            <CartesianGrid {...gridProps} horizontal={false} />
            <XAxis type="number" {...axisProps} />
            <YAxis type="category" dataKey="status" {...axisProps} width={90} tickFormatter={(v: string) => titleCase(v)} />
            <Tooltip content={<ChartTooltip />} />
            <Bar dataKey="c" name="Fields" fill={colors.series[0]} radius={[0, 4, 4, 0]} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </SectionCard>

      <div style={{ marginTop: "var(--space-4)" }}>
        <SectionCard title="Kebele comparison" padded={false}>
          <div className="table-wrap" style={{ border: "none" }}>
            <table className="data-table">
              <thead><tr><th>Kebele</th><th>Fields</th><th>Total area</th><th>Avg confidence</th><th>Irrigated</th><th>Open conflicts</th></tr></thead>
              <tbody>
                {(kebeleQ.data?.kebeles ?? []).map((k: any) => (
                  <tr key={k.kebele}>
                    <td>{k.kebele}</td>
                    <td>{k.field_count}</td>
                    <td>{Number(k.total_area_ha).toFixed(1)} ha</td>
                    <td>{Math.round(k.avg_confidence * 100)}%</td>
                    <td>{k.irrigated_count}</td>
                    <td>{k.open_conflicts}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      </div>
    </div>
  );
}

const CROP_KEYS = ["teff", "maize", "wheat", "barley", "finger_millet", "chickpea", "khat", "vegetables", "fallow"];

function pivotBySeasonYear(rows: { season_year: number; crop: string; c: number }[]) {
  const byYear = new Map<number, Record<string, any>>();
  for (const r of rows) {
    const entry = byYear.get(r.season_year) ?? { season_year: r.season_year };
    entry[r.crop] = r.c;
    byYear.set(r.season_year, entry);
  }
  return [...byYear.values()].sort((a, b) => a.season_year - b.season_year);
}
