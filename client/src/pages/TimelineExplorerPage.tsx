import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "../components/common/PageHeader";
import { SectionCard } from "../components/common/SectionCard";
import { LoadingState, ErrorState, EmptyState } from "../components/common/States";
import { EventTimeline } from "../components/timeline/EventTimeline";
import { EventsApi } from "../api/resources";
import { EVENT_TYPE_LABEL } from "../lib/format";

const EVENT_TYPES = Object.keys(EVENT_TYPE_LABEL);

export function TimelineExplorerPage() {
  const [limit, setLimit] = useState(50);
  const [typeFilter, setTypeFilter] = useState("");

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["events-recent", limit],
    queryFn: () => EventsApi.recent(limit),
  });

  const events = (data?.items ?? []).filter((e) => !typeFilter || e.event_type === typeFilter);

  return (
    <div>
      <PageHeader title="Timeline" subtitle="Recent observation events across all fields, most recent first" />

      <div className="card card-pad" style={{ marginBottom: "var(--space-4)", display: "flex", gap: 12, alignItems: "flex-end" }}>
        <div className="field-group" style={{ minWidth: 200 }}>
          <label className="field-label">Event type</label>
          <select className="input" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
            <option value="">All event types</option>
            {EVENT_TYPES.map((t) => <option key={t} value={t}>{EVENT_TYPE_LABEL[t]}</option>)}
          </select>
        </div>
        <div className="field-group" style={{ minWidth: 140 }}>
          <label className="field-label">Show</label>
          <select className="input" value={limit} onChange={(e) => setLimit(Number(e.target.value))}>
            <option value={25}>Last 25</option>
            <option value={50}>Last 50</option>
            <option value={100}>Last 100</option>
          </select>
        </div>
      </div>

      <SectionCard>
        {isLoading && <LoadingState label="Loading events…" />}
        {error && <ErrorState message={(error as Error).message} onRetry={() => refetch()} />}
        {data && events.length === 0 && <EmptyState title="No events match this filter" />}
        {data && events.length > 0 && <EventTimeline events={events} showFieldLink />}
      </SectionCard>
    </div>
  );
}
