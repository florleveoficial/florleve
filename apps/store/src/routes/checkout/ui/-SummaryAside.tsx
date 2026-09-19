import { useState } from "react";
import { toast } from "sonner";
import { Check, ChevronDown, ChevronUp, Minus, Plus, Trash2 } from "lucide-react";
import type { ResolvedItem } from "@florleve/shared/lib/checkout";
import { computeSummary, getPixPrice, FREE_SHIPPING_LABEL, resolveUnitPrice } from "@florleve/shared/lib/checkout";
import { formatPrice } from "@florleve/shared/lib/catalog";
import { resolveVariantProductImage } from "@florleve/shared/lib/catalog-db";
import { MediaSlot } from "@/components/MediaSlot";
import { ProductTitle } from "@florleve/shared/components/ProductTitle";
import { VariantColorLabel } from "@florleve/shared/components/VariantColorLabel";
import { Button } from "@florleve/shared/components/ui/button";
import { Input } from "@florleve/shared/components/ui/input";
import { Label } from "@florleve/shared/components/ui/label";
import type { AppliedCoupon, ShippingMethod } from "../-utils";

export function SummaryAside({
  items,
  setQty,
  removeFromCart,
  removeOrderBump,
  summary,
  coupon,
  setCoupon,
  appliedCoupon,
  couponValidating,
  onApplyCoupon,
  onRemoveCoupon,
  shippingReady,
  shippingMethod,
  method,
}: {
  items: ResolvedItem[];
  setQty: (slug: string, qty: number, variantId?: string | null, orderBumpId?: string | null) => void;
  removeFromCart: (slug: string, variantId?: string | null) => void;
  removeOrderBump: (slug: string, orderBumpId: string) => void;
  summary: ReturnType<typeof computeSummary>;
  coupon: string;
  setCoupon: (v: string) => void;
  appliedCoupon: AppliedCoupon | null;
  couponValidating: boolean;
  onApplyCoupon: () => void;
  onRemoveCoupon: () => void;
  shippingReady: boolean;
  shippingMethod: ShippingMethod | null;
  method: "pix" | "card" | "boleto" | null;
}) {
  const [summaryOpen, setSummaryOpen] = useState(false);
  const originalTotal = items.reduce((total, { line, product, variant }) => {
    const unit = resolveUnitPrice({ line, product, variant });
    const normalPrice = variant?.compareAtPrice ?? product.oldPrice;
    return total + (normalPrice != null && normalPrice > unit ? normalPrice : unit) * line.qty;
  }, 0);
  const currentTotal = summary.total;
  const hasOriginalProductsTotal = originalTotal > summary.subtotal;
  const hasOriginalTotal = originalTotal > currentTotal;
  // Quando PIX está selecionado, o total principal mostrado é o valor REAL que
  // será cobrado (com 5% de desconto), com o valor cheio riscado ao lado.
  const isPixSelected = method === "pix";
  const pixTotal = getPixPrice(currentTotal);
  const displayTotal = isPixSelected ? pixTotal : currentTotal;
  const strikeOriginal = hasOriginalTotal ? originalTotal : null;
  const strikeCurrent =
    isPixSelected && currentTotal > 0 && currentTotal !== originalTotal ? currentTotal : null;

  return (
    <div className="w-full min-w-0 max-w-full rounded-[15px] border border-[#F0ECF4] bg-white p-4 shadow-[0_5px_20px_rgba(40,35,46,0.05)] sm:p-6 lg:sticky lg:top-6">
      <button
        type="button"
        onClick={() => setSummaryOpen((prev) => !prev)}
        aria-expanded={summaryOpen}
        aria-label={summaryOpen ? "Recolher resumo do pedido" : "Expandir resumo do pedido"}
        className="group flex w-full min-w-0 items-center justify-between gap-2 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <span className="min-w-0 flex-1 font-sans text-[15px] font-semibold uppercase tracking-normal text-[#1D1921]">
          Resumo ({items.length})
        </span>
        <span className="grid size-8 shrink-0 place-items-center rounded-full text-[#4B4352] transition-colors group-hover:bg-[#F5F1FB] group-hover:text-primary">
          {summaryOpen ? (
            <ChevronUp className="size-4" aria-hidden="true" />
          ) : (
            <ChevronDown className="size-4" aria-hidden="true" />
          )}
        </span>
      </button>

      {summaryOpen ? (
        <>
          <ul className="mt-3 min-w-0 divide-y divide-[#F0ECF4]">
            {items.map(({ line, product, variant }) => {
              const unit = resolveUnitPrice({ line, product, variant });
              const normalPrice = variant?.compareAtPrice ?? product.oldPrice;
              const hasPromotion = normalPrice != null && normalPrice > unit;
              return (
                <li
                  key={`${product.slug}-${line.variantId ?? "default"}-${line.orderBumpId ?? "regular"}`}
                  className="flex min-w-0 gap-3 py-4"
                >
                  <div className="w-14 min-w-0 shrink-0 sm:w-16">
                    <MediaSlot
                      ratio={1}
                      rounded="lg"
                      imageSrc={resolveVariantProductImage(product, variant) || undefined}
                      alt={product.name}
                      fit="contain"
                      className="!bg-white"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 break-words text-[13px] font-semibold leading-snug text-[#1D1921]">
                      <ProductTitle title={product.name} />
                    </p>
                    {line.orderBumpId ? (
                      <span className="mt-1 inline-block rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-primary">
                        Oferta especial
                      </span>
                    ) : null}
                    {line.variantTitle ? (
                      <p className="mt-1 text-[11px] text-[#7B7185]">
                        <VariantColorLabel
                          variant={variant}
                          optionNames={product.variants?.options.map((option) => option.name) ?? []}
                        >
                          <span className="truncate">
                            {line.variantTitle}
                            {line.variantSku ? ` · ${line.variantSku}` : ""}
                          </span>
                        </VariantColorLabel>
                      </p>
                    ) : null}
                    <div className="mt-2 flex min-w-0 flex-wrap items-center gap-1.5">
                      {hasPromotion ? (
                        <span className="text-[11px] text-[#746C7C] line-through">
                          {formatPrice(normalPrice)}
                        </span>
                      ) : null}
                      <span className="text-sm font-bold text-[#1D1921]">{formatPrice(unit)}</span>
                      {hasPromotion ? (
                        <span className="rounded-[4px] bg-[#4C1D95] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-white">
                          Últimas Horas da Promoção
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1 text-[11px] font-medium text-primary">
                      ou {formatPrice(getPixPrice(unit))} no Pix (5% OFF)
                    </p>
                    <div className="mt-2 flex items-center gap-2">
                      <div className="flex h-8 w-[124px] items-center justify-between rounded-full bg-[#F5F1FB] px-2">
                        <button
                          type="button"
                          aria-label="Diminuir quantidade"
                          onClick={() => setQty(product.slug, line.qty - 1, line.variantId, line.orderBumpId)}
                          className="grid size-6 place-items-center rounded-full text-[#655975] transition-colors hover:bg-white hover:text-primary"
                        >
                          <Minus className="size-3.5" />
                        </button>
                        <span className="w-6 text-center text-xs font-semibold text-[#302938]">
                          {line.qty}
                        </span>
                        <button
                          type="button"
                          aria-label="Aumentar quantidade"
                          onClick={() => setQty(product.slug, line.qty + 1, line.variantId, line.orderBumpId)}
                          className="grid size-6 place-items-center rounded-full text-[#655975] transition-colors hover:bg-white hover:text-primary"
                        >
                          <Plus className="size-3.5" />
                        </button>
                      </div>
                      <button
                        type="button"
                        aria-label={`Remover ${product.name}`}
                        onClick={() => {
                          if (line.orderBumpId) {
                            removeOrderBump(product.slug, line.orderBumpId);
                          } else {
                            removeFromCart(product.slug, line.variantId);
                          }
                          toast("Produto removido");
                        }}
                        className="grid size-7 place-items-center rounded-full text-[#9A91A2] transition-colors hover:bg-destructive/10 hover:text-destructive"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>

          {/* Cupom de desconto */}
          <div className="mt-5 border-t border-[#F0ECF4] pt-5">
            <Label htmlFor="checkout-coupon" className="text-sm font-semibold text-[#28232E]">
              Cupom de desconto
            </Label>
            {appliedCoupon ? (
              <div className="mt-3 rounded-xl border border-[#B7E4C7] bg-[#ECFDF3] p-3">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-[#166534]">
                  <Check className="size-4 shrink-0" />
                  Cupom {appliedCoupon.code} aplicado com sucesso.
                </p>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <span className="text-xs text-[#166534]">
                    Desconto de {formatPrice(summary.discount)} no seu pedido.
                  </span>
                  <button
                    type="button"
                    onClick={onRemoveCoupon}
                    className="shrink-0 rounded-full border border-[#B7E4C7] bg-white px-3 py-1.5 text-[11px] font-bold uppercase tracking-wide text-[#166534] transition-colors hover:bg-[#DCFCE7]"
                  >
                    Remover cupom
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-3 flex min-w-0 items-stretch gap-2">
                <Input
                  id="checkout-coupon"
                  aria-label="Cupom de desconto"
                  placeholder="Digite seu cupom"
                  value={coupon}
                  onChange={(e) => setCoupon(e.target.value.toUpperCase())}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      onApplyCoupon();
                    }
                  }}
                  className="h-10 min-w-0 flex-1 rounded-full border-0 bg-[#F7F4FA] px-4 text-xs uppercase shadow-none placeholder:normal-case placeholder:text-[#958BA0] focus-visible:ring-1 focus-visible:ring-primary"
                />
                <Button
                  type="button"
                  className="h-10 shrink-0 rounded-full bg-primary px-4 text-[11px] font-bold uppercase tracking-wide text-white shadow-[0_3px_8px_rgba(124,58,237,0.16)] hover:bg-primary-hover"
                  onClick={onApplyCoupon}
                  disabled={couponValidating || !coupon.trim()}
                >
                  {couponValidating ? "Validando..." : "Aplicar"}
                </Button>
              </div>
            )}
          </div>

          <dl className="mt-5 space-y-3 rounded-[15px] bg-[#F7F4FA] p-4 text-sm sm:p-5">
            <div className="flex min-w-0 justify-between gap-3">
              <dt className="min-w-0 text-xs text-[#655975]">Subtotal</dt>
              <dd className="shrink-0 whitespace-nowrap text-right text-xs font-medium text-[#302938]">
                {hasOriginalProductsTotal ? (
                  <span className="block text-[#746C7C] line-through">
                    {formatPrice(originalTotal)}
                  </span>
                ) : null}
                {formatPrice(summary.subtotal)}
              </dd>
            </div>
            {summary.discount > 0 && appliedCoupon ? (
              <div className="flex min-w-0 justify-between gap-3 text-[#15803D]">
                <dt className="min-w-0 text-xs font-semibold">Desconto ({appliedCoupon.code})</dt>
                <dd className="shrink-0 whitespace-nowrap text-right text-xs font-semibold">
                  - {formatPrice(summary.discount)}
                </dd>
              </div>
            ) : null}
            <div className="flex min-w-0 justify-between gap-3 text-primary">
              <dt className="min-w-0 text-xs">Total no Pix</dt>
              <dd className="shrink-0 whitespace-nowrap text-right text-xs font-semibold">
                {formatPrice(getPixPrice(shippingReady ? summary.total : summary.subtotal))}
              </dd>
            </div>
            <div className="flex min-w-0 justify-between gap-3">
              <dt className="min-w-0 text-xs text-[#655975]">
                Frete — {shippingMethod === "fast" ? "Frete Rápido" : "Frete Econômico"}
              </dt>
              <dd className="shrink-0 whitespace-nowrap text-right text-xs font-semibold text-[#15803D]">
                {summary.shipping === 0 ? FREE_SHIPPING_LABEL : formatPrice(summary.shipping)}
              </dd>
            </div>
            <div className="mt-1 flex min-w-0 justify-between gap-3 border-t border-[#E7E0EF] pt-4 text-base font-bold text-[#1D1921]">
              <dt className="min-w-0 text-sm">Total</dt>
              <dd className="shrink-0 text-right">
                {strikeOriginal != null ? (
                  <span className="block whitespace-nowrap text-xs font-medium text-[#746C7C] line-through">
                    {formatPrice(strikeOriginal)}
                  </span>
                ) : null}
                {strikeCurrent != null ? (
                  <span className="block whitespace-nowrap text-xs font-medium text-[#746C7C] line-through">
                    {formatPrice(strikeCurrent)}
                  </span>
                ) : null}
                <span className="block whitespace-nowrap text-xl font-bold tracking-tight text-primary sm:text-2xl">
                  {formatPrice(displayTotal)}
                </span>
                <span className="mt-1 block text-[10px] font-semibold leading-tight text-[#71677D]">
                  {isPixSelected
                    ? "5% de desconto no PIX"
                    : "em até 12x no cartão"}
                </span>
              </dd>
            </div>
          </dl>
        </>
      ) : null}
    </div>
  );
}
