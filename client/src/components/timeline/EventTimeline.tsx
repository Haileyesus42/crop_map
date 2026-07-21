import { Fragment, useState } from "react";
import {
  Sprout, MapPinned, Wheat, Repeat, Droplets, Landmark, Waves, ShieldAlert,
  Eye, EyeOff, ChevronDown, Image as ImageIcon, FileText, Map as MapIcon,
  User, Satellite, Camera, Users,
} from "lucide-react";
import type { ObservationEvent } from "../../types";
import { EVENT_TYPE_LABEL, formatDate, formatDateTime, titleCase } from "../../lib/format";
import { Badge, ConfidenceBar } from "../common/Badge";
import { Link } from "react-router-dom";
import "./EventTimeline.css";

const EVENT_ICON: Record<string, any> = {
  field_registered: MapPinned,
  boundary_corrected: MapPinned,
  planting_recorded: Sprout,
  harvest_recorded: Wheat,
  crop_change: Repeat,
  irrigation_installed: Droplets,
  land_conversion: Landmark,
  flood_affected: Waves,
  anomaly_detected: ShieldAlert,
  field_visit: Eye,
  no_change: EyeOff,
};

const SOURCE_ICON: Record<string, any> = {
  satellite_sentinel2: Satellite,
  satellite_sentinel1: Satellite,
  drone_survey: Camera,
  da_field_visit: User,
  farmer_report: User,
  cooperative_record: Users,
  government_import: Landmark,
};

const REVIEW_TONE: Record<string, string> = {
  verified: "green", auto_confirmed: "blue", pending: "amber", rejected: "red",
};

const EVENT_TONE: Record<string, string> = {
  field_registered: "brand",
  boundary_corrected: "brand",
  planting_recorded: "green",
  harvest_recorded: "green",
  crop_change: "amber",
  irrigation_installed: "blue",
  land_conversion: "amber",
  flood_affected: "red",
  anomaly_detected: "red",
  field_visit: "teal",
  no_change: "gray",
};

function EvidenceIcon({ type }: { type: string }) {
  if (type === "image") return <ImageIcon size={13} />;
  if (type === "document") return <FileText size={13} />;
  if (type === "geometry") return <MapIcon size={13} />;
  return <FileText size={13} />;
}

export function EventTimeline({ events, showFieldLink = false }: { events: ObservationEvent[]; showFieldLink?: boolean }) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const toggle = (id: string) => setExpanded((prev) => {
    const next = new Set(prev);
    next.has(id) ? next.delete(id) : next.add(id);
    return next;
  });

  const byYear: Record<string, ObservationEvent[]> = {};
  for (const e of events) {
    const year = (e.event_date || "").slice(0, 4) || "Unknown";
    (byYear[year] ??= []).push(e);
  }
  const years = Object.keys(byYear).sort((a, b) => Number(b) - Number(a));

  if (!events.length) return null;

  return (
    <div className="event-timeline">
      {years.map((year) => (
        <div key={year} className="timeline-year-group">
          <div className="timeline-year-marker">
            <span>{year}</span>
          </div>
          <div className="timeline-year-events">
            {[...byYear[year]].reverse().map((e) => {
              const Icon = EVENT_ICON[e.event_type] ?? FileText;
              const SrcIcon = SOURCE_ICON[e.source_type ?? ""] ?? User;
              const isOpen = expanded.has(e.id);
              return (
                <div key={e.id} className={`timeline-event ${isOpen ? "open" : ""}`}>
                  <div className="timeline-event-rail">
                    <div className={`timeline-event-dot tone-${EVENT_TONE[e.event_type] ?? "gray"}`}><Icon size={13} /></div>
                    <div className="timeline-event-line" />
                  </div>
                  <div className="timeline-event-card" onClick={() => toggle(e.id)}>
                    <div className="timeline-event-head">
                      <div className="timeline-event-title-row">
                        <span className="timeline-event-title">{EVENT_TYPE_LABEL[e.event_type] ?? titleCase(e.event_type)}</span>
                        <Badge tone={REVIEW_TONE[e.review_status] ?? "gray"}>{titleCase(e.review_status)}</Badge>
                      </div>
                      <ChevronDown size={15} className="timeline-event-chevron" />
                    </div>
                    <div className="timeline-event-meta">
                      <span className="mono">{formatDate(e.event_date)}</span>
                      <span className="timeline-event-dot-sep" />
                      <SrcIcon size={12} />
                      <span>{e.source_name ?? titleCase(e.source_type)}</span>
                      <span className="timeline-event-dot-sep" />
                      <ConfidenceBar value={e.confidence} width={44} />
                      {showFieldLink && e.field_id && (
                        <>
                          <span className="timeline-event-dot-sep" />
                          <Link to={`/fields/${e.field_id}`} className="mono" onClick={(ev) => ev.stopPropagation()} style={{ color: "var(--brand-600)" }}>
                            {e.field_id}
                          </Link>
                        </>
                      )}
                    </div>
                    {e.description && <p className="timeline-event-desc">{e.description}</p>}

                    {isOpen && (
                      <div className="timeline-event-detail" onClick={(ev) => ev.stopPropagation()}>
                        <div className="kv-grid" style={{ marginBottom: 12 }}>
                          <dt>Recorded</dt><dd>{formatDateTime(e.recorded_at)}</dd>
                          <dt>Source type</dt><dd>{e.source_type ? titleCase(e.source_type) : "—"}</dd>
                          <dt>Reviewer</dt>
                          <dd>{e.reviewer_name ?? <span className="text-tertiary">Unassigned</span>}</dd>
                          {e.reviewed_at && (<><dt>Reviewed at</dt><dd>{formatDateTime(e.reviewed_at)}</dd></>)}
                        </div>

                        {e.evidence_json?.length > 0 && (
                          <div style={{ marginBottom: 10 }}>
                            <div className="eyebrow" style={{ marginBottom: 6 }}>Evidence</div>
                            <div className="pill-row">
                              {e.evidence_json.map((ev, i) => (
                                <span key={i} className="badge badge-gray"><EvidenceIcon type={ev.type} /> {ev.label}</span>
                              ))}
                            </div>
                          </div>
                        )}

                        {e.metadata_json && Object.keys(e.metadata_json).length > 0 && (
                          <div>
                            <div className="eyebrow" style={{ marginBottom: 6 }}>Metadata</div>
                            <div className="kv-grid">
                              {Object.entries(e.metadata_json).map(([k, v]) => (
                                <Fragment key={k}>
                                  <dt>{titleCase(k)}</dt>
                                  <dd>{String(v)}</dd>
                                </Fragment>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
