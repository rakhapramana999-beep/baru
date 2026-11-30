import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  type ReactNode,
} from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/services/supabase";
import { getProfile, getRole } from "@/services/api";
import type { AppRole, Profile } from "@/types";

interface AuthState {
  user: User | null;
  session: Session | null;
  profile: Profile | null;
  role: AppRole;
  loading: boolean;
  error: string | null;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthState | undefined>(undefined);

const DEFAULT_STATE: AuthState = {
  user: null,
  session: null,
  profile: null,
  role: "reader",
  loading: true,
  error: null,
  refreshProfile: async () => {},
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>(DEFAULT_STATE);

  const loadProfile = useCallback(async (userId: string) => {
    try {
      const [profile, roleRow] = await Promise.all([
        getProfile(userId),
        getRole(userId),
      ]);
      setState((prev) => ({
        ...prev,
        profile,
        role: (roleRow?.role ?? "reader") as AppRole,
        loading: false,
      }));
    } catch (err) {
      console.error("Failed to load profile:", err);
      setState((prev) => ({
        ...prev,
        loading: false,
        error: err instanceof Error ? err.message : "Failed to load profile",
      }));
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    if (state.user) await loadProfile(state.user.id);
  }, [state.user, loadProfile]);

  useEffect(() => {
    let mounted = true;

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!mounted) return;
      if (session?.user) {
        setState((prev) => ({
          ...prev,
          user: session.user,
          session,
          loading: true,
        }));
        loadProfile(session.user.id);
      } else {
        setState({ ...DEFAULT_STATE, loading: false });
      }
    });

    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        if (!mounted) return;
        (async () => {
          if (session?.user) {
            setState((prev) => ({
              ...prev,
              user: session.user,
              session,
              loading: true,
              error: null,
            }));
            await loadProfile(session.user.id);
          } else {
            setState({ ...DEFAULT_STATE, loading: false });
          }
        })();
      }
    );

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, [loadProfile]);

  return (
    <AuthContext.Provider value={{ ...state, refreshProfile }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (ctx === undefined) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}

export function hasPermission(role: AppRole, permission: string): boolean {
  const permissions: Record<AppRole, readonly string[]> = {
    reader: ["story:read", "library:write", "progress:write", "comment:write", "report:write"],
    creator: [
      "story:read",
      "story:create",
      "story:own:update",
      "story:own:publish",
      "library:write",
      "progress:write",
      "comment:write",
      "report:write",
    ],
    moderator: ["story:read", "comment:moderate", "report:moderate", "story:moderate"],
    administrator: ["*"],
  };
  return (
    permissions[role].includes("*") || permissions[role].includes(permission)
  );
}
