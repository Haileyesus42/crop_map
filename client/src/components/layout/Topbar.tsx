import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Search, Sun, Moon, Users } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { useTheme } from "../../context/ThemeContext";
import "./Topbar.css";

export function Topbar() {
  const { users, currentUser, setCurrentUserId } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [query, setQuery] = useState("");

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim()) navigate(`/fields?search=${encodeURIComponent(query.trim())}`);
  };

  return (
    <header className="topbar">
      <form className="topbar-search search-box" onSubmit={submitSearch}>
        <Search size={15} />
        <input
          className="input" placeholder="Search by field ID, farmer name, parcel number, plus code…"
          value={query} onChange={(e) => setQuery(e.target.value)}
        />
      </form>

      <div className="topbar-actions">
        <div className="persona-select" title="Switch persona (no real auth — demo only)">
          <Users size={14} />
          <select value={currentUser?.id ?? ""} onChange={(e) => setCurrentUserId(e.target.value)}>
            {users.map((u) => (
              <option key={u.id} value={u.id}>{u.name} — {u.title}</option>
            ))}
          </select>
        </div>
        <button className="theme-toggle-btn" onClick={toggleTheme} title="Toggle theme">
          {theme === "light" ? <Moon size={15} /> : <Sun size={15} />}
        </button>
      </div>
    </header>
  );
}
