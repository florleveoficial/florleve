import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Pencil, Plus, Power, Tag, Ticket, TicketCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AdminLayout, EmptyState, PageHeader, StatCard } from "@/components/admin/AdminLayout";
import { Button } from "@florleve/shared/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@florleve/shared/components/ui/dialog";
import { Input } from "@florleve/shared/components/ui/input";
import { Label } from "@florleve/shared/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@florleve/shared/components/ui/select";
import { Switch } from "@florleve/shared/components/ui/switch";
import {
  couponFromRow,
  createCoupon,
  deleteCoupon,
  emptyCouponForm,
  getAdminCoupons,
  normalizeCouponCodeLocal,
  setCouponActive,
  updateCoupon,
  validateCouponForm,
  type Coupon,
  type CouponFormData,
} from "@florleve/shared/lib/coupons-db";
import { getErrorMessage, logUnknownError } from "@florleve/shared/lib/utils";
import { formatPrice } from "@florleve/shared/lib/catalog";
import { cn } from "@florleve/shared/lib/utils";

export const Route = createFileRoute("/admin/cupons")({
  ssr: false,
  loader: async () => getAdminCoupons(),
  head: () => ({
    meta: [
      { title: "Cupons — Flor Leve Admin" },
      { name: "description", content: "Cupons de desconto da Flor Leve." },
    ],
  }),
  component: CouponsPage,
});

function formatCouponValue(coupon: Coupon): string {
  return coupon.type === "percentual"
    ? `${Number(coupon.value)}%`
    : formatPrice(Number(coupon.value));
}

function formatValidity(coupon: Coupon): string {
  const fmt = (iso: string) =>
    new Date(iso).toLocaleDateString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  if (coupon.starts_at && coupon.expires_at)
    return `${fmt(coupon.starts_at)} → ${fmt(coupon.expires_at)}`;
  if (coupon.starts_at) return `A partir de ${fmt(coupon.starts_at)}`;
  if (coupon.expires_at) return `Até ${fmt(coupon.expires_at)}`;
  return "Sem validade definida";
}

