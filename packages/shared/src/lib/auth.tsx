import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "../integrations/supabase/client";

export const ADMIN_EMAIL = (
  (import.meta.env["VITE_ADMIN_EMAIL"] ?? "florleveoficial@gmail.com") as string
)
  .trim()
  .toLowerCase();

export function isAdminEmail(email?: string | null) {
  return !!email && email.trim().toLowerCase() === ADMIN_EMAIL;
}

export type Profile = {
  id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
};

type AuthContextValue = {
  user: User | null;
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  displayName: string;
  isAdmin: boolean;
  adminEmail: string;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setLoading(false);
    });

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });

    return () => sub.subscription.unsubscribe();
  }, []);

  const userId = session?.user?.id ?? null;

  const loadProfile = async (id: string | null) => {
    if (!id) {
      setProfile(null);
      return;
    }
    const { data } = await supabase
      .from("profiles")
      .select("id, first_name, last_name, email, phone")
      .eq("id", id)
      .maybeSingle();
    setProfile((data as Profile) ?? null);
  };

  useEffect(() => {
    void loadProfile(userId);
  }, [userId]);

  const user = session?.user ?? null;

  const displayName = useMemo(() => {
    const meta = (user?.user_metadata ?? {}) as Record<string, unknown>;
    const first =
      profile?.first_name ||
      (typeof meta["first_name"] === "string" ? (meta["first_name"] as string) : "") ||
      (typeof meta["full_name"] === "string" ? (meta["full_name"] as string).split(" ")[0] : "") ||
      (typeof meta["name"] === "string" ? (meta["name"] as string).split(" ")[0] : "");
    return first || user?.email?.split("@")[0] || "cliente";
  }, [profile, user]);

  const isAdmin = isAdminEmail(user?.email ?? null);

  const value: AuthContextValue = {
    user,
    session,
    profile,
    loading,
    displayName,
    isAdmin,
    adminEmail: ADMIN_EMAIL,
    refreshProfile: () => loadProfile(userId),
    signOut: async () => {
      await supabase.auth.signOut();
      setProfile(null);
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth deve ser usado dentro de AuthProvider");
  return ctx;
}
