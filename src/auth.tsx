import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import {
  apiFetch, setToken, getToken, NetworkUnavailableError, setOfflineOwner, setSafetyGateListener,
} from "./api";
import { stopRideLocationTracking } from "./locationTracking";
import { EMPTY_SAFETY_STATUS, UNRESTRICTED_SAFETY_STATUS, type SafetyStatus } from "./safety";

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
  /** Daily pre-trip safety check state; blocks dispatch while blocked is true. */
  safetyStatus: SafetyStatus;
  safetyLoading: boolean;
  refreshSafetyStatus: () => Promise<SafetyStatus>;
  login: (email: string, password: string) => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function statusFromLogin(body: any, user: User): SafetyStatus {
  if (user.role?.name !== "driver") return UNRESTRICTED_SAFETY_STATUS;
  if (body?.safety_status) return body.safety_status as SafetyStatus;
  return EMPTY_SAFETY_STATUS;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [safetyStatus, setSafetyStatus] = useState<SafetyStatus>(EMPTY_SAFETY_STATUS);
  const [safetyLoading, setSafetyLoading] = useState(false);
  const userRef = useRef<User | null>(null);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const refreshSafetyStatus = useCallback(async (): Promise<SafetyStatus> => {
    const current = userRef.current;
    if (!current || current.role?.name !== "driver") {
      setSafetyStatus(UNRESTRICTED_SAFETY_STATUS);
      return UNRESTRICTED_SAFETY_STATUS;
    }
    setSafetyLoading(true);
    try {
      const status = await apiFetch<SafetyStatus>("/driver/safety-status");
      setSafetyStatus(status);
      return status;
    } catch {
      // Fail closed if the status cannot be determined.
      const blocked = { ...EMPTY_SAFETY_STATUS };
      setSafetyStatus(blocked);
      return blocked;
    } finally {
      setSafetyLoading(false);
    }
  }, []);

  useEffect(() => {
    setSafetyGateListener(() => { void refreshSafetyStatus(); });
    return () => setSafetyGateListener(null);
  }, [refreshSafetyStatus]);

  useEffect(() => {
    (async () => {
      const token = await getToken();
      if (token) {
        try {
          const me = await apiFetch<{ user?: User; safety_status?: SafetyStatus } & User>("/auth/me");
          const currentUser = (me as any).user ?? me;
          setUser(currentUser);
          await setOfflineOwner(currentUser.id);
          setSafetyStatus((me as any).safety_status ?? statusFromLogin(me, currentUser));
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
      if (!token) {
        await stopRideLocationTracking();
        await setToken(null);
        setSafetyStatus(EMPTY_SAFETY_STATUS);
        setUser(null);
        return;
      }
      void refreshSafetyStatus();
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
  }, [refreshSafetyStatus]);

  const login = async (email: string, password: string) => {
    const res = await apiFetch<any>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    await setToken(res.token);
    await setOfflineOwner(res.user.id);
    setUser({ ...res.user, must_change_password: res.must_change_password ?? res.user.must_change_password ?? false });
    setSafetyStatus(statusFromLogin(res, res.user));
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
    setSafetyStatus(EMPTY_SAFETY_STATUS);
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{
      user, loading, mustChangePassword: user?.must_change_password === true,
      safetyStatus, safetyLoading, refreshSafetyStatus, login, changePassword, logout,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
