import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, Barcode, CreditCard, Lock, QrCode } from "lucide-react";
import { CardPayment } from "@mercadopago/sdk-react";
import type { OrderBump, CheckoutPaymentMethod } from "@florleve/shared/lib/order-bumps-db";
import { getEligibleBumps, bumpCtaText } from "@florleve/shared/lib/order-bumps-db";
import { OrderBumpOffer } from "@florleve/shared/components/OrderBumpOffer";
import { Button } from "@florleve/shared/components/ui/button";
import { supabase } from "@florleve/shared/integrations/supabase/client";
import { getPixPrice, getProductDiscountPercent } from "@florleve/shared/lib/checkout";
import { formatPrice } from "@florleve/shared/lib/catalog";
import { PaymentSavings } from "./-PaymentSavings";
import { StepTitle } from "./-StepTitle";
import { PaymentMethodCard } from "./-PaymentMethodCard";
import { PaymentBrickLoading } from "./-PaymentBrickLoading";
import { PaymentBrickFailure } from "./-PaymentBrickFailure";
import { CardBrandMarks } from "./-CardBrandMarks";
import type { CheckoutStep, PixPaymentData, BoletoPaymentData } from "../-utils";
import { PIX_PAYMENT_STORAGE_KEY, safeBrickErrorValue } from "../-utils";

