import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Search } from "lucide-react";
import { PageHeader } from "../components/common/PageHeader";
import { Pagination } from "../components/common/Pagination";
import { Badge } from "../components/common/Badge";
import { LoadingState, ErrorState, EmptyState, TableSkeleton } from "../components/common/States";
import { FieldsApi } from "../api/resources";
import { formatHa, titleCase, STATUS_COLOR } from "../lib/format";

const KEBELES = ["Sebatamit", "Wondata", "Zenzelma", "Tis Abay", "Meshenti", "Yiganda", "Sekelet", "Debranta", "Wogelsa", "Andasa"];
const CROPS = ["teff", "maize", "wheat", "barley", "finger_millet", "chickpea", "khat", "vegetables", "fallow"];

export function FieldsPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get("search") ?? "");
  const [page, setPage] = useState(1);
  const kebele = params.get("kebele") ?? "";
  const crop = params.get("crop") ?? "";
  const irrigation = params.get("irrigation") ?? "";
  const status = params.get("status") ?? "";

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["fields", { search: params.get("search"), kebele, crop, irrigation, status, page }],
    queryFn: () => FieldsApi.list({ search: params.get("search") || undefined, kebele: kebele || undefined, crop: crop || undefined, irrigation: irrigation || undefined, status: status || undefined, page, limit: 25 }),
  });

  const updateParam = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    value ? next.set(key, value) : next.delete(key);
    setParams(next);
    setPage(1);
  };

  const submitSearch = (e: React.FormEvent) => { e.preventDefault(); updateParam("search", search); };

  return (
    <div>
      <PageHeader title="Fields" subtitle="All registered fields in Bahir Dar Zuria woreda" />

      <div className="card card-pad" style={{ marginBottom: "var(--space-4)", display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
        <form onSubmit={submitSearch} className="search-box" style={{ flex: "1 1 240px" }}>
          <Search size={15} />
          <input className="input" placeholder="Field ID, farmer, parcel, plus code…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </form>
        <div className="field-group" style={{ minWidth: 160 }}>
          <label className="field-label">Kebele</label>
          <select className="input" value={kebele} onChange={(e) => updateParam("kebele", e.target.value)}>
            <option value="">All kebeles</option>
            {KEBELES.map((k) => <option key={k} value={k}>{k}</option>)}
          </select>
        </div>
        <div className="field-group" style={{ minWidth: 150 }}>
          <label className="field-label">Crop</label>
          <select className="input" value={crop} onChange={(e) => updateParam("crop", e.target.value)}>
            <option value="">All crops</option>
            {CROPS.map((c) => <option key={c} value={c}>{titleCase(c)}</option>)}
          </select>
        </div>
        <div className="field-group" style={{ minWidth: 150 }}>
          <label className="field-label">Irrigation</label>
          <select className="input" value={irrigation} onChange={(e) => updateParam("irrigation", e.target.value)}>
            <option value="">All</option>
            <option value="rainfed">Rainfed</option>
            <option value="irrigated">Irrigated</option>
            <option value="partially_irrigated">Partially irrigated</option>
          </select>
        </div>
        <div className="field-group" style={{ minWidth: 140 }}>
          <label className="field-label">Status</label>
          <select className="input" value={status} onChange={(e) => updateParam("status", e.target.value)}>
            <option value="">All</option>
            <option value="active">Active</option>
            <option value="fallow">Fallow</option>
            <option value="abandoned">Abandoned</option>
            <option value="converted">Converted</option>
          </select>
        </div>
      </div>

      {isLoading && <TableSkeleton cols={7} />}
      {error && <ErrorState message={(error as Error).message} onRetry={() => refetch()} />}
      {data && data.items.length === 0 && <EmptyState title="No fields match these filters" />}
      {data && data.items.length > 0 && (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Field ID</th><th>Farmer</th><th>Kebele</th><th>Crop</th><th>Irrigation</th><th>Area</th><th>Status</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((f) => (
                <tr key={f.id} className="clickable" onClick={() => navigate(`/fields/${f.id}`)}>
                  <td className="mono">{f.id}</td>
                  <td>{f.farmer_name}</td>
                  <td>{f.kebele}</td>
                  <td>{f.current_crop ? titleCase(f.current_crop) : <span className="text-tertiary">—</span>}</td>
                  <td>{titleCase(f.irrigation)}</td>
                  <td>{formatHa(f.area_ha)}</td>
                  <td><Badge tone={STATUS_COLOR[f.status]}>{titleCase(f.status)}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && <Pagination page={page} limit={25} total={data.total} onPageChange={setPage} />}
    </div>
  );
}
