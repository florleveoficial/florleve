import { useMemo, useState } from "react";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AdminLayout, PageHeader } from "@/components/admin/AdminLayout";
import { Button } from "@florleve/shared/components/ui/button";
import { Input } from "@florleve/shared/components/ui/input";
import { Label } from "@florleve/shared/components/ui/label";
import { useAuth } from "@florleve/shared/lib/auth";
import { DROPSHIPPING_ENABLED } from "@florleve/shared/lib/features";
import { formatPrice } from "@florleve/shared/lib/catalog";
import { getPriceRules, simulatePrice, type PriceRule } from "@/lib/suppliers";
import { supabase } from "@florleve/shared/integrations/supabase/client";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

export const Route = createFileRoute("/admin/precificacao")({
  ssr: false,
  beforeLoad: () => {
    if (!DROPSHIPPING_ENABLED) throw redirect({ to: "/admin" });
  },
  loader: async () => ({ rules: await getPriceRules() }),
  head: () => ({ meta: [{ title: "Precificação — Flor Leve Admin" }] }),
  component: PricingPage,
});

const emptyRule = {
  name: "",
  min_cost: "0",
  max_cost: "",
  multiplier: "2",
  rounding: "none" as PriceRule["rounding"],
  min_price: "",
  min_margin_percent: "",
  active: true,
};

