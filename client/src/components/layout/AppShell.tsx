import { useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";

export function AppShell() {
  const [collapsed, setCollapsed] = useState(false);
  const location = useLocation();
  const fullBleed = location.pathname === "/map";

  return (
    <div className={`app-shell ${collapsed ? "collapsed" : ""}`}>
      <Sidebar collapsed={collapsed} onToggle={() => setCollapsed((v) => !v)} />
      <div className="app-main">
        <Topbar />
        <main className={`app-content ${fullBleed ? "full-bleed" : ""}`}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