/* ------------------------------------------------------------------ */
/*  PaymentStep                                                        */
/* ------------------------------------------------------------------ */
export function PaymentStep({
  method,
  setMethod,
  currentStep,
  total,
  originalPrice,
  onCardSubmit,
  payerEmail,
  onPixSubmit,
  processing,
  pixData,
  onPixPaid,
  boletoData,
  onBoletoSubmit,
  onBack,
  mercadoPagoReady,
  mercadoPagoInitError,
  onMercadoPagoRetry,
  cardReady,
  onCardReady,
  onCardError,
  brickMountKey,
  orderBumps,
  cart,
  selectedBumpIds,
  onToggleOrderBump,
}: {
  method: "pix" | "card" | "boleto" | null;
  setMethod: (m: "pix" | "card" | "boleto") => void;
  currentStep: CheckoutStep;
  total: number;
  originalPrice: number;
  onCardSubmit: (formData: unknown, additionalData?: unknown) => Promise<void>;
  payerEmail: string;
  onPixSubmit: () => Promise<void>;
  processing: boolean;
  pixData: PixPaymentData | null;
  onPixPaid: () => void;
  boletoData: BoletoPaymentData | null;
  onBoletoSubmit: () => Promise<void>;
  onBack: () => void;
  mercadoPagoReady: boolean;
  mercadoPagoInitError: boolean;
  onMercadoPagoRetry: () => void;
  cardReady: boolean;
  onCardReady: () => void;
  onCardError: (error: unknown) => void;
  brickMountKey: number;
  orderBumps: OrderBump[];
  cart: Array<{ slug: string; productId?: string; orderBumpId?: string | null }>;
  selectedBumpIds: Set<string>;
  onToggleOrderBump: (bump: OrderBump) => void;
}) {
  const cardAmount = Number(total);
  const isCardAmountValid = Number.isFinite(cardAmount) && cardAmount > 0;

  return (
    <section className="checkout-payment w-full bg-transparent p-0">
      <StepTitle n={3} title="Pagamento" isComplete={false} />
      <p className="mt-2 text-sm text-[#6B6472]">
        Todas as transações são seguras e criptografadas.
      </p>

      <div className="mt-4 min-w-0 space-y-2.5" role="radiogroup" aria-label="Método de pagamento">
        <PaymentMethodCard
          active={method === "card"}
          onClick={() => setMethod("card")}
          icon={<CreditCard className="size-5" />}
          title="Cartão de crédito"
          subtitle="Pague em até 12x sem juros."
          badge={false}
          trailing={<CardBrandMarks />}
        >
          <div className="min-w-0 border-t border-[#EEEAF1] px-3 pb-4 pt-4 sm:px-5 sm:pb-5">
            <div className="mb-3 flex justify-center">
              <img src="/1.png" alt="" className="h-auto w-[210px] max-w-full object-contain" />
            </div>
            <OrderBumpSection
              bumps={orderBumps}
              cart={cart}
              total={total}
              method="card"
              selectedBumpIds={selectedBumpIds}
              onToggle={onToggleOrderBump}
              disabled={processing}
            />
            {!cardReady && !mercadoPagoInitError && isCardAmountValid ? (
              <PaymentBrickLoading />
            ) : null}
            {mercadoPagoInitError || !isCardAmountValid ? (
              <PaymentBrickFailure onRetry={onMercadoPagoRetry} />
            ) : mercadoPagoReady && currentStep === "payment" ? (
              <StableCardPayment
                key={`card-payment-${brickMountKey}-${Math.round(cardAmount * 100)}`}
                amount={cardAmount}
                email={payerEmail}
                onSubmit={onCardSubmit}
                onReady={onCardReady}
                onError={onCardError}
                onRetry={onMercadoPagoRetry}
              />
            ) : null}
          </div>
        </PaymentMethodCard>

        <PaymentMethodCard
          active={method === "pix"}
          onClick={() => setMethod("pix")}
          icon={<QrCode className="size-5" />}
          title="PIX"
          subtitle="Pagamento rápido e seguro."
          badge="5% OFF"
        >
          <PixPaymentPanel
            isOpen={method === "pix"}
            onPaid={onPixPaid}
            pixData={pixData}
            total={total}
            originalPrice={originalPrice}
            onGenerate={onPixSubmit}
            processing={processing}
            orderBumps={orderBumps}
            cart={cart}
            selectedBumpIds={selectedBumpIds}
            onToggleOrderBump={onToggleOrderBump}
          />
        </PaymentMethodCard>

        <PaymentMethodCard
          active={method === "boleto"}
          onClick={() => setMethod("boleto")}
          icon={<Barcode className="size-5" />}
          title="Boleto"
          subtitle="Pague com boleto bancário."
          badge={false}
        >
          <BoletoPaymentPanel
            data={boletoData}
            onGenerate={onBoletoSubmit}
            total={total}
            orderBumps={orderBumps}
            cart={cart}
            selectedBumpIds={selectedBumpIds}
            onToggleOrderBump={onToggleOrderBump}
          />
        </PaymentMethodCard>
      </div>

      <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-[#EFEAF6] bg-[#FBF9FE] px-3.5 py-3 text-[13px] leading-relaxed text-[#5A6570]">
        <Lock className="size-4 shrink-0 text-primary" aria-hidden="true" />
        <p className="min-w-0">
          {method === "card"
            ? "O processamento do pagamento é feito pelo Mercado Pago. Jamais armazenamos os dados completos do seu cartão."
            : "Pagamento processado com segurança pelo Mercado Pago."}
        </p>
      </div>
      <button
        type="button"
        onClick={onBack}
        className="mt-3 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-[#E3DCEB] bg-white px-5 text-sm font-medium text-[#6B6472] transition-colors hover:border-[#CFC6DD] hover:bg-[#FAF8FC] hover:text-[#1D1921] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        Voltar
      </button>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/*  PixPaymentPanel                                                    */
/* ------------------------------------------------------------------ */
function PixPaymentPanel({
  isOpen,
  onPaid,
  pixData: initialPixData,
  total,
  originalPrice,
  onGenerate,
  processing,
  orderBumps,
  cart,
  selectedBumpIds,
  onToggleOrderBump,
}: {
  isOpen: boolean;
  onPaid: () => void;
  pixData: PixPaymentData | null;
  total: number;
  originalPrice: number;
  onGenerate: () => Promise<void>;
  processing: boolean;
  orderBumps: OrderBump[];
  cart: Array<{ slug: string; productId?: string; orderBumpId?: string | null }>;
  selectedBumpIds: Set<string>;
  onToggleOrderBump: (bump: OrderBump) => void;
}) {
  const [status, setStatus] = useState("pending");
  const [remainingMs, setRemainingMs] = useState(24 * 60 * 60 * 1000);
  const [pixData, setPixData] = useState(initialPixData);
  const [paymentStarted, setPaymentStarted] = useState(false);

  useEffect(() => {
    if (!isOpen) setPaymentStarted(false);
  }, [isOpen]);

  useEffect(() => {
    setPixData(initialPixData);
  }, [initialPixData]);

  useEffect(() => {
    if (!isOpen || !pixData?.orderId || !paymentStarted) return;
    const orderId = pixData.orderId;
    let active = true;
    let redirected = false;
    setStatus("pending");
    const handleStatus = (nextStatus: string | undefined) => {
      if (!active || !nextStatus) return;
      setStatus(nextStatus);
      if (nextStatus === "approved" && !redirected) {
        redirected = true;
        localStorage.removeItem(PIX_PAYMENT_STORAGE_KEY);
        toast.success("Pagamento aprovado!", { description: "Seu pedido foi confirmado." });
        window.setTimeout(() => {
          onPaid();
          window.location.href = "/conta?tab=pedidos";
        }, 1200);
      }
    };
    const checkStatus = async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.access_token) return;
      const query = `orderId=${encodeURIComponent(orderId)}`;
      const response = await fetch(
        `${import.meta.env["VITE_SUPABASE_URL"]}/functions/v1/mercado-pago-payment-status?${query}`,
        { headers: { Authorization: `Bearer ${session.access_token}` } },
      );
      const data = (await response.json()) as {
        status?: string; paymentId?: string | null; transactionId?: string | null;
        pix?: { qrCode?: string | null; qrCodeBase64?: string | null; ticketUrl?: string | null } | null;
      };
      if (!active || !response.ok) return;
      const nextPix: PixPaymentData = { ...pixData };
      if (data.transactionId != null) nextPix.transactionId = data.transactionId;
      for (const field of ["qrCode", "qrCodeBase64", "ticketUrl"] as const) {
        const value = data.pix?.[field];
        if (value != null) nextPix[field] = value;
      }
      if (nextPix.transactionId !== pixData.transactionId || nextPix.qrCode !== pixData.qrCode ||
          nextPix.qrCodeBase64 !== pixData.qrCodeBase64 || nextPix.ticketUrl !== pixData.ticketUrl) {
        setPixData(nextPix);
        localStorage.setItem(PIX_PAYMENT_STORAGE_KEY, JSON.stringify(nextPix));
      }
      handleStatus(data.status);
    };
    void checkStatus();
    const timer = window.setInterval(() => void checkStatus(), 4000);
    const channel = supabase
      .channel(`order-status-${orderId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "orders",
          filter: `id=eq.${orderId}`,
        },
        (payload) => {
          const nextOrder = payload.new as { payment_status?: string };
          handleStatus(nextOrder.payment_status);
        },
      )
      .subscribe();
    return () => {
      active = false;
      window.clearInterval(timer);
      void supabase.removeChannel(channel);
    };
    // onPaid is an event callback; changing its identity must not restart polling.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, paymentStarted, pixData]);

  useEffect(() => {
    if (!isOpen || !pixData || !paymentStarted) return;
    const createdAt = pixData.createdAt ? new Date(pixData.createdAt).getTime() : Date.now();
    const expiresAt = createdAt + 24 * 60 * 60 * 1000;
    const updateRemaining = () => setRemainingMs(Math.max(0, expiresAt - Date.now()));
    updateRemaining();
    const timer = window.setInterval(updateRemaining, 1000);
    return () => window.clearInterval(timer);
  }, [isOpen, paymentStarted, pixData]);

  if (!isOpen) return null;

  return (
    <div className="min-w-0 px-3 pb-4 pt-3 sm:px-5 sm:pb-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-sans text-sm font-semibold text-[#1D1921]">Pagamento via Pix</h2>
          <p className="mt-1 text-xs leading-relaxed text-[#6B6472]">
            A confirmação de pagamento é realizada em poucos minutos. Utilize o aplicativo do seu
            banco para pagar.
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-bold text-primary">
          {formatPrice(getPixPrice(total))}
        </span>
      </div>

      {!paymentStarted || !pixData ? (
        <>
          <p className="mt-4 text-base font-bold text-[#16A34A]">
            Valor no Pix: {formatPrice(getPixPrice(total))}
          </p>
          <PaymentSavings total={total} originalPrice={originalPrice} />
          <OrderBumpSection
            bumps={orderBumps}
            cart={cart}
            total={total}
            method="pix"
            selectedBumpIds={selectedBumpIds}
            onToggle={onToggleOrderBump}
            disabled={processing || Boolean(pixData?.qrCode)}
          />
          <Button
            type="button"
            className="checkout-primary-action mt-5 h-12 w-full font-semibold"
            onClick={() => {
              setPaymentStarted(true);
              void onGenerate();
            }}
            disabled={processing}
          >
            {processing ? "Processando..." : "FINALIZAR COMPRA"}
          </Button>
        </>
      ) : (
        <div className="mt-5">
          {status === "approved" ? (
            <div className="rounded-xl border border-[#B7E4C7] bg-[#ECFDF3] px-4 py-8 text-center">
              <div className="mx-auto grid size-14 place-items-center rounded-full bg-[#16A34A] text-3xl text-white">
                ✓
              </div>
              <h3 className="mt-4 text-xl font-semibold text-[#166534]">Pagamento aprovado</h3>
              <p className="mt-2 text-sm text-[#3F6212]">
                Obrigado pela sua compra. Redirecionando para seus pedidos...
              </p>
            </div>
          ) : pixData.qrCodeBase64 ? (
            <div className="checkout-pix-qr mb-4 text-center">
              <img
                src={`data:image/png;base64,${pixData.qrCodeBase64}`}
                alt="QR Code PIX"
                className="mx-auto max-w-xs lg:mx-auto lg:h-[240px] lg:w-[240px] lg:max-w-[240px] lg:object-contain"
              />
            </div>
          ) : null}

          {status !== "approved" && pixData.qrCode && (
            <div className="mb-4">
              <label className="block text-sm font-medium text-[#1D1921] mb-2">Copia e cola</label>
              <textarea
                readOnly
                className="w-full resize-none break-all rounded-lg border border-border bg-[#F8F3FF] p-3 font-mono text-sm"
                rows={4}
                value={pixData.qrCode}
              />
              <button
                onClick={() => {
                  navigator.clipboard.writeText(pixData.qrCode!);
                  toast.success("Código copiado!");
                }}
                className="mt-2 w-full rounded-lg border border-[#DCCFEA] bg-white px-4 py-2 text-sm font-semibold text-primary transition-colors hover:bg-[#F8F3FF]"
              >
                Copiar código PIX
              </button>
            </div>
          )}

          {status !== "approved" && (
            <div className="space-y-3 text-sm text-muted-foreground">
              <div className="rounded-lg border border-[#E9D5FF] bg-[#FAF5FF] px-4 py-3 text-center">
                <p className="text-xs font-medium uppercase tracking-wide text-[#7E22CE]">
                  Pague em até
                </p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-[#6D28D9]">
                  {String(Math.floor(remainingMs / 3600000)).padStart(2, "0")}:
                  {String(Math.floor((remainingMs % 3600000) / 60000)).padStart(2, "0")}:
                  {String(Math.floor((remainingMs % 60000) / 1000)).padStart(2, "0")}
                </p>
                <p className="mt-1 text-xs">Este código PIX é válido por 24 horas.</p>
              </div>
              <p>Escaneie o QR Code ou use o código acima no app do seu banco.</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  BoletoPaymentPanel                                                 */
/* ------------------------------------------------------------------ */
function BoletoPaymentPanel({
  data,
  onGenerate,
  total,
  orderBumps,
  cart,
  selectedBumpIds,
  onToggleOrderBump,
}: {
  data: BoletoPaymentData | null;
  onGenerate: () => Promise<void>;
  total: number;
  orderBumps: OrderBump[];
  cart: Array<{ slug: string; productId?: string; orderBumpId?: string | null }>;
  selectedBumpIds: Set<string>;
  onToggleOrderBump: (bump: OrderBump) => void;
}) {
  const [generating, setGenerating] = useState(false);

  async function generate() {
    setGenerating(true);
    try {
      await onGenerate();
    } finally {
      setGenerating(false);
    }
  }

  async function copyBarcode() {
    if (!data?.barcode) return;
    await navigator.clipboard.writeText(data.barcode);
    toast.success("Linha digitável copiada.");
  }

  function downloadBoleto() {
    if (!data?.boletoUrl) return;
    const link = document.createElement("a");
    link.href = data.boletoUrl;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.download = `boleto-${data.orderNumber}.pdf`;
    link.click();
  }

  return (
    <div className="mt-0 border-t border-[#EEEAF1] bg-transparent px-3 pb-1 pt-4 sm:px-5">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-[#F4F7F5] text-[#166534]">
          <Barcode className="size-5" />
        </span>
        <div>
          <h3 className="font-sans text-sm font-semibold text-[#28232E]">Boleto bancário</h3>
          <p className="mt-1 text-xs leading-relaxed text-[#6B6472]">
            Gere seu boleto e pague até a data de vencimento. A confirmação ocorre após a
            compensação.
          </p>
        </div>
      </div>

      {data ? (
        <div className="mt-5 space-y-4">
          <div className="bg-[#F7F8F7] p-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-xs text-[#6B6472]">Valor</p>
                <p className="mt-1 text-lg font-bold text-[#28232E]">{formatPrice(data.total)}</p>
              </div>
              <div className="text-left sm:text-right">
                <p className="text-xs text-[#6B6472]">Vencimento</p>
                <p className="mt-1 text-sm font-semibold text-[#28232E]">
                  {data.expirationDate
                    ? new Date(data.expirationDate).toLocaleDateString("pt-BR")
                    : "A definir"}
                </p>
              </div>
            </div>
            <p className="mt-4 text-xs text-[#6B6472]">Linha digitável</p>
            <p className="mt-1 break-all rounded-md border border-[#E1E4E2] bg-white p-3 font-mono text-xs leading-relaxed text-[#28232E]">
              {data.barcode || "Código indisponível"}
            </p>
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            <Button
              type="button"
              variant="outline"
              className="border-[#DCCFEA] bg-white text-primary hover:bg-[#F8F3FF]"
              onClick={() => void copyBarcode()}
              disabled={!data.barcode}
            >
              Copiar código
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                data.boletoUrl && window.open(data.boletoUrl, "_blank", "noopener,noreferrer")
              }
              disabled={!data.boletoUrl}
            >
              Abrir boleto
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={downloadBoleto}
              disabled={!data.boletoUrl}
            >
              Baixar boleto
            </Button>
          </div>
          <p className="text-xs text-[#6B6472]">Status: aguardando pagamento</p>
        </div>
      ) : (
        <>
          <div className="mt-5 flex items-center justify-between bg-[#F7F8F7] px-4 py-3">
            <span className="text-sm text-[#6B6472]">Valor no boleto</span>
            <span className="text-base font-bold text-[#28232E]">{formatPrice(total)}</span>
          </div>
          <OrderBumpSection
            bumps={orderBumps}
            cart={cart}
            total={total}
            method="boleto"
            selectedBumpIds={selectedBumpIds}
            onToggle={onToggleOrderBump}
            disabled={false}
          />
          <Button
            type="button"
            className="checkout-primary-action mt-3 h-12 w-full font-semibold shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md"
            onClick={() => void generate()}
            disabled={generating}
          >
            {generating ? "Gerando boleto..." : "Gerar boleto"}
          </Button>
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  StableCardPayment                                                  */
/* ------------------------------------------------------------------ */
function StableCardPayment({
  amount,
  email,
  onSubmit,
  onReady,
  onError: onCardError,
  onRetry,
}: {
  amount: number;
  email: string;
  onSubmit: (formData: unknown, additionalData?: unknown) => Promise<void>;
  onReady: () => void;
  onError: (error: unknown) => void;
  onRetry: () => void;
}) {
  const [failed, setFailed] = useState(false);
  const submitRef = useRef(onSubmit);
  useEffect(() => {
    submitRef.current = onSubmit;
  }, [onSubmit]);

  useEffect(() => {
    console.log("[MP-BRICK] mount", { amount });
    return () => {
      console.log("[MP-BRICK] unmount");
    };
  }, []);

  const initialization = useMemo(
    () => ({
      amount,
      ...(email.trim() ? { payer: { email: email.trim() } } : {}),
    }),
    [amount, email],
  );
  const customization = useMemo(
    () => ({
      visual: {
        hideFormTitle: true,
        style: {
          customVariables: {
            baseColor: "#22C55E",
            baseColorFirstVariant: "#16A34A",
            baseColorSecondVariant: "#16A34A",
            buttonTextColor: "#FFFFFF",
          },
        },
      },
    }),
    [],
  );
  useEffect(() => {
    console.log("[MP-BRICK] init", {
      publicKeyPresent: Boolean(
        String(import.meta.env["VITE_MERCADO_PAGO_PUBLIC_KEY"] ?? "").trim(),
      ),
      amount,
      amountType: typeof amount,
    });
  }, []);
  const submit = useCallback(
    (formData: unknown, additionalData?: unknown) => submitRef.current(formData, additionalData),
    [],
  );
  const onError = useCallback(
    (rawError: unknown) => {
      const brickError = (rawError ?? {}) as {
        message?: string;
        cause?: unknown;
        [key: string]: unknown;
      };
      console.error("[MP-BRICK] error", {
        type: brickError?.["type"],
        cause: safeBrickErrorValue(brickError?.cause),
        code: brickError?.["code"],
        message: brickError?.message,
      });
      setFailed(true);
      onCardError(brickError);
    },
    [onCardError],
  );
  if (failed) {
    return (
      <PaymentBrickFailure
        onRetry={() => {
          onRetry();
        }}
      />
    );
  }
  return (
    <CardPayment
      initialization={initialization}
      customization={customization}
      locale="pt-BR"
      onSubmit={submit}
      onReady={onReady}
      onError={onError}
    />
  );
}

/* ------------------------------------------------------------------ */
/*  OrderBumpSection                                                   */
/* ------------------------------------------------------------------ */
function OrderBumpSection({
  bumps,
  cart,
  total,
  method,
  selectedBumpIds,
  onToggle,
  disabled,
}: {
  bumps: OrderBump[];
  cart: Array<{ slug: string; productId?: string; orderBumpId?: string | null }>;
  total: number;
  method: CheckoutPaymentMethod;
  selectedBumpIds: Set<string>;
  onToggle: (bump: OrderBump) => void;
  disabled?: boolean;
}) {
  const eligible = getEligibleBumps(bumps, cart, total, method);
  const selected = bumps.filter((bump) => selectedBumpIds.has(bump.id) && bump.product);
  const list = [...selected, ...eligible.filter((bump) => !selectedBumpIds.has(bump.id))];

  if (bumps.length && !list.length) {
    console.debug("[OrderBumpSection] bumps available but none eligible", {
      bumpsCount: bumps.length,
      method,
      total,
      cartSlugs: cart.map((c) => c.slug),
      bumps: bumps.map((b) => ({
        id: b.id,
        title: b.title,
        hasProduct: !!b.product,
        productSlug: b.product?.slug,
        audienceType: b.audience_type,
        paymentMethods: b.payment_methods,
        hideIfInCart: b.hide_if_in_cart,
        active: b.active,
      })),
    });
  }

  if (!list.length) return null;

  return (
    <div className="mt-5">
      <div className="space-y-2.5">
        {list.slice(0, 4).map((bump, idx) => {
          const product = bump.product;
          if (!product) return null;
          return (
            <OrderBumpOffer
              key={bump.id}
              offer={{
                image: bump.custom_image || product.image || "/placeholder.svg",
                title: bump.title || product.name,
                headline: bump.headline,
                description: bump.description,
                originalPrice: product.price,
                salePrice: bump.sale_price,
                discountPercent: getProductDiscountPercent(product.price, bump.sale_price),
                showDiscount: bump.show_discount,
                badgeText: bump.badge_text,
                ctaText: bumpCtaText(bump.button_text),
              }}
              checked={selectedBumpIds.has(bump.id)}
              onToggle={() => onToggle(bump)}
              disabled={disabled}
              kicker={idx === 0 ? `🎉 Você tem ${list.length} oferta${list.length === 1 ? "" : "s"}!` : undefined}
            />
          );
        })}
      </div>
    </div>
  );
}
