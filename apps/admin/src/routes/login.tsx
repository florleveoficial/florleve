import { useState } from "react";
import { createFileRoute, Navigate, useSearch } from "@tanstack/react-router";
import { toast } from "sonner";
import { supabase } from "@florleve/shared/integrations/supabase/client";
import { useAuth } from "@florleve/shared/lib/auth";
import { Button } from "@florleve/shared/components/ui/button";
import { Input } from "@florleve/shared/components/ui/input";
import { Label } from "@florleve/shared/components/ui/label";

export const Route = createFileRoute("/login")({
  ssr: false,
  component: AdminLoginPage,
});

/**
 * Valida o parâmetro `redirect` para evitar open redirect.
 * Aceita SOMENTE caminhos internos do Admin:
 *  - deve começar com "/"
 *  - não pode começar com "//" (protocol-relative)
 *  - não pode conter ":" (protocolo externo, ex. https:, javascript:, data:)
 *  - não pode conter "\" (barra invertida usada em bypass de navegador)
 *  - não pode conter "@" (userinfo em URL)
 * Se inválido, retorna "/" como fallback.
 */
function safeRedirect(raw?: string): string {
  if (!raw) return "/";
  const value = raw.trim();
  if (!value.startsWith("/")) return "/";
  if (value.startsWith("//")) return "/";
  if (value.includes(":")) return "/";
  if (value.includes("\\")) return "/";
  if (value.includes("@")) return "/";
  return value;
}

function AdminLoginPage() {
  const search = useSearch({ strict: false }) as Record<string, unknown>;
  const redirect = typeof search["redirect"] === "string" ? search["redirect"] : undefined;
  const { user, loading, isAdmin } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  const target = safeRedirect(redirect);

  // Sessão válida de admin: redireciona para o destino seguro.
  if (!loading && user && isAdmin) {
    return <Navigate to={target} replace />;
  }

  const signIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    setBusy(false);
    if (error) {
      toast.error("E-mail ou senha inválidos.");
      return;
    }
    // Após o login, o AuthProvider atualiza `user`/`isAdmin` via
    // onAuthStateChange; o bloco acima redireciona para o destino seguro.
  };

  // Enquanto a sessão carrega, não renderiza nada (evita flash de conteúdo).
  if (loading) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#F7F5F9]">
        <div className="w-full max-w-sm space-y-3 p-6">
          <div className="h-8 animate-pulse rounded-lg bg-[#E9E1F1]" />
          <div className="h-24 animate-pulse rounded-xl bg-white" />
        </div>
      </div>
    );
  }

  // Sessão válida mas usuário NÃO é admin: bloqueia o acesso.
  if (user && !isAdmin) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#F7F5F9] px-4">
        <div className="w-full max-w-md rounded-2xl border border-[#ECE7F2] bg-white p-8 text-center">
          <div className="mx-auto grid size-12 place-items-center rounded-full bg-red-50 text-red-600">
            <span className="text-xl font-semibold">!</span>
          </div>
          <h1 className="mt-4 text-lg font-semibold text-[#1D1921]">Acesso restrito</h1>
          <p className="mt-2 text-sm text-[#6D7280]">
            Esta área é exclusiva da administração da loja.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="grid min-h-screen place-items-center bg-[#F7F5F9] px-4">
      <div className="w-full max-w-md rounded-3xl border border-[#ECE7F2] bg-white p-6 sm:p-8">
        <div className="mb-6 flex items-center gap-3">
          <div className="grid size-10 place-items-center rounded-xl bg-[#F3E8FF] text-[#6D28D9] shadow-sm">
            <span className="text-sm font-semibold">FL</span>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#7D728A]">
              Flor Leve
            </p>
            <p className="text-sm font-semibold text-[#1D1921]">Admin</p>
          </div>
        </div>

        <h1 className="font-display text-2xl text-[#1D1921]">Entrar</h1>
        <p className="mt-2 text-sm text-[#6D7280]">
          Acesse o painel administrativo da Flor Leve.
        </p>

        <form onSubmit={signIn} className="mt-6 space-y-4">
          <div className="space-y-2">
            <Label htmlFor="admin-login-email">E-mail</Label>
            <Input
              id="admin-login-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="voce@email.com"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="admin-login-password">Senha</Label>
            <Input
              id="admin-login-password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
            />
          </div>
          <Button type="submit" className="w-full rounded-full" disabled={busy}>
            Entrar
          </Button>
        </form>
      </div>
    </div>
  );
}