function CouponsPage() {
  const initial = Route.useLoaderData();
  const [rows, setRows] = useState<Coupon[]>(initial);
  const [isOpen, setIsOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<CouponFormData>(emptyCouponForm());
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<Coupon | null>(null);

  const stats = useMemo(() => {
    const active = rows.filter((c) => c.active).length;
    const totalUses = rows.reduce((sum, c) => sum + (Number(c.usage_count) || 0), 0);
    return { total: rows.length, active, totalUses };
  }, [rows]);

  const refresh = async () => setRows(await getAdminCoupons());

  const set = <K extends keyof CouponFormData>(key: K, value: CouponFormData[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyCouponForm());
    setIsOpen(true);
  };

  const openEdit = (coupon: Coupon) => {
    setEditingId(coupon.id);
    setForm(couponFromRow(coupon));
    setIsOpen(true);
  };

  const handleSave = async () => {
    const normalized: CouponFormData = { ...form, code: normalizeCouponCodeLocal(form.code) };
    const validation = validateCouponForm(normalized);
    if (validation) {
      toast.error(validation);
      return;
    }
    setSaving(true);
    try {
      if (editingId) {
        await updateCoupon(editingId, normalized);
        toast.success("Cupom atualizado com sucesso.");
      } else {
        await createCoupon(normalized);
        toast.success("Cupom criado com sucesso.");
      }
      await refresh();
      setIsOpen(false);
    } catch (error) {
      logUnknownError("coupon-save", error);
      toast.error(getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (coupon: Coupon) => {
    try {
      await setCouponActive(coupon.id, !coupon.active);
      await refresh();
      toast.success(coupon.active ? "Cupom desativado." : "Cupom ativado.");
    } catch (error) {
      logUnknownError("coupon-toggle", error);
      toast.error(getErrorMessage(error));
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    try {
      await deleteCoupon(confirmDelete.id);
      await refresh();
      toast.success("Cupom excluído.");
    } catch (error) {
      logUnknownError("coupon-delete", error);
      toast.error(getErrorMessage(error));
    } finally {
      setConfirmDelete(null);
    }
  };

  return (
    <AdminLayout>
      <PageHeader
        title="Cupons"
        description="Crie e gerencie cupons de desconto aplicados de verdade no checkout e no Mercado Pago."
        action={
          <Button type="button" onClick={openCreate}>
            <Plus className="size-4" />
            Novo cupom
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard
          title="Cupons cadastrados"
          value={String(stats.total)}
          hint="Total de códigos criados"
          icon={Ticket}
        />
        <StatCard
          title="Cupons ativos"
          value={String(stats.active)}
          hint="Aceitos no checkout agora"
          icon={TicketCheck}
        />
        <StatCard
          title="Utilizações confirmadas"
          value={String(stats.totalUses)}
          hint="Somente pagamentos aprovados"
          icon={Tag}
        />
      </div>

      {rows.length === 0 ? (
        <div className="mt-4">
          <EmptyState
            icon={Tag}
            title="Nenhum cupom cadastrado ainda."
            description="Clique em Novo cupom para criar códigos como BEMVINDO10 (10%) ou PROMO20 (R$ 20)."
            action={
              <Button type="button" onClick={openCreate}>
                <Plus className="size-4" />
                Criar cupom
              </Button>
            }
          />
        </div>
      ) : (
        <>
          {/* Desktop table */}
          <div className="mt-4 hidden overflow-x-auto rounded-xl border border-[#ECE7F2] bg-white lg:block">
            <table className="w-full min-w-[880px] text-left text-sm">
              <thead>
                <tr className="border-b border-[#ECE7F2] text-xs uppercase tracking-wide text-[#7D728A]">
                  <th className="px-4 py-3">Código</th>
                  <th className="px-4 py-3">Desconto</th>
                  <th className="px-4 py-3">Compra mín.</th>
                  <th className="px-4 py-3">Validade</th>
                  <th className="px-4 py-3">Usos</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((coupon) => (
                  <tr key={coupon.id} className="border-b border-[#F3EFF7] last:border-0">
                    <td className="px-4 py-3">
                      <span className="inline-block rounded-md bg-[#F4EFFA] px-2 py-1 font-mono text-xs font-bold text-primary">
                        {coupon.code}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-semibold text-[#1D1921]">
                      {formatCouponValue(coupon)}
                      <span className="block text-xs font-normal text-[#7D728A]">
                        {coupon.type === "percentual" ? "Percentual" : "Valor fixo"}
                        {coupon.type === "percentual" && coupon.max_discount != null
                          ? ` · máx. ${formatPrice(Number(coupon.max_discount))}`
                          : ""}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[#4B4656]">
                      {Number(coupon.min_purchase) > 0
                        ? formatPrice(Number(coupon.min_purchase))
                        : "—"}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#4B4656]">{formatValidity(coupon)}</td>
                    <td className="px-4 py-3 text-[#4B4656]">
                      <span className="font-semibold text-[#1D1921]">{coupon.usage_count}</span>
                      <span className="text-xs">
                        {" "}
                        / {coupon.usage_limit_total != null ? coupon.usage_limit_total : "∞"}
                      </span>
                      {coupon.usage_limit_per_customer != null ? (
                        <span className="block text-xs text-[#7D728A]">
                          {coupon.usage_limit_per_customer} por cliente
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={cn(
                          "inline-block rounded-full px-2.5 py-1 text-xs font-semibold",
                          coupon.active
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-[#F3EFF7] text-[#7D728A]",
                        )}
                      >
                        {coupon.active ? "Ativo" : "Inativo"}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1">
                        <button
                          type="button"
                          aria-label={`Editar ${coupon.code}`}
                          onClick={() => openEdit(coupon)}
                          className="grid size-8 place-items-center rounded-full text-muted-foreground hover:bg-[#F4EFFA] hover:text-primary"
                        >
                          <Pencil className="size-4" />
                        </button>
                        <button
                          type="button"
                          aria-label={`${coupon.active ? "Desativar" : "Ativar"} ${coupon.code}`}
                          onClick={() => void handleToggle(coupon)}
                          className="grid size-8 place-items-center rounded-full text-muted-foreground hover:bg-[#F4EFFA] hover:text-primary"
                        >
                          <Power className="size-4" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Excluir ${coupon.code}`}
                          onClick={() => setConfirmDelete(coupon)}
                          className="grid size-8 place-items-center rounded-full text-muted-foreground hover:bg-red-50 hover:text-destructive"
                        >
                          <Trash2 className="size-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="mt-4 grid gap-3 lg:hidden">
            {rows.map((coupon) => (
              <div
                key={coupon.id}
                className="rounded-xl border border-[#ECE7F2] bg-white p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <span className="inline-block rounded-md bg-[#F4EFFA] px-2 py-1 font-mono text-xs font-bold text-primary">
                      {coupon.code}
                    </span>
                    <p className="mt-2 text-sm font-semibold text-[#1D1921]">
                      {formatCouponValue(coupon)}
                      <span className="ml-1 text-xs font-normal text-[#7D728A]">
                        {coupon.type === "percentual" ? "Percentual" : "Valor fixo"}
                        {coupon.type === "percentual" && coupon.max_discount != null
                          ? ` · máx. ${formatPrice(Number(coupon.max_discount))}`
                          : ""}
                      </span>
                    </p>
                    <p className="mt-1 text-xs text-[#4B4656]">
                      Compra mín.: {Number(coupon.min_purchase) > 0 ? formatPrice(Number(coupon.min_purchase)) : "—"}
                    </p>
                    <p className="mt-0.5 text-xs text-[#4B4656]">{formatValidity(coupon)}</p>
                    <p className="mt-1 text-xs text-[#4B4656]">
                      Usos: <span className="font-semibold text-[#1D1921]">{coupon.usage_count}</span>
                      {" "} / {coupon.usage_limit_total != null ? coupon.usage_limit_total : "∞"}
                    </p>
                  </div>
                  <span
                    className={cn(
                      "shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold",
                      coupon.active
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-[#F3EFF7] text-[#7D728A]",
                    )}
                  >
                    {coupon.active ? "Ativo" : "Inativo"}
                  </span>
                </div>
                <div className="mt-3 flex justify-end gap-1 border-t border-[#F3EFF7] pt-3">
                  <button
                    type="button"
                    aria-label={`Editar ${coupon.code}`}
                    onClick={() => openEdit(coupon)}
                    className="grid size-8 place-items-center rounded-full text-muted-foreground hover:bg-[#F4EFFA] hover:text-primary"
                  >
                    <Pencil className="size-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={`${coupon.active ? "Desativar" : "Ativar"} ${coupon.code}`}
                    onClick={() => void handleToggle(coupon)}
                    className="grid size-8 place-items-center rounded-full text-muted-foreground hover:bg-[#F4EFFA] hover:text-primary"
                  >
                    <Power className="size-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Excluir ${coupon.code}`}
                    onClick={() => setConfirmDelete(coupon)}
                    className="grid size-8 place-items-center rounded-full text-muted-foreground hover:bg-red-50 hover:text-destructive"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent className="max-h-[90vh] w-[95vw] overflow-y-auto sm:max-w-[560px]">
          <DialogTitle>{editingId ? "Editar cupom" : "Novo cupom"}</DialogTitle>
          <DialogDescription>
            O desconto é aplicado de verdade no checkout e cobrado com desconto no Mercado Pago.
          </DialogDescription>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-1">
              <Label htmlFor="coupon-code">Código *</Label>
              <Input
                id="coupon-code"
                placeholder="Ex.: BEMVINDO10"
                value={form.code}
                onChange={(e) => set("code", e.target.value.toUpperCase())}
                className="mt-1 font-mono uppercase"
              />
              <p className="mt-1 text-xs text-muted-foreground">
                Salvo em maiúsculo, sem espaços e sem duplicados.
              </p>
            </div>
            <div>
              <Label htmlFor="coupon-type">Tipo *</Label>
              <Select
                value={form.type}
                onValueChange={(v) => set("type", v as CouponFormData["type"])}
              >
                <SelectTrigger id="coupon-type" className="mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="percentual">Percentual (%)</SelectItem>
                  <SelectItem value="valor_fixo">Valor fixo (R$)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="coupon-value">
                Valor do desconto * {form.type === "percentual" ? "(%)" : "(R$)"}
              </Label>
              <Input
                id="coupon-value"
                inputMode="decimal"
                placeholder={form.type === "percentual" ? "Ex.: 10" : "Ex.: 20"}
                value={form.value}
                onChange={(e) => set("value", e.target.value.replace(",", "."))}
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="coupon-min">Valor mínimo da compra (R$)</Label>
              <Input
                id="coupon-min"
                inputMode="decimal"
                placeholder="Ex.: 100"
                value={form.min_purchase}
                onChange={(e) => set("min_purchase", e.target.value.replace(",", "."))}
                className="mt-1"
              />
            </div>
            {form.type === "percentual" ? (
              <div>
                <Label htmlFor="coupon-max">Desconto máximo (R$, opcional)</Label>
                <Input
                  id="coupon-max"
                  inputMode="decimal"
                  placeholder="Ex.: 50"
                  value={form.max_discount}
                  onChange={(e) => set("max_discount", e.target.value.replace(",", "."))}
                  className="mt-1"
                />
              </div>
            ) : null}
            <div>
              <Label htmlFor="coupon-start">Data de início</Label>
              <Input
                id="coupon-start"
                type="datetime-local"
                value={form.starts_at}
                onChange={(e) => set("starts_at", e.target.value)}
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="coupon-end">Data de validade</Label>
              <Input
                id="coupon-end"
                type="datetime-local"
                value={form.expires_at}
                onChange={(e) => set("expires_at", e.target.value)}
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="coupon-limit-total">Limite total de usos</Label>
              <Input
                id="coupon-limit-total"
                inputMode="numeric"
                placeholder="Ilimitado"
                value={form.usage_limit_total}
                onChange={(e) => set("usage_limit_total", e.target.value.replace(/\D/g, ""))}
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="coupon-limit-customer">Limite de usos por cliente</Label>
              <Input
                id="coupon-limit-customer"
                inputMode="numeric"
                placeholder="Ilimitado"
                value={form.usage_limit_per_customer}
                onChange={(e) => set("usage_limit_per_customer", e.target.value.replace(/\D/g, ""))}
                className="mt-1"
              />
            </div>
            <div className="flex items-center justify-between rounded-xl bg-[#F7F4FA] px-4 py-3 sm:col-span-2">
              <div>
                <p className="text-sm font-semibold text-[#1D1921]">Cupom ativo</p>
                <p className="text-xs text-muted-foreground">
                  Cupons inativos são recusados no checkout.
                </p>
              </div>
              <Switch checked={form.active} onCheckedChange={(v) => set("active", v)} />
            </div>
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setIsOpen(false)}>
              Cancelar
            </Button>
            <Button type="button" onClick={() => void handleSave()} disabled={saving}>
              {saving ? "Salvando..." : editingId ? "Salvar alterações" : "Criar cupom"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={confirmDelete !== null}
        onOpenChange={(open) => !open && setConfirmDelete(null)}
      >
        <DialogContent className="sm:max-w-[420px]">
          <DialogTitle>Excluir cupom?</DialogTitle>
          <DialogDescription>
            {confirmDelete ? (
              <>
                O cupom <strong className="font-mono">{confirmDelete.code}</strong> deixará de
                funcionar no checkout. Pedidos já feitos com ele mantêm o desconto registrado.
              </>
            ) : null}
          </DialogDescription>
          <div className="mt-5 flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setConfirmDelete(null)}>
              Cancelar
            </Button>
            <Button type="button" variant="destructive" onClick={() => void handleDelete()}>
              Excluir
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </AdminLayout>
  );
}
