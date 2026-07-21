import { api } from "./client";
import type {
  Alert, AlertDetail, Conflict, Field, FieldDetail, FieldSeriesResponse, ObservationEvent, Paginated,
  ReviewQueueItem, UserRow,
} from "../types";

export const FieldsApi = {
  list: (params?: Record<string, any>) => api.get<Paginated<Field>>("/fields", params),
  get: (id: string) => api.get<FieldDetail>(`/fields/${id}`),
  timeline: (id: string) => api.get<{ field_id: string; events: ObservationEvent[] }>(`/fields/${id}/timeline`),
  series: (id: string, params: { index: "ndvi" | "ndmi"; years?: string }) => api.get<FieldSeriesResponse>(`/fields/${id}/series`, params),
  kebeles: () => api.get<{ kebeles: { kebele: string; c: number }[] }>("/fields/meta/kebeles"),
};

export const SearchApi = {
  search: (params: Record<string, any>) => api.get<{ mode: string; results: any[] }>("/search", params),
};

export const MapApi = {
  fields: (params?: Record<string, any>) => api.get<{ items: (Field & { condition: string; latest_ndvi: number | null })[] }>("/map/fields", params),
  alerts: () => api.get<{ items: any[] }>("/map/alerts"),
  flood: () => api.get<{ items: any[] }>("/map/flood"),
};

export const AlertsApi = {
  list: (params?: Record<string, any>) => api.get<Paginated<Alert>>("/alerts", params),
  get: (id: string) => api.get<AlertDetail>(`/alerts/${id}`),
  assign: (id: string, userId: string) => api.post<Alert>(`/alerts/${id}/assign`, { user_id: userId }),
  resolve: (id: string, body: { status: string; resolution_code: string; notes?: string; userId?: string }) =>
    api.post<Alert>(`/alerts/${id}/resolve`, body),
  exportLabelsUrl: () => "/api/alerts/export/labels",
};

export const DashboardApi = {
  summary: () => api.get<any>("/dashboard/summary"),
};

export const AnalyticsApi = {
  cropDistribution: () => api.get<any>("/analytics/crop-distribution"),
  kebeleComparison: () => api.get<any>("/analytics/kebele-comparison"),
  conditionTrends: () => api.get<any>("/analytics/condition-trends"),
  seasonProgress: (year?: number) => api.get<any>("/analytics/season-progress", { year }),
};

export const EventsApi = {
  recent: (limit?: number) => api.get<{ items: ObservationEvent[] }>("/events/recent", { limit }),
  get: (id: string) => api.get<ObservationEvent>(`/events/${id}`),
};

export const ReviewQueueApi = {
  list: (params?: Record<string, any>) => api.get<Paginated<ReviewQueueItem>>("/review-queue", params),
  get: (id: string) => api.get<ReviewQueueItem>(`/review-queue/${id}`),
  resolve: (id: string, body: { action: string; notes?: string; userId?: string }) =>
    api.post<ReviewQueueItem>(`/review-queue/${id}/resolve`, body),
};

export const ConflictsApi = {
  list: (params?: Record<string, any>) => api.get<Paginated<Conflict>>("/conflicts", params),
  get: (id: string) => api.get<Conflict & { event_a: ObservationEvent | null; event_b: ObservationEvent | null }>(`/conflicts/${id}`),
  resolve: (id: string, body: { status: string; resolution_notes?: string; resolved_by?: string }) =>
    api.post<Conflict>(`/conflicts/${id}/resolve`, body),
};

export const ReportsApi = {
  fieldHistory: (fieldId: string) => api.get<any>("/reports/field-history", { fieldId }),
  kebeleSeason: (kebele?: string, year?: number) => api.get<any>("/reports/kebele-season", { kebele, year }),
  landConversion: () => api.get<any>("/reports/land-conversion"),
  floodDamage: () => api.get<any>("/reports/flood-damage"),
};

export const AdminApi = {
  users: () => api.get<{ items: UserRow[] }>("/admin/users"),
  roles: () => api.get<{ items: any[] }>("/admin/roles"),
  organizations: () => api.get<{ items: any[] }>("/admin/organizations"),
  sources: () => api.get<{ items: any[] }>("/admin/sources"),
  auditLog: (params?: Record<string, any>) => api.get<Paginated<any>>("/admin/audit-log", params),
  systemHealth: () => api.get<any>("/admin/system-health"),
};
