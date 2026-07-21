import { NavLink } from "react-router-dom";
import {
  Sprout, LayoutDashboard, Map, ListChecks, History, BellRing, Inbox, GitMerge,
  BarChart3, FileBarChart, ShieldCheck, Settings, ChevronsLeft, ChevronsRight,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { initials } from "../../lib/format";
import "./Sidebar.css";

const NAV = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/map", label: "Map Explorer", icon: Map },
  { to: "/fields", label: "Fields", icon: ListChecks },
  { to: "/timeline", label: "Timeline", icon: History },
  { to: "/alerts", label: "Alerts", icon: BellRing },
  { to: "/review-queue", label: "Review Queue", icon: Inbox },
  { to: "/conflicts", label: "Conflicts", icon: GitMerge },
  { to: "/analytics", label: "Analytics", icon: BarChart3 },
  { to: "/reports", label: "Reports", icon: FileBarChart },
  { to: "/administration", label: "Administration", icon: ShieldCheck },
  { to: "/settings", label: "Settings", icon: Settings },
];

export function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const { currentUser } = useAuth();

  return (
    <aside className={`sidebar ${collapsed ? "collapsed" : ""}`}>
      <div className="sidebar-brand">
        <div className="sidebar-brand-mark"><Sprout size={17} /></div>
        {!collapsed && (
          <div className="sidebar-brand-text">
            <span className="sidebar-brand-title">Crop Monitor</span>
            <span className="sidebar-brand-sub">Bahir Dar Zuria</span>
          </div>
        )}
      </div>

      <nav className="sidebar-nav scroll-thin">
        {NAV.map((item) => (
          <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => `sidebar-link ${isActive ? "active" : ""}`} title={collapsed ? item.label : undefined}>
            <item.icon size={17} />
            {!collapsed && <span>{item.label}</span>}
          </NavLink>
        ))}
      </nav>

      <div className="sidebar-footer">
        {!collapsed && currentUser && (
          <div className="sidebar-user">
            <div className="avatar" style={{ background: currentUser.avatar_color }}>{initials(currentUser.name)}</div>
            <div className="sidebar-user-text">
              <span className="sidebar-user-name">{currentUser.name}</span>
              <span className="sidebar-user-role">{currentUser.title}</span>
            </div>
          </div>
        )}
        <button className="sidebar-collapse-btn" onClick={onToggle} title={collapsed ? "Expand" : "Collapse"}>
          {collapsed ? <ChevronsRight size={16} /> : <ChevronsLeft size={16} />}
        </button>
      </div>
    </aside>
  );
}
