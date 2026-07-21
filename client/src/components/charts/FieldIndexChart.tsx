import { useMemo } from "react";
import {
  ResponsiveContainer, ComposedChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
  ReferenceArea, ReferenceLine,
} from "recharts";
import { useChartColors, chartAxisProps, chartGridProps } from "./chartTheme";
import { ChartTooltip } from "./ChartTooltip";
import { formatDate } from "../../lib/format";
import type { CropCalendar, FieldSeason, SeriesPoint } from "../../types";

function doyToDateStr(year: number, doy: number): string {
  const d = new Date(Date.UTC(year, 0, 1) + (doy - 1) * 86_400_000);
  return d.toISOString().slice(0, 10);
}

const PLANTING_COLOR = "#1b4d28";
const HARVEST_COLOR = "#92650e";
const PEAK_BAND_COLOR = "#8ec59a";
const SOW_BAND_COLOR = "#f6ecd3";
const ANOMALY_BAND_COLOR = "#c0392b";
const BASELINE_LINE_COLOR = "#2a78d6";

export interface AnomalyWindow { start: string; end: string; label?: string; }

export function FieldIndexChart({
  points, seasons, calendar, height = 340, anomalyWindow, baselineMedian,
}: {
  points: SeriesPoint[]; seasons: FieldSeason[]; calendar: CropCalendar[]; height?: number;
  anomalyWindow?: AnomalyWindow; baselineMedian?: number | null;
}) {
  const colors = useChartColors();
  const axisProps = chartAxisProps(colors.muted, colors.axis);
  const gridProps = chartGridProps(colors.grid);

  const data = useMemo(() => points.map((p) => ({
    obs_date: p.obs_date,
    ndvi: p.valid ? p.ndvi : null,
    ndmi: p.valid ? p.ndmi : null,
  })), [points]);

  // Recharts' category-axis ReferenceArea only positions correctly when x1/x2 are values
  // that actually exist in the axis domain — so calendar dates must snap to the nearest
  // sampled obs_date, not just any calendar-accurate date.
  const snapToObsDate = useMemo(() => {
    const dates = data.map((d) => d.obs_date);
    return (target: string): string | undefined => {
      if (!dates.length) return undefined;
      const targetTime = new Date(target).getTime();
      let best = dates[0];
      let bestDiff = Math.abs(new Date(best).getTime() - targetTime);
      for (const d of dates) {
        const diff = Math.abs(new Date(d).getTime() - targetTime);
        if (diff < bestDiff) { best = d; bestDiff = diff; }
      }
      return best;
    };
  }, [data]);

  const bands = useMemo(() => {
    const out: { season: FieldSeason; sowStart?: string; sowEnd?: string; peakStart?: string; peakEnd?: string }[] = [];
    for (const s of seasons) {
      if (s.crop === "fallow") continue;
      const cal = calendar.find((c) => c.crop === s.crop);
      if (!cal) continue;
      const spanDays = cal.sow_end_doy - cal.sow_start_doy;
      // Skip near-permissive year-round calendar placeholders (khat/vegetables) — shading
      // the whole year would just be visual noise, not a meaningful reference window.
      if (spanDays > 300) continue;
      out.push({
        season: s,
        sowStart: snapToObsDate(doyToDateStr(s.season_year, cal.sow_start_doy)),
        sowEnd: snapToObsDate(doyToDateStr(s.season_year, cal.sow_end_doy)),
        peakStart: snapToObsDate(doyToDateStr(s.season_year, cal.peak_ndvi_doy_start)),
        peakEnd: snapToObsDate(doyToDateStr(s.season_year, cal.peak_ndvi_doy_end)),
      });
    }
    return out;
  }, [seasons, calendar, snapToObsDate]);

  const anomalyX1 = anomalyWindow && snapToObsDate(anomalyWindow.start);
  const anomalyX2 = anomalyWindow && snapToObsDate(anomalyWindow.end);

  return (
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
        <CartesianGrid {...gridProps} />
        <XAxis
          dataKey="obs_date"
          {...axisProps}
          minTickGap={40}
          tickFormatter={(v: string) => formatDate(v, { year: "2-digit" })}
        />
        <YAxis {...axisProps} width={34} domain={[0, 1]} />
        <Tooltip content={<ChartTooltip formatter={(v: number) => (v === null || v === undefined ? "—" : v.toFixed(3))} />} labelFormatter={(v: string) => formatDate(v)} />
        <Legend wrapperStyle={{ fontSize: 12 }} />

        {bands.map((b, i) => (
          <ReferenceArea key={`sow-${i}`} x1={b.sowStart} x2={b.sowEnd} fill={SOW_BAND_COLOR} fillOpacity={0.5} ifOverflow="visible" />
        ))}
        {bands.map((b, i) => (
          <ReferenceArea key={`peak-${i}`} x1={b.peakStart} x2={b.peakEnd} fill={PEAK_BAND_COLOR} fillOpacity={0.28} ifOverflow="visible" />
        ))}

        {anomalyX1 && anomalyX2 && (
          <ReferenceArea x1={anomalyX1} x2={anomalyX2} fill={ANOMALY_BAND_COLOR} fillOpacity={0.18} ifOverflow="visible"
            label={{ value: anomalyWindow?.label ?? "Anomaly window", position: "insideTop", fontSize: 10, fill: ANOMALY_BAND_COLOR }} />
        )}
        {baselineMedian != null && (
          <ReferenceLine y={baselineMedian} stroke={BASELINE_LINE_COLOR} strokeDasharray="2 3" ifOverflow="visible"
            label={{ value: "3-yr baseline", position: "insideBottomLeft", fontSize: 10, fill: BASELINE_LINE_COLOR }} />
        )}

        {seasons.map((s) => {
          const x = s.planting_date && snapToObsDate(s.planting_date);
          return x ? (
            <ReferenceLine key={`plant-${s.id}`} x={x} stroke={PLANTING_COLOR} strokeDasharray="4 3" ifOverflow="visible"
              label={{ value: "Planted", position: "insideTopLeft", fontSize: 10, fill: PLANTING_COLOR }} />
          ) : null;
        })}
        {seasons.map((s) => {
          const x = s.actual_harvest_date && snapToObsDate(s.actual_harvest_date);
          return x ? (
            <ReferenceLine key={`harvest-${s.id}`} x={x} stroke={HARVEST_COLOR} strokeDasharray="4 3" ifOverflow="visible"
              label={{ value: "Harvested", position: "insideTopLeft", fontSize: 10, fill: HARVEST_COLOR }} />
          ) : null;
        })}

        <Line type="monotone" dataKey="ndvi" name="NDVI" stroke={colors.series[0]} strokeWidth={2} dot={false} connectNulls={false} activeDot={{ r: 3 }} isAnimationActive={false} />
        <Line type="monotone" dataKey="ndmi" name="NDMI" stroke={colors.series[2]} strokeWidth={1.5} dot={false} connectNulls={false} activeDot={{ r: 3 }} isAnimationActive={false} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}
