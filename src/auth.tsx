import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { apiFetch, setToken, getToken, NetworkUnavailableError, setOfflineOwner } from "./api";
import { stopRideLocationTracking } from "./locationTracking";

interface User {
  id: number;
  name: string;
  email?: string;
  phone?: string | null;
  role: { name: string };
  must_change_password?: boolean;
  driver_profile?: {
    id: number;
    onboarding_status: string;
    tenant?: { name: string; slug: string };
    availability?: { weekday: number; start_time: string; end_time: string }[];
    documents?: { id: number; type: string; file_path: string; mime_type: string | null; verified_at: string | null; created_at: string }[];
    default_vehicle?: {
      id: number;
      label?: string | null;
      make?: string | null;
      model?: string | null;
      year?: number | null;
      color?: string | null;
      plate?: string | null;
    } | null;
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
  /** True when an agency/platform admin forced a password reset. */
  mustChangePassword: boolean;
  login: (email: string, password: string) => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const userRef = useRef<User | null>(null);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    (async () => {
      const token = await getToken();
      if (token) {
        try {
          const me = await apiFetch<{ user?: User } & User>("/auth/me");
          const currentUser = (me as any).user ?? me;
          setUser(currentUser);
          await setOfflineOwner(currentUser.id);
        } catch (error) {
          if (error instanceof NetworkUnavailableError) {
            setLoading(false);
            return;
          }
          await stopRideLocationTracking();
          await setToken(null);
        }
      }
      setLoading(false);
    })();
  }, []);

  // Sessions are valid only until local midnight; force re-authentication after the day changes.
  useEffect(() => {
    const expireIfNeeded = async () => {
      if (!userRef.current) return;
      const token = await getToken();
      if (token) return;
      await stopRideLocationTracking();
      await setToken(null);
      setUser(null);
    };

    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active") void expireIfNeeded();
    });
    const interval = setInterval(() => void expireIfNeeded(), 60000);
    void expireIfNeeded();
    return () => {
      subscription.remove();
      clearInterval(interval);
    };
  }, []);

  const login = async (email: string, password: string) => {
    const res = await apiFetch<{ user: User; token: string; must_change_password?: boolean }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    await setToken(res.token);
    await setOfflineOwner(res.user.id);
    setUser({ ...res.user, must_change_password: res.must_change_password ?? res.user.must_change_password ?? false });
  };

  /**
   * Complete a forced password reset. The server blocks every other endpoint
   * with 423 until this succeeds, so the app shows the change screen instead
   * of the tabs while `must_change_password` is true.
   */
  const changePassword = async (currentPassword: string, newPassword: string) => {
    await apiFetch("/auth/change-password", {
      method: "POST",
      body: JSON.stringify({
        current_password: currentPassword,
        password: newPassword,
        password_confirmation: newPassword,
      }),
    });
    setUser((current) => (current ? { ...current, must_change_password: false } : current));
  };

  const logout = async () => {
    try { await apiFetch("/auth/logout", { method: "POST" }); } catch {}
    await stopRideLocationTracking();
    await setToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, mustChangePassword: user?.must_change_password === true, login, changePassword, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
