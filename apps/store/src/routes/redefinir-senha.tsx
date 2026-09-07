import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { supabase } from "@florleve/shared/integrations/supabase/client";
import { Button } from "@florleve/shared/components/ui/button";
import { Input } from "@florleve/shared/components/ui/input";
import { Label } from "@florleve/shared/components/ui/label";

export const Route = createFileRoute("/redefinir-senha")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Redefinir senha — Flor Leve" },
      { name: "description", content: "Crie uma nova senha para a sua conta Flor Leve." },
      { property: "og:title", content: "Redefinir senha — Flor Leve" },
      {
        property: "og:description",
        content: "Defina uma nova senha de acesso à sua conta Flor Leve.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8) {
      toast.error("A senha precisa ter ao menos 8 caracteres.");
      return;
    }
    if (password !== confirm) {
      toast.error("As senhas não conferem.");
      return;
    }
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Senha atualizada!");
    void navigate({ to: "/conta" });
  };

  return (
    <div className="container-page py-12">
      <div className="mx-auto max-w-md rounded-3xl border border-border bg-card p-6 sm:p-8">
        <h1 className="font-display text-2xl">Criar nova senha</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Digite a nova senha da sua conta Flor Leve.
        </p>
        <form onSubmit={submit} className="mt-6 space-y-4">
          <div className="space-y-2">
            <Label htmlFor="reset-pass">Nova senha</Label>
            <Input
              id="reset-pass"
              type="password"
              autoComplete="new-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="reset-pass2">Confirmar nova senha</Label>
            <Input
              id="reset-pass2"
              type="password"
              autoComplete="new-password"
              required
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          </div>
          <Button type="submit" className="w-full rounded-full" disabled={busy}>
            Salvar nova senha
          </Button>
        </form>
      </div>
    </div>
  );
}