function PricingPage() {
  const initial = Route.useLoaderData();
  const { isAdmin } = useAuth();
  const [rules, setRules] = useState<PriceRule[]>(initial.rules);
  const [form, setForm] = useState<(typeof emptyRule & { id?: string }) | null>(null);
  const [cost, setCost] = useState("50");
  const [busy, setBusy] = useState(false);

  const simulation = useMemo(
    () => simulatePrice(Number(String(cost).replace(",", ".")) || 0, rules),
    [cost, rules],
  );

  if (!isAdmin) {
    return (
      <AdminLayout>
        <div className="rounded-xl border border-[#FECACA] bg-white p-8 text-center">
          <h1 className="text-lg font-semibold text-[#991B1B]">Acesso restrito</h1>
          <p className="mt-2 text-sm text-[#6B7280]">
            Somente administradores podem gerenciar precificação.
          </p>
        </div>
      </AdminLayout>
    );
  }

  async function save() {
    if (!form || !form.name.trim()) {
      toast.error("Informe o nome da regra.");
      return;
    }
    const payload = {
      name: form.name.trim(),
      min_cost: Number(String(form.min_cost).replace(",", ".")) || 0,
      max_cost: form.max_cost.trim() ? Number(String(form.max_cost).replace(",", ".")) : null,
      multiplier: Number(String(form.multiplier).replace(",", ".")) || 2,
      rounding: form.rounding,
      min_price: form.min_price.trim() ? Number(String(form.min_price).replace(",", ".")) : null,
      min_margin_percent: form.min_margin_percent.trim()
        ? Number(String(form.min_margin_percent).replace(",", "."))
        : null,
      active: form.active,
    };
    setBusy(true);
    try {
      if (form.id) {
        const { error } = await db.from("price_rules").update(payload).eq("id", form.id);
        if (error) throw error;
        setRules((current) =>
          current.map((rule) => (rule.id === form.id ? { ...rule, ...payload } : rule)),
        );
      } else {
        const { data, error } = await db.from("price_rules").insert(payload).select("*").single();
        if (error) throw error;
        setRules((current) => [...current, data as PriceRule]);
      }
      setForm(null);
      toast.success("Regra salva.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível salvar.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    if (!window.confirm("Excluir esta regra de preço?")) return;
    try {
      const { error } = await db.from("price_rules").delete().eq("id", id);
      if (error) throw error;
      setRules((current) => current.filter((rule) => rule.id !== id));
      toast.success("Regra excluída.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível excluir.");
    }
  }

  return (
    <AdminLayout>
      <PageHeader
        title="Precificação"
        description="Regras automáticas de markup por faixa de custo."
        action={
          <Button onClick={() => setForm({ ...emptyRule })}>
            <Plus className="size-4" /> Nova regra
          </Button>
        }
      />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-3">
          {rules.map((rule) => (
            <article
              key={rule.id}
              className="rounded-xl border border-[#ECE7F2] bg-white p-4 shadow-sm"
            >
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-semibold text-[#1D1921]">{rule.name}</h2>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    rule.active ? "bg-[#ECFDF5] text-[#047857]" : "bg-[#F3F4F6] text-[#6B7280]"
                  }`}
                >
                  {rule.active ? "Ativa" : "Inativa"}
                </span>
                <span className="ml-auto flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setForm({
                        id: rule.id,
                        name: rule.name,
                        min_cost: String(rule.min_cost),
                        max_cost: rule.max_cost == null ? "" : String(rule.max_cost),
                        multiplier: String(rule.multiplier),
                        rounding: rule.rounding,
                        min_price: rule.min_price == null ? "" : String(rule.min_price),
                        min_margin_percent:
                          rule.min_margin_percent == null ? "" : String(rule.min_margin_percent),
                        active: rule.active,
                      })
                    }
                  >
                    <Pencil className="size-3.5" /> Editar
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-red-600"
                    onClick={() => void remove(rule.id)}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </span>
              </div>
              <p className="mt-1 text-sm text-[#6D7280]">
                Custo {formatPrice(Number(rule.min_cost))} –{" "}
                {rule.max_cost == null ? "acima" : formatPrice(Number(rule.max_cost))} · ×
                {Number(rule.multiplier)} ·{" "}
                {rule.rounding === "to_90"
                  ? "termina em ,90"
                  : rule.rounding === "to_99"
                    ? "termina em ,99"
                    : "sem arredondamento"}
              </p>
            </article>
          ))}
          {rules.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[#E3DCEB] bg-white p-8 text-center text-sm text-[#6D7280]">
              Nenhuma regra cadastrada.
            </p>
          ) : null}
          {form ? (
            <div className="rounded-xl border border-[#ECE7F2] bg-white p-5">
              <h2 className="font-semibold">{form.id ? "Editar regra" : "Nova regra"}</h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <Label>Nome</Label>
                  <Input
                    value={form.name}
                    onChange={(event) => setForm({ ...form, name: event.target.value })}
                    className="mt-2"
                    placeholder="Ex.: Faixa até R$ 30"
                  />
                </div>
                <div>
                  <Label>Custo mínimo</Label>
                  <Input
                    value={form.min_cost}
                    onChange={(event) => setForm({ ...form, min_cost: event.target.value })}
                    className="mt-2"
                    inputMode="decimal"
                  />
                </div>
                <div>
                  <Label>Custo máximo (vazio = sem teto)</Label>
                  <Input
                    value={form.max_cost}
                    onChange={(event) => setForm({ ...form, max_cost: event.target.value })}
                    className="mt-2"
                    inputMode="decimal"
                  />
                </div>
                <div>
                  <Label>Multiplicador</Label>
                  <Input
                    value={form.multiplier}
                    onChange={(event) => setForm({ ...form, multiplier: event.target.value })}
                    className="mt-2"
                    inputMode="decimal"
                  />
                </div>
                <div>
                  <Label>Arredondamento</Label>
                  <select
                    value={form.rounding}
                    onChange={(event) =>
                      setForm({ ...form, rounding: event.target.value as PriceRule["rounding"] })
                    }
                    className="mt-2 flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  >
                    <option value="none">Sem arredondamento</option>
                    <option value="to_90">Terminar em ,90</option>
                    <option value="to_99">Terminar em ,99</option>
                  </select>
                </div>
                <div>
                  <Label>Preço mínimo (opcional)</Label>
                  <Input
                    value={form.min_price}
                    onChange={(event) => setForm({ ...form, min_price: event.target.value })}
                    className="mt-2"
                    inputMode="decimal"
                  />
                </div>
                <div>
                  <Label>Margem mínima % (opcional)</Label>
                  <Input
                    value={form.min_margin_percent}
                    onChange={(event) =>
                      setForm({ ...form, min_margin_percent: event.target.value })
                    }
                    className="mt-2"
                    inputMode="decimal"
                  />
                </div>
                <label className="flex items-center gap-2 text-sm sm:col-span-2">
                  <input
                    type="checkbox"
                    checked={form.active}
                    onChange={(event) => setForm({ ...form, active: event.target.checked })}
                    className="size-4 accent-[#7C3AED]"
                  />
                  Regra ativa
                </label>
              </div>
              <div className="mt-4 flex gap-2">
                <Button onClick={() => void save()} disabled={busy}>
                  {busy ? "Salvando..." : "Salvar regra"}
                </Button>
                <Button variant="outline" onClick={() => setForm(null)}>
                  Cancelar
                </Button>
              </div>
            </div>
          ) : null}
        </div>
        <aside className="h-fit rounded-xl border border-[#ECE7F2] bg-white p-5">
          <h2 className="font-semibold">Simulador</h2>
          <div className="mt-3">
            <Label>Custo do produto</Label>
            <Input
              value={cost}
              onChange={(event) => setCost(event.target.value)}
              className="mt-2"
              inputMode="decimal"
            />
          </div>
          <dl className="mt-4 space-y-2 text-sm">
            <div className="flex justify-between">
              <dt className="text-[#6D7280]">Regra</dt>
              <dd className="font-medium">{simulation.rule?.name ?? "Padrão (×2)"}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#6D7280]">Preço sugerido</dt>
              <dd className="font-bold">{formatPrice(simulation.finalPrice)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#6D7280]">Lucro</dt>
              <dd>{formatPrice(simulation.profit)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#6D7280]">Margem</dt>
              <dd>{simulation.marginPercent.toFixed(2).replace(".", ",")}%</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#6D7280]">Markup</dt>
              <dd>×{simulation.markup.toFixed(2).replace(".", ",")}</dd>
            </div>
          </dl>
          {simulation.belowMinMargin ? (
            <p className="mt-3 rounded-lg bg-[#FEF2F2] p-2 text-xs font-medium text-[#B91C1C]">
              Alerta: preço abaixo da margem mínima configurada.
            </p>
          ) : null}
        </aside>
      </div>
    </AdminLayout>
  );
}
