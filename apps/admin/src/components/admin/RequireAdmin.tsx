import { useEffect, useState, type ReactNode } from "react";
import { useRouterState } from "@tanstack/react-router";
import { ShieldAlert } from "lucide-react";
import { supabase } from "@florleve/shared/integrations/supabase/client";
import { useAuth } from "@florleve/shared/lib/auth";

// O painel admin possui sua própria tela de login (/login) no MESMO origin,
// usando o MESMO Supabase Auth. Usuários sem sessão são enviados para
// /login?redirect=<rota> (interno), nunca para a loja.

// Guarda visual/roteamento de /admin/* (ponto único: usado pelo AdminLayout,
// que envolve todas as páginas administrativas).
// A segurança real continua no backend/RLS; aqui só UX: nada do painel
// renderiza antes de sessão válida + e-mail admin (mesma regra do projeto).
// Reutiliza o AuthProvider existente (sem novo listener: ele já observa
// onAuthStateChange, então logout/expiração reagem sozinhos).
export function RequireAdmin({ children }: { children: ReactNode }) {
  const { user, loading, isAdmin, signOut } = useAuth();
  const location = useRouterState({ select: (state) => state.location });
  const [serverOk, setServerOk] = useState(false);

  // Revalida o usuário no servidor a cada montagem (rejeita sessão inválida;
  // cobre também voltar pelo botão do navegador com sessão morta).
  useEffect(() => {
    let cancelled = false;
    if (loading || !user) {
      setServerOk(false);
      return;
    }
    setServerOk(false);
    void supabase.auth
      .getUser()
      .then(({ error }) => {
        if (cancelled) return;
        if (error) {
          void signOut();
        } else {
          setServerOk(true);
        }
      })
      .catch(() => {
        if (!cancelled) void signOut();
      });
    return () => {
      cancelled = true;
    };
  }, [loading, user, signOut]);

  if (loading || (user && !serverOk)) {
    return (
      <div
        className="grid min-h-screen place-items-center bg-[#F7F5F9]"
        aria-label="Carregando painel"
      >
        <div className="w-full max-w-sm space-y-3 p-6">
          <div className="h-8 animate-pulse rounded-lg bg-[#E9E1F1]" />
          <div className="h-24 animate-pulse rounded-xl bg-white" />
          <div className="h-24 animate-pulse rounded-xl bg-white" />
        </div>
      </div>
    );
  }

  if (!user) {
    const redirect = `${location.pathname}${location.searchStr ?? ""}`;
    const target = `/login?redirect=${encodeURIComponent(redirect)}`;
    if (typeof window !== "undefined") {
      window.location.replace(target);
    }
    return null;
  }

  if (!isAdmin) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#F7F5F9] px-4">
        <div className="w-full max-w-md rounded-2xl border border-[#ECE7F2] bg-white p-8 text-center">
          <div className="mx-auto grid size-12 place-items-center rounded-full bg-red-50 text-red-600">
            <ShieldAlert className="size-6" />
          </div>
          <h1 className="mt-4 text-lg font-semibold text-[#1D1921]">Acesso restrito</h1>
          <p className="mt-2 text-sm text-[#6D7280]">
            Esta área é exclusiva da administração da loja.
          </p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
