import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "../components/common/PageHeader";
import { SectionCard } from "../components/common/SectionCard";
import { Tabs } from "../components/common/Tabs";
import { Badge } from "../components/common/Badge";
import { LoadingState, ErrorState } from "../components/common/States";
import { AdminApi } from "../api/resources";
import { initials, formatDateTime, titleCase } from "../lib/format";

type Tab = "users" | "sources" | "audit" | "health";

export function AdministrationPage() {
  const [tab, setTab] = useState<Tab>("users");

  const usersQ = useQuery({ queryKey: ["admin-users"], queryFn: AdminApi.users, enabled: tab === "users" });
  const orgsQ = useQuery({ queryKey: ["admin-orgs"], queryFn: AdminApi.organizations, enabled: tab === "users" });
  const sourcesQ = useQuery({ queryKey: ["admin-sources"], queryFn: AdminApi.sources, enabled: tab === "sources" });
  const auditQ = useQuery({ queryKey: ["admin-audit"], queryFn: () => AdminApi.auditLog({ limit: 40 }), enabled: tab === "audit" });
  const healthQ = useQuery({ queryKey: ["admin-health"], queryFn: AdminApi.systemHealth, enabled: tab === "health" });

  return (
    <div>
      <PageHeader title="Administration" subtitle="Users, data sources, and audit trail" />
      <Tabs tabs={[
        { key: "users", label: "Users & organizations" },
        { key: "sources", label: "Data sources" },
        { key: "audit", label: "Audit log" },
        { key: "health", label: "System health" },
      ]} active={tab} onChange={setTab} />

      <div style={{ marginTop: "var(--space-4)" }}>
        {tab === "users" && (
          <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
            <SectionCard title="Users" padded={false}>
              {usersQ.isLoading && <LoadingState />}
              {usersQ.error && <ErrorState message="Failed to load users" />}
              {usersQ.data && (
                <div className="table-wrap" style={{ border: "none" }}>
                  <table className="data-table">
                    <thead><tr><th></th><th>Name</th><th>Role</th><th>Organization</th><th>Email</th></tr></thead>
                    <tbody>
                      {usersQ.data.items.map((u) => (
                        <tr key={u.id}>
                          <td><div className="avatar" style={{ background: u.avatar_color, width: 26, height: 26, fontSize: 10.5 }}>{initials(u.name)}</div></td>
                          <td>{u.name}</td>
                          <td>{u.role_label}</td>
                          <td>{u.organization_name}</td>
                          <td className="mono" style={{ fontSize: 12 }}>{u.email}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </SectionCard>
            <SectionCard title="Organizations" padded={false}>
              {orgsQ.data && (
                <div className="table-wrap" style={{ border: "none" }}>
                  <table className="data-table">
                    <thead><tr><th>Name</th><th>Type</th><th>Location</th></tr></thead>
                    <tbody>
                      {orgsQ.data.items.map((o: any) => (
                        <tr key={o.id}><td>{o.name}</td><td>{titleCase(o.type)}</td><td>{o.location ?? "—"}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </SectionCard>
          </div>
        )}

        {tab === "sources" && (
          <SectionCard padded={false}>
            {sourcesQ.isLoading && <LoadingState />}
            {sourcesQ.data && (
              <div className="table-wrap" style={{ border: "none" }}>
                <table className="data-table">
                  <thead><tr><th>Name</th><th>Type</th><th>Provider</th><th>Resolution</th><th>Reliability</th></tr></thead>
                  <tbody>
                    {sourcesQ.data.items.map((s: any) => (
                      <tr key={s.id}>
                        <td>{s.name}</td>
                        <td>{titleCase(s.type)}</td>
                        <td>{s.provider}</td>
                        <td>{s.resolution_m ? `${s.resolution_m} m` : "—"}</td>
                        <td>{Math.round(s.reliability_score * 100)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </SectionCard>
        )}

        {tab === "audit" && (
          <SectionCard padded={false}>
            {auditQ.isLoading && <LoadingState />}
            {auditQ.data && (
              <div className="table-wrap" style={{ border: "none" }}>
                <table className="data-table">
                  <thead><tr><th>Action</th><th>Entity</th><th>User</th><th>Time</th></tr></thead>
                  <tbody>
                    {auditQ.data.items.map((a: any) => (
                      <tr key={a.id}>
                        <td><Badge tone="gray">{a.action}</Badge></td>
                        <td className="mono">{a.entity_type} · {a.entity_id}</td>
                        <td>{a.user_name ?? "—"}</td>
                        <td>{formatDateTime(a.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </SectionCard>
        )}

        {tab === "health" && (
          <SectionCard title="System health">
            {healthQ.isLoading && <LoadingState />}
            {healthQ.data && (
              <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                <div className="pill-row">
                  <Badge tone="green">Status: {healthQ.data.status}</Badge>
                  <Badge tone="gray">{healthQ.data.database}</Badge>
                </div>
                <div>
                  <div className="eyebrow" style={{ marginBottom: 8 }}>Table counts</div>
                  <div className="kv-grid">
                    {Object.entries(healthQ.data.table_counts).map(([k, v]) => (
                      <>
                        <dt key={`${k}-k`}>{titleCase(k)}</dt><dd key={`${k}-v`}>{String(v)}</dd>
                      </>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="eyebrow" style={{ marginBottom: 8 }}>Background jobs</div>
                  {healthQ.data.background_jobs.map((j: any) => (
                    <div key={j.name} className="pill-row" style={{ marginBottom: 6 }}>
                      <Badge tone="amber">{j.status}</Badge> {j.name} — <span className="text-secondary">{j.schedule}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </SectionCard>
        )}
      </div>
    </div>
  );
}
