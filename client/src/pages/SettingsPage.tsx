import { PageHeader } from "../components/common/PageHeader";
import { SectionCard } from "../components/common/SectionCard";
import { useTheme } from "../context/ThemeContext";
import { useAuth } from "../context/AuthContext";
import { initials, titleCase } from "../lib/format";

export function SettingsPage() {
  const { theme, setTheme } = useTheme();
  const { currentUser } = useAuth();

  return (
    <div>
      <PageHeader title="Settings" subtitle="Local display preferences — no server-side account settings in this demo." />
      <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)", maxWidth: 560 }}>
        <SectionCard title="Appearance">
          <div className="field-group">
            <label className="field-label">Theme</label>
            <select className="input" value={theme} onChange={(e) => setTheme(e.target.value as "light" | "dark")}>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </div>
        </SectionCard>

        <SectionCard title="Current persona">
          {currentUser ? (
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div className="avatar" style={{ background: currentUser.avatar_color, width: 40, height: 40 }}>{initials(currentUser.name)}</div>
              <div>
                <div style={{ fontWeight: 700 }}>{currentUser.name}</div>
                <div className="text-secondary" style={{ fontSize: 12.5 }}>{currentUser.title} · {titleCase(currentUser.role_id.replace("role-", ""))}</div>
              </div>
            </div>
          ) : (
            <span className="text-secondary">No persona selected.</span>
          )}
          <p className="text-secondary" style={{ marginTop: 10, fontSize: 12.5 }}>
            Switch personas from the dropdown in the top bar. This is a demo persona switcher — there is no real authentication.
          </p>
        </SectionCard>
      </div>
    </div>
  );
}
