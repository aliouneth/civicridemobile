import React, { createContext, useContext, useEffect, useState } from "react";
import { apiFetch, setToken, getToken } from "./api";

interface User {
  id: number;
  name: string;
  email?: string;
  phone?: string | null;
  role: { name: string };
  driver_profile?: {
    id: number;
    onboarding_status: string;
    tenant?: { name: string; slug: string };
    availability?: { weekday: number; start_time: string; end_time: string }[];
    documents?: { id: number; type: string; file_path: string; mime_type: string | null; verified_at: string | null; created_at: string }[];
    home_address?: string | null;
    home_lat?: number | null;
    home_lng?: number | null;
    license_number?: string;
    license_expiry?: string;
    vehicle_make?: string;
    vehicle_model?: string;
    vehicle_year?: number;
    vehicle_color?: string;
    vehicle_plate?: string;
  } | null;
  tenant?: { name: string; slug: string };
}

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const token = await getToken();
      if (token) {
        try {
          const me = await apiFetch<{ user?: User } & User>("/auth/me");
          setUser((me as any).user ?? me);
        } catch {
          await setToken(null);
        }
      }
      setLoading(false);
    })();
  }, []);

  const login = async (email: string, password: string) => {
    const res = await apiFetch<{ user: User; token: string }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    await setToken(res.token);
    setUser(res.user);
  };

  const logout = async () => {
    try { await apiFetch("/auth/logout", { method: "POST" }); } catch {}
    await setToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
