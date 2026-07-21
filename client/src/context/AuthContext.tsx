import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { AdminApi } from "../api/resources";
import type { UserRow } from "../types";

interface AuthCtx {
  users: UserRow[];
  currentUser: UserRow | null;
  setCurrentUserId: (id: string) => void;
  loading: boolean;
  roleName: string | null;
}

const AuthContext = createContext<AuthCtx | null>(null);
const STORAGE_KEY = "cmp.currentUserId";

const ROLE_PRIORITY = ["role-extension-agent", "role-woreda-agronomist", "role-bureau-analyst", "role-administrator"];

export function AuthProvider({ children }: { children: ReactNode }) {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [currentUserId, setCurrentUserIdState] = useState<string | null>(() => localStorage.getItem(STORAGE_KEY));
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    AdminApi.users()
      .then((res) => {
        setUsers(res.items);
        const stored = localStorage.getItem(STORAGE_KEY);
        if (!stored || !res.items.some((u) => u.id === stored)) {
          const preferred = ROLE_PRIORITY.map((r) => res.items.find((u) => u.role_id === r)).find(Boolean);
          if (preferred) setCurrentUserIdState(preferred.id);
        }
      })
      .catch(() => void 0)
      .finally(() => setLoading(false));
  }, []);

  const setCurrentUserId = (id: string) => {
    setCurrentUserIdState(id);
    localStorage.setItem(STORAGE_KEY, id);
  };

  const currentUser = useMemo(() => users.find((u) => u.id === currentUserId) ?? null, [users, currentUserId]);

  return (
    <AuthContext.Provider value={{ users, currentUser, setCurrentUserId, loading, roleName: currentUser?.role_id ?? null }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthCtx {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
