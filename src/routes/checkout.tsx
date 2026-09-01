import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState, useEffect, useRef } from "react";
import { toast } from "sonner";
import {
  Lock,
  Minus,
  Plus,
  ShieldCheck,
  Trash2,
  Pencil,
  ArrowLeft,
  ShoppingBag,
  Truck,
  CreditCard,
  QrCode,
  Heart,
  X,
  Check,
  ChevronDown,
  ChevronRight,
} from "lucide-react";
import { Logo } from "@/components/Logo";
import { MediaSlot } from "@/components/MediaSlot";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useStore } from "@/lib/store";
import { getPublicProducts } from "@/lib/catalog-db";
import {
  computeShipping,
  computeSummary,
  EMPTY_FORM,
  fetchCep,
  isValidCep,
  isValidCpf,
  isValidEmail,
  isValidPhone,
  isValidUf,
  maskCep,
  maskCpf,
  maskPhone,
  onlyDigits,
  readCheckoutForm,
  saveCheckoutForm,
  type CheckoutFormData,
  type ResolvedItem,
} from "@/lib/checkout";
import { formatPrice, installment } from "@/lib/catalog";
import { cn } from "@/lib/utils";
import { initMercadoPago, Payment, usePaymentBrick } from "@mercadopago/sdk-react";

// Brazilian states (UFs)
export const BRAZILIAN_STATES = [
  { code: "AC", name: "Acre" },
  { code: "AL", name: "Alagoas" },
  { code: "AP", name: "Amapá" },
  { code: "AM", name: "Amazonas" },
  { code: "BA", name: "Bahia" },
  { code: "CE", name: "Ceará" },
  { code: "DF", name: "Distrito Federal" },
  { code: "ES", name: "Espírito Santo" },
  { code: "GO", name: "Goiás" },
  { code: "MA", name: "Maranhão" },
  { code: "MT", name: "Mato Grosso" },
  { code: "MS", name: "Mato Grosso do Sul" },
  { code: "MG", name: "Minas Gerais" },
  { code: "PA", name: "Pará" },
  { code: "PB", name: "Paraíba" },
  { code: "PR", name: "Paraná" },
  { code: "PE", name: "Pernambuco" },
  { code: "PI", name: "Piauí" },
  { code: "RJ", name: "Rio de Janeiro" },
  { code: "RN", name: "Rio Grande do Norte" },
  { code: "RS", name: "Rio Grande do Sul" },
  { code: "RO", name: "Rondônia" },
  { code: "RR", name: "Roraima" },
  { code: "SC", name: "Santa Catarina" },
  { code: "SP", name: "São Paulo" },
  { code: "SE", name: "Sergipe" },
  { code: "TO", name: "Tocantins" },
] as const;

type CheckoutStep = "identification" | "delivery" | "payment";
type FieldErrors = Partial<Record<keyof CheckoutFormData, string>>;
  ssr: false,
  head: () => ({
    meta: [
      { title: "Checkout — Flor Leve" },
      { name: "description", content: "Finalize sua compra na Flor Leve." },
      { name: "robots", content: "noindex" },
    ],
  }),
  loader: async () => {
    const products = await getPublicProducts();
    return { products };
  },
  component: CheckoutPage,
});

type FieldErrors = Partial<Record<keyof CheckoutFormData, string>>;

function CheckoutPage() {
  const loader = Route.useLoaderData();
  const { cart, favorites, setQty, removeFromCart } = useStore();
  const [form, setForm] = useState<CheckoutFormData>(() => readCheckoutForm());
  const [errors, setErrors] = useState<FieldErrors>({});
  const [touched, setTouched] = useState<Partial<Record<keyof CheckoutFormData, boolean>>>({});
  const [cepLoading, setCepLoading] = useState(false);
  const [method, setMethod] = useState<"pix" | "card">("pix");
  const [coupon, setCoupon] = useState("");
  const [processing, setProcessing] = useState(false);
  const [pixData, setPixData] = useState<{
    qrCode?: string;
    qrCodeBase64?: string;
    ticketUrl?: string;
  } | null>(null);
  const [showPixModal, setShowPixModal] = useState(false);

  // Initialize Mercado Pago SDK
  useEffect(() => {
    const publicKey = import.meta.env["VITE_MERCADO_PAGO_PUBLIC_KEY"];
    if (publicKey) {
      initMercadoPago(publicKey);
    }
  }, []);

  const items: ResolvedItem[] = useMemo(() => {
    return cart
      .map((line) => {
        const product = loader.products.find((p) => p.slug === line.slug);
        return product ? { line, product } : null;
      })
      .filter(
        (v): v is { line: ResolvedItem["line"]; product: ResolvedItem["product"] } => v !== null,
      )
      .map(({ line, product }) => ({ line, product, variant: null }));
  }, [cart, loader.products]);

  // Resolve favorite products for cross-sell in checkout
  const favoriteProducts = useMemo(() => {
    return (
      favorites
        .map((slug) => loader.products.find((p) => p.slug === slug))
        .filter((p): p is NonNullable<typeof p> => p !== undefined)
        // Exclude products already in cart
        .filter((p) => !items.some((i) => i.product.slug === p.slug))
        .slice(0, 4)
    );
  }, [favorites, loader.products, items]);

  const summary = useMemo(() => computeSummary(items), [items]);
  const isEmpty = items.length === 0;

  const [currentStep, setCurrentStep] = useState<CheckoutStep>("identification");
  const [stepCompletion, setStepCompletion] = useState<Record<CheckoutStep, boolean>>({
    identification: false,
    delivery: false,
    payment: false,
  });

  // Check if identification step is complete
  const isIdentificationComplete = useMemo(() => {
    return (
      form.email &&
      isValidEmail(form.email) &&
      form.cpf &&
      isValidCpf(form.cpf) &&
      form.name.trim() &&
      form.phone &&
      isValidPhone(form.phone)
    );
  }, [form]);

  // Check if delivery step is complete
  const isDeliveryComplete = useMemo(() => {
    return (
      form.zip &&
      isValidCep(form.zip) &&
      form.street.trim() &&
      form.number.trim() &&
      form.district.trim() &&
      form.city.trim() &&
      form.state &&
      isValidUf(form.state)
    );
  }, [form]);

  // Auto-advance steps when complete
  useEffect(() => {
    setStepCompletion((prev) => ({
      ...prev,
      identification: isIdentificationComplete,
    }));
  }, [isIdentificationComplete]);

  useEffect(() => {
    setStepCompletion((prev) => ({
      ...prev,
      delivery: isDeliveryComplete,
    }));
  }, [isDeliveryComplete]);

  useEffect(() => {
    if (isIdentificationComplete && currentStep === "identification") {
      setCurrentStep("delivery");
    }
  }, [isIdentificationComplete, currentStep]);

  useEffect(() => {
    if (isDeliveryComplete && currentStep === "delivery") {
      setCurrentStep("payment");
    }
  }, [isDeliveryComplete, currentStep]);

  // Allow going back to previous steps
  const goToStep = (step: CheckoutStep) => {
    const stepOrder: CheckoutStep[] = ["identification", "delivery", "payment"];
    const currentIndex = stepOrder.indexOf(currentStep);
    const targetIndex = stepOrder.indexOf(step);
    if (targetIndex <= currentIndex || stepCompletion[stepOrder[targetIndex - 1]]) {
      setCurrentStep(step);
    }
  };

  function markTouched(key: keyof CheckoutFormData) {
    setTouched((prev) => ({ ...prev, [key]: true }));
    validateField(key, String(form[key] ?? ""));
  }

  function validateField(key: keyof CheckoutFormData, value: string) {
    let message = "";
    switch (key) {
      case "email":
        if (!value) message = "Digite seu e-mail.";
        else if (!isValidEmail(value)) message = "Digite um e-mail válido.";
        break;
      case "cpf":
        if (!value) message = "Digite seu CPF.";
        else if (!isValidCpf(value)) message = "Digite um CPF válido.";
        break;
      case "name":
        if (!value.trim()) message = "Digite seu nome completo.";
        break;
      case "phone":
        if (!value) message = "Digite seu telefone.";
        else if (!isValidPhone(value)) message = "Digite um telefone válido com DDD.";
        break;
      case "zip":
        if (!value) message = "Digite seu CEP.";
        else if (!isValidCep(value)) message = "Digite um CEP válido (8 dígitos).";
        break;
      case "street":
        if (!value.trim()) message = "Digite seu endereço.";
        break;
      case "number":
        if (!value.trim()) message = "Digite o número.";
        break;
      case "district":
        if (!value.trim()) message = "Digite seu bairro.";
        break;
      case "city":
        if (!value.trim()) message = "Digite sua cidade.";
        break;
      case "state":
        if (!value) message = "Selecione o estado.";
        else if (!isValidUf(value)) message = "Selecione um estado válido.";
        break;
      default:
        break;
    }
    setErrors((prev) => {
      const next = { ...prev };
      if (message) next[key] = message;
      else delete next[key];
      return next;
    });
    return message;
  }

  async function handleCepBlur() {
    if (!isValidCep(form.zip)) return;
    setCepLoading(true);
    const result = await fetchCep(form.zip);
    setCepLoading(false);
    if (!result) {
      toast.info("Não foi possível localizar o CEP. Preencha os campos manualmente.");
      return;
    }
    setForm((prev) => {
      const next = {
        ...prev,
        street: prev.street || result.street,
        district: prev.district || result.district,
        city: prev.city || result.city,
        state: prev.state || result.state,
      };
      saveCheckoutForm(next);
      return next;
    });
  }

  function validateAll(): boolean {
    const keys: (keyof CheckoutFormData)[] = [
      "email",
      "cpf",
      "name",
      "phone",
      "zip",
      "street",
      "number",
      "district",
      "city",
      "state",
    ];
    let ok = true;
    const nextErrors: FieldErrors = {};
    for (const key of keys) {
      const msg = validateField(key, String(form[key] ?? ""));
      if (msg) ok = false;
      if (msg) nextErrors[key] = msg;
    }
    setErrors(nextErrors);
    return ok;
  }

  async function handleSubmit() {
    if (!validateAll()) {
      toast.error("Revise os campos destacados para continuar.");
      return;
    }
    setProcessing(true);

    try {
      const idempotencyKey = crypto.randomUUID();
      const response = await fetch(
        `${import.meta.env["VITE_SUPABASE_URL"]}/functions/v1/mercado-pago-create-payment`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"]}`,
            "X-Idempotency-Key": idempotencyKey,
          },
          body: JSON.stringify({
            items: items.map((i) => ({
              productId: i.product.id, // Need to get product ID from catalog
              variantId: i.line.variantId,
              quantity: i.line.qty,
            })),
            customer: {
              email: form.email,
              cpf: form.cpf,
              name: form.name,
              phone: form.phone,
            },
            shipping: {
              zipCode: form.zip.replace(/\D/g, ""),
              street: form.street,
              number: form.number,
              complement: form.complement,
              district: form.district,
              city: form.city,
              state: form.state.toUpperCase(),
            },
            paymentMethod: method,
            installments: method === "card" ? 1 : undefined,
          }),
        },
      );

      const data = await response.json();
      setProcessing(false);

      if (!response.ok) {
        throw new Error(data.error || "Erro ao processar pagamento");
      }

      if (method === "pix" && data.pix) {
        setPixData(data.pix);
        setShowPixModal(true);
        toast.success("PIX gerado! Escaneie o QR Code ou copie o código.");
      } else if (method === "card") {
        // For card, the payment is processed via Payment Brick
        // The edge function already created the payment with the token
        if (data.orderId) {
          toast.success("Pagamento processado com sucesso!");
          // Redirect to success page
          window.location.href = `/pedido/sucesso?order=${data.orderNumber}`;
        }
      }
    } catch (error) {
      setProcessing(false);
      toast.error("Não foi possível concluir o pagamento.", {
        description: error instanceof Error ? error.message : "Erro desconhecido",
      });
    }
  }

  async function handleCardSubmit(formData: unknown): Promise<void> {
    if (!validateAll()) {
      toast.error("Revise os campos destacados para continuar.");
      return;
    }
    setProcessing(true);
    try {
      const idempotencyKey = crypto.randomUUID();
      const response = await fetch(
        `${import.meta.env["VITE_SUPABASE_URL"]}/functions/v1/mercado-pago-create-payment`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"]}`,
            "X-Idempotency-Key": idempotencyKey,
          },
          body: JSON.stringify({
            items: items.map((i) => ({
              productId: i.product.id,
              variantId: i.line.variantId,
              quantity: i.line.qty,
            })),
            customer: {
              email: form.email,
              cpf: form.cpf,
              name: form.name,
              phone: form.phone,
            },
            shipping: {
              zipCode: form.zip.replace(/\D/g, ""),
              street: form.street,
              number: form.number,
              complement: form.complement,
              district: form.district,
              city: form.city,
              state: form.state.toUpperCase(),
            },
            paymentMethod: "card",
            cardToken: (formData as { token?: string }).token ?? "",
            installments: (formData as { installments?: number }).installments ?? 1,
          }),
        },
      );

      const data = await response.json();
      setProcessing(false);

      if (!response.ok) {
        throw new Error(data.error || "Erro ao processar pagamento");
      }

      if (data.orderId) {
        toast.success("Pagamento aprovado!");
        window.location.href = `/pedido/sucesso?order=${data.orderNumber}`;
      }
    } catch (error) {
      setProcessing(false);
      toast.error("Não foi possível concluir o pagamento.", {
        description: error instanceof Error ? error.message : "Erro desconhecido",
      });
    }
  }

  if (isEmpty) {
    return <EmptyCheckout />;
  }

  // Step progress indicator
  const steps: { id: CheckoutStep; label: string; number: number }[] = [
    { id: "identification", label: "Identificação", number: 1 },
    { id: "delivery", label: "Entrega", number: 2 },
    { id: "payment", label: "Pagamento", number: 3 },
  ];

  return (
    <div className="min-h-screen bg-[#FFFDFC]">
      <CheckoutHeader />

      <div className="container-page pb-16 pt-6 sm:pt-10">
        {/* Título / navegação */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-display text-2xl sm:text-3xl">Checkout</h1>
          <Button asChild variant="ghost" size="sm" className="gap-1.5 text-sm">
            <Link to="/carrinho">
              <ArrowLeft className="size-4" /> Voltar à sacola
            </Link>
          </Button>
        </div>

        {/* Step progress indicator */}
        <div className="mb-8 hidden md:flex items-center justify-between">
          {steps.map((step, index) => (
            <div key={step.id} className="flex items-center">
              <div
                className={cn(
                  "flex h-8 w-8 items-center justify-center rounded-full text-sm font-semibold transition-all duration-300",
                  currentStep === step.id || stepCompletion[step.id]
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground",
                )}
              >
                {stepCompletion[step.id] ? <Check className="size-4" /> : step.number}
              </div>
              <span
                className={cn(
                  "ml-2 text-sm font-medium hidden sm:block",
                  currentStep === step.id || stepCompletion[step.id]
                    ? "text-primary"
                    : "text-muted-foreground",
                )}
              >
                {step.label}
              </span>
              {index < steps.length - 1 && (
                <div
                  className={cn(
                    "ml-4 h-0.5 w-16 transition-colors duration-300",
                    stepCompletion[steps[index + 1].id] || currentStep === steps[index + 1].id
                      ? "bg-primary"
                      : "bg-border",
                  )}
                />
              )}
            </div>
          ))}
        </div>

        <div className="grid gap-8 lg:grid-cols-[minmax(0,1.3fr)_minmax(340px,0.7fr)] lg:gap-8 xl:gap-10">
          {/* Coluna formulário */}
          <div className="order-2 space-y-6 lg:order-1">
            {/* Step 1: Identification */}
            <div
              className={cn(
                "overflow-hidden transition-all duration-300 ease-in-out",
                currentStep === "identification" || currentStep === "delivery" || currentStep === "payment"
                  ? "opacity-100 max-h-[2000px] visible"
                  : "opacity-0 max-h-0 invisible",
              )}
            >
              <IdentificationStep
                form={form}
                errors={errors}
                touched={touched}
                setField={setField}
                markTouched={markTouched}
                onComplete={() => goToStep("delivery")}
                isComplete={isIdentificationComplete}
              />
            </div>

            {/* Step 2: Delivery */}
            <div
              className={cn(
                "overflow-hidden transition-all duration-300 ease-in-out",
                currentStep === "delivery" || currentStep === "payment"
                  ? "opacity-100 max-h-[2000px] visible"
                  : "opacity-0 max-h-0 invisible",
              )}
            >
              <DeliveryStep
                form={form}
                errors={errors}
                touched={touched}
                setField={setField}
                markTouched={markTouched}
                cepLoading={cepLoading}
                handleCepBlur={handleCepBlur}
                subtotal={summary.subtotal}
                onComplete={() => goToStep("payment")}
                isComplete={isDeliveryComplete}
              />
            </div>

            {/* Step 3: Payment */}
            <div
              className={cn(
                "overflow-hidden transition-all duration-300 ease-in-out",
                currentStep === "payment" ? "opacity-100 max-h-[2000px] visible" : "opacity-0 max-h-0 invisible",
              )}
            >
              <PaymentStep
                method={method}
                setMethod={setMethod}
                total={summary.total}
                onCardSubmit={handleCardSubmit}
                payerEmail={form.email}
              />

              <SecurityNote />
            </div>
          </div>

          {/* Coluna resumo */}
          <div className="order-1 lg:order-2">
            <SummaryAside
              items={items}
              setQty={setQty}
              removeFromCart={removeFromCart}
              summary={summary}
              coupon={coupon}
              setCoupon={setCoupon}
              processing={processing}
              onSubmit={handleSubmit}
              favoriteProducts={favoriteProducts}
            />
          </div>
        </div>
      </div>

      <MobileActionBar summary={summary} processing={processing} onSubmit={handleSubmit} />

      <PixModal isOpen={showPixModal} onClose={() => setShowPixModal(false)} pixData={pixData} />

      <CheckoutFooter />
    </div>
  );
}

function MobileActionBar({
  summary,
  processing,
  onSubmit,
}: {
  summary: ReturnType<typeof computeSummary>;
  processing: boolean;
  onSubmit: () => void;
}) {
  return (
    <div className="fixed bottom-0 left-0 right-0 border-t border-border bg-white/95 backdrop-blur-sm p-4 lg:hidden pb-safe">
      <div className="max-w-xl mx-auto flex items-center justify-between gap-3">
        <div className="text-sm">
          <p className="text-muted-foreground">Total</p>
          <p className="font-bold text-lg text-[#1D1921]">{formatPrice(summary.total)}</p>
        </div>
        <Button
          className="w-[160px] h-[52px] text-base font-semibold"
          size="lg"
          disabled={processing}
          onClick={onSubmit}
        >
          {processing ? "Processando..." : "Finalizar compra"}
        </Button>
      </div>
    </div>
  );
}

function PixModal({
  isOpen,
  onClose,
  pixData,
}: {
  isOpen: boolean;
  onClose: () => void;
  pixData: { qrCode?: string; qrCodeBase64?: string; ticketUrl?: string } | null;
}) {
  if (!isOpen || !pixData) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-xl font-semibold text-[#1D1921]">Pague com PIX</h2>
          <button onClick={onClose} className="text-muted-foreground hover:text-[#1D1921]">
            <X className="size-5" />
          </button>
        </div>

        {pixData.qrCodeBase64 && (
          <div className="text-center mb-4">
            <img
              src={`data:image/png;base64,${pixData.qrCodeBase64}`}
              alt="QR Code PIX"
              className="mx-auto max-w-xs"
            />
          </div>
        )}

        {pixData.qrCode && (
          <div className="mb-4">
            <label className="block text-sm font-medium text-[#1D1921] mb-2">Copia e cola</label>
            <div className="relative">
              <textarea
                readOnly
                className="w-full p-3 rounded-lg border border-border bg-[#F8F3FF] font-mono text-sm"
                rows={4}
                value={pixData.qrCode}
              />
              <button
                onClick={() => {
                  navigator.clipboard.writeText(pixData.qrCode!);
                  toast.success("Código copiado!");
                }}
                className="absolute right-2 top-2 text-xs text-primary hover:underline"
              >
                Copiar
              </button>
            </div>
          </div>
        )}

        <div className="space-y-2 text-sm text-muted-foreground">
          <p>Escaneie o QR Code ou use o código acima no app do seu banco.</p>
          <p className="text-xs">O pagamento será confirmado automaticamente.</p>
        </div>

        {pixData.ticketUrl && (
          <a
            href={pixData.ticketUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 block text-center text-sm text-primary hover:underline"
          >
            Ver comprovante no Mercado Pago
          </a>
        )}

        <Button className="mt-6 w-full" onClick={onClose}>
          Fechar
        </Button>
      </div>
    </div>
  );
}

function FieldError({ message }: { message: string | undefined }) {
  if (!message) return null;
  return <p className="mt-1 text-xs text-destructive">{message}</p>;
}

/* ------------------------------ Etapa 1 ------------------------------ */
function IdentificationStep({
  form,
  errors,
  touched,
  setField,
  markTouched,
}: {
  form: CheckoutFormData;
  errors: FieldErrors;
  touched: Partial<Record<keyof CheckoutFormData, boolean>>;
  setField: <K extends keyof CheckoutFormData>(k: K, v: CheckoutFormData[K]) => void;
  markTouched: (k: keyof CheckoutFormData) => void;
}) {
  return (
    <section className="rounded-2xl border border-border bg-white p-5 shadow-soft sm:p-7">
      <StepTitle n={1} title="Identificação" />
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Label htmlFor="checkout-email" className="mb-1.5 block">
            E-mail *
          </Label>
          <Input
            id="checkout-email"
            type="email"
            inputMode="email"
            autoComplete="email"
            placeholder="voce@email.com"
            value={form.email}
            onChange={(e) => setField("email", e.target.value)}
            onBlur={() => markTouched("email")}
            className={cn(errors.email && "border-destructive")}
          />
          {touched.email || errors.email ? <FieldError message={errors.email} /> : null}
        </div>

        <div>
          <Label htmlFor="checkout-cpf" className="mb-1.5 block">
            CPF *
          </Label>
          <Input
            id="checkout-cpf"
            inputMode="numeric"
            autoComplete="off"
            placeholder="000.000.000-00"
            value={form.cpf}
            onChange={(e) => setField("cpf", maskCpf(e.target.value))}
            onBlur={() => markTouched("cpf")}
            className={cn(errors.cpf && "border-destructive")}
          />
          {touched.cpf || errors.cpf ? <FieldError message={errors.cpf} /> : null}
        </div>

        <div>
          <Label htmlFor="checkout-phone" className="mb-1.5 block">
            Telefone / WhatsApp *
          </Label>
          <Input
            id="checkout-phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="(61) 99999-9999"
            value={form.phone}
            onChange={(e) => setField("phone", maskPhone(e.target.value))}
            onBlur={() => markTouched("phone")}
            className={cn(errors.phone && "border-destructive")}
          />
          {touched.phone || errors.phone ? <FieldError message={errors.phone} /> : null}
        </div>

        <div className="sm:col-span-2">
          <Label htmlFor="checkout-name" className="mb-1.5 block">
            Nome completo *
          </Label>
          <Input
            id="checkout-name"
            autoComplete="name"
            placeholder="Seu nome completo"
            value={form.name}
            onChange={(e) => setField("name", e.target.value)}
            onBlur={() => markTouched("name")}
            className={cn(errors.name && "border-destructive")}
          />
          {touched.name || errors.name ? <FieldError message={errors.name} /> : null}
        </div>

        <div className="sm:col-span-2 mt-2 flex items-start gap-2.5">
          <Checkbox
            id="checkout-newsletter"
            checked={form.newsletter}
            onCheckedChange={(v) => setField("newsletter", v === true)}
          />
          <label
            htmlFor="checkout-newsletter"
            className="text-sm leading-snug text-muted-foreground"
          >
            Quero receber novidades e ofertas da Flor Leve
          </label>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------ Etapa 2 ------------------------------ */
function DeliveryStep({
  form,
  errors,
  touched,
  setField,
  markTouched,
  cepLoading,
  handleCepBlur,
  subtotal,
}: {
  form: CheckoutFormData;
  errors: FieldErrors;
  touched: Partial<Record<keyof CheckoutFormData, boolean>>;
  setField: <K extends keyof CheckoutFormData>(k: K, v: CheckoutFormData[K]) => void;
  markTouched: (k: keyof CheckoutFormData) => void;
  cepLoading: boolean;
  handleCepBlur: () => void;
  subtotal: number;
}) {
  return (
    <section className="rounded-2xl border border-border bg-white p-5 shadow-soft sm:p-7">
      <StepTitle n={2} title="Entrega" />
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="checkout-zip" className="mb-1.5 block">
            CEP *
          </Label>
          <Input
            id="checkout-zip"
            inputMode="numeric"
            autoComplete="postal-code"
            placeholder="00000-000"
            value={form.zip}
            onChange={(e) => setField("zip", maskCep(e.target.value))}
            onBlur={() => {
              markTouched("zip");
              void handleCepBlur();
            }}
            className={cn(errors.zip && "border-destructive")}
          />
          {cepLoading ? (
            <p className="mt-1 text-xs text-muted-foreground">Consultando endereço...</p>
          ) : null}
          {touched.zip || errors.zip ? <FieldError message={errors.zip} /> : null}
        </div>

        <div>
          <Label htmlFor="checkout-street" className="mb-1.5 block">
            Endereço *
          </Label>
          <Input
            id="checkout-street"
            autoComplete="street-address"
            placeholder="Rua, avenida..."
            value={form.street}
            onChange={(e) => setField("street", e.target.value)}
            onBlur={() => markTouched("street")}
            className={cn(errors.street && "border-destructive")}
          />
          {touched.street || errors.street ? <FieldError message={errors.street} /> : null}
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <Label htmlFor="checkout-number" className="mb-1.5 block">
              Número *
            </Label>
            <Input
              id="checkout-number"
              autoComplete="off"
              placeholder="123"
              value={form.number}
              onChange={(e) => setField("number", e.target.value)}
              onBlur={() => markTouched("number")}
              className={cn(errors.number && "border-destructive")}
            />
            {touched.number || errors.number ? <FieldError message={errors.number} /> : null}
          </div>
          <div>
            <Label htmlFor="checkout-complement" className="mb-1.5 block">
              Complemento
            </Label>
            <Input
              id="checkout-complement"
              autoComplete="off"
              placeholder="Apto, bloco..."
              value={form.complement}
              onChange={(e) => setField("complement", e.target.value)}
            />
          </div>
        </div>

        <div>
          <Label htmlFor="checkout-district" className="mb-1.5 block">
            Bairro *
          </Label>
          <Input
            id="checkout-district"
            autoComplete="address-level2"
            placeholder="Seu bairro"
            value={form.district}
            onChange={(e) => setField("district", e.target.value)}
            onBlur={() => markTouched("district")}
            className={cn(errors.district && "border-destructive")}
          />
          {touched.district || errors.district ? <FieldError message={errors.district} /> : null}
        </div>

        <div className="grid grid-cols-[1.6fr_1fr] gap-4">
          <div>
            <Label htmlFor="checkout-city" className="mb-1.5 block">
              Cidade *
            </Label>
            <Input
              id="checkout-city"
              autoComplete="address-level2"
              placeholder="Sua cidade"
              value={form.city}
              onChange={(e) => setField("city", e.target.value)}
              onBlur={() => markTouched("city")}
              className={cn(errors.city && "border-destructive")}
            />
            {touched.city || errors.city ? <FieldError message={errors.city} /> : null}
          </div>
          <div>
            <Label htmlFor="checkout-state" className="mb-1.5 block">
              Estado *
            </Label>
            <Input
              id="checkout-state"
              maxLength={2}
              autoComplete="address-level1"
              placeholder="UF"
              value={form.state}
              onChange={(e) =>
                setField("state", onlyDigits(e.target.value).toUpperCase().slice(0, 2))
              }
              onBlur={() => markTouched("state")}
              className={cn(errors.state && "border-destructive")}
            />
            {touched.state || errors.state ? <FieldError message={errors.state} /> : null}
          </div>
        </div>
      </div>

      <ShippingInfo subtotal={subtotal} />
    </section>
  );
}

function ShippingInfo({ subtotal }: { subtotal: number }) {
  const shipping = computeShipping(subtotal);
  return (
    <div className="mt-6 flex items-center gap-3 rounded-xl border border-[#E3EDE7] bg-[#F7FAF8] p-3.5">
      <Truck className="size-5 shrink-0 text-[#15803D]" />
      <div className="text-[13px]">
        <p className="font-medium text-[#5A6570]">Entrega</p>
        {shipping === 0 ? (
          <p className="font-semibold text-[#15803D]">
            {subtotal === 0 ? "Frete grátis" : "Frete grátis "}
          </p>
        ) : (
          <p className="font-semibold text-[#1D1921]">Frete padrão · {formatPrice(shipping)}</p>
        )}
      </div>
    </div>
  );
}

/* ------------------------------ Etapa 3 ------------------------------ */
function PaymentStep({
  method,
  setMethod,
  total,
  onCardSubmit,
  payerEmail,
}: {
  method: "pix" | "card";
  setMethod: (m: "pix" | "card") => void;
  total: number;
  onCardSubmit: (formData: unknown) => Promise<void>;
  payerEmail: string;
}) {
  return (
    <section className="rounded-2xl border border-border bg-white p-5 shadow-soft sm:p-7">
      <StepTitle n={3} title="Pagamento" />

      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <PaymentCard
          active={method === "pix"}
          onClick={() => setMethod("pix")}
          icon={<QrCode className="size-5" />}
          title="PIX"
          subtitle="Pagamento rápido e seguro."
          badge={false}
          value={total}
        />
        <PaymentCard
          active={method === "card"}
          onClick={() => setMethod("card")}
          icon={<CreditCard className="size-5" />}
          title="Cartão de crédito"
          subtitle="Pague em até 12x sem juros."
          badge={false}
          value={total}
        />
      </div>

      {method === "card" && (
        <div className="mt-6">
          <Payment
            initialization={{ amount: total, payer: { email: payerEmail } }}

            customization={
              {
                visual: {
                  style: {
                    primaryColor: "#7C3AED",
                  },
                },
                paymentMethods: {
                  creditCard: "all",
                  debitCard: "all",
                },
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
              } as any
            }
            onSubmit={onCardSubmit}
          />
        </div>
      )}

      <div className="mt-4 rounded-xl border border-[#EFEAF6] bg-[#FBF9FE] p-3.5 text-[13px] text-[#5A6570]">
        <p className="flex items-start gap-2">
          <Lock className="mt-0.5 size-4 shrink-0 text-primary" />
          <span>
            O processamento do pagamento é feito pelo Mercado Pago. Jamais armazenamos os dados
            completos do seu cartão.
          </span>
        </p>
      </div>

      <div className="mt-4 text-[13px] text-muted-foreground">
        <p className="font-medium text-[#1D1921]">{formatPrice(total)}</p>
        <p className="mt-0.5">{installment(total)}</p>
      </div>
    </section>
  );
}

function PaymentCard({
  active,
  onClick,
  icon,
  title,
  subtitle,
  badge,
  value,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  badge?: string | number | false;
  value: number;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={cn(
        "relative flex items-start gap-3 rounded-xl border-2 p-4 text-left transition-colors",
        active ? "border-primary bg-[#F8F3FF]" : "border-[#E9E1F1] bg-white hover:border-[#CFC6DD]",
      )}
    >
      {active ? (
        <span className="absolute right-3 top-3 grid size-5 place-items-center rounded-full bg-primary text-white">
          <svg viewBox="0 0 20 20" fill="currentColor" className="size-3">
            <path
              fillRule="evenodd"
              d="M16.7 5.3a1 1 0 0 1 0 1.4l-7 7a1 1 0 0 1-1.4 0l-3-3a1 1 0 1 1 1.4-1.4L9 11.6l6.3-6.3a1 1 0 0 1 1.4 0Z"
              clipRule="evenodd"
            />
          </svg>
        </span>
      ) : null}
      <span
        className={cn(
          "grid size-10 shrink-0 place-items-center rounded-lg",
          active ? "bg-primary/10 text-primary" : "bg-[#F4EFFA] text-[#7D728A]",
        )}
      >
        {icon}
      </span>
      <span>
        <span className="flex items-center gap-2 text-sm font-semibold text-[#1D1921]">
          {title}
          {badge ? (
            <span className="rounded-full bg-[#E83E8C] px-2 py-0.5 text-[10px] font-bold text-white">
              {badge}
            </span>
          ) : null}
        </span>
        <span className="mt-0.5 block text-xs text-muted-foreground">{subtitle}</span>
      </span>
    </button>
  );
}

/* ------------------------------ Segurança ------------------------------ */
function SecurityNote() {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-[#EFEAF6] bg-[#FBF9FE] p-4 text-[13px] text-[#5A6570]">
      <ShieldCheck className="size-5 shrink-0 text-[#15803D]" />
      <p>
        <span className="font-semibold text-[#1D1921]">Compra segura.</span> Seus dados são
        protegidos durante o processamento do pagamento.
      </p>
    </div>
  );
}

/* ------------------------------ Resumo ------------------------------ */
function SummaryAside({
  items,
  setQty,
  removeFromCart,
  summary,
  coupon,
  setCoupon,
  processing,
  onSubmit,
  favoriteProducts,
}: {
  items: ResolvedItem[];
  setQty: (slug: string, qty: number, variantId?: string | null) => void;
  removeFromCart: (slug: string, variantId?: string | null) => void;
  summary: ReturnType<typeof computeSummary>;
  coupon: string;
  setCoupon: (v: string) => void;
  processing: boolean;
  onSubmit: () => void;
  favoriteProducts: Array<{
    id: string;
    slug: string;
    name: string;
    price: number;
    image?: string | null;
  }>;
}) {
  const [couponApplied, setCouponApplied] = useState(false);

  function applyCoupon() {
    if (!coupon.trim()) return;
    // Cupons ainda não possuem backend real no projeto. Não simulamos desconto.
    toast.info("Cupom não aplicado: a aplicação de cupons ainda não está conectada.");
  }

  return (
    <div className="rounded-2xl border border-border bg-white p-5 shadow-soft sm:p-6 lg:sticky lg:top-6">
      <h2 className="flex items-center justify-between text-lg">
        <span className="font-display">Resumo do pedido</span>
        <span className="flex items-center gap-1 rounded-full bg-[#F8F3FF] px-2.5 py-1 text-xs font-medium text-primary">
          <ShoppingBag className="size-3.5" />
          {items.length} {items.length === 1 ? "item" : "itens"}
        </span>
      </h2>

      <ul className="mt-4 divide-y divide-border">
        {items.map(({ line, product }) => {
          const unit =
            line.variantPrice != null && line.variantPrice > 0 ? line.variantPrice : product.price;
          return (
            <li key={`${product.slug}-${line.variantId ?? "default"}`} className="flex gap-3 py-4">
              <div className="w-16 shrink-0">
                <MediaSlot
                  ratio={1}
                  rounded="lg"
                  imageSrc={product.image || undefined}
                  alt={product.name}
                  fit="contain"
                  className="!bg-white"
                />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-[#1D1921]">{product.name}</p>
                {line.variantTitle ? (
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {line.variantTitle}
                    {line.variantSku ? ` · ${line.variantSku}` : ""}
                  </p>
                ) : null}
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {line.qty}x {formatPrice(unit)}
                </p>
                <div className="mt-2 flex items-center gap-2">
                  <div className="flex items-center rounded-full border border-border">
                    <button
                      type="button"
                      aria-label="Diminuir quantidade"
                      onClick={() => setQty(product.slug, line.qty - 1, line.variantId)}
                      className="grid size-7 place-items-center rounded-full hover:bg-accent"
                    >
                      <Minus className="size-3.5" />
                    </button>
                    <span className="w-6 text-center text-sm">{line.qty}</span>
                    <button
                      type="button"
                      aria-label="Aumentar quantidade"
                      onClick={() => setQty(product.slug, line.qty + 1, line.variantId)}
                      className="grid size-7 place-items-center rounded-full hover:bg-accent"
                    >
                      <Plus className="size-3.5" />
                    </button>
                  </div>
                  <button
                    type="button"
                    aria-label={`Remover ${product.name}`}
                    onClick={() => {
                      removeFromCart(product.slug, line.variantId);
                      toast("Produto removido");
                    }}
                    className="grid size-7 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
              </div>
              <div className="text-right text-sm font-semibold text-[#1D1921]">
                {formatPrice(unit * line.qty)}
              </div>
            </li>
          );
        })}
      </ul>

      {/* Cupom */}
      <div className="mt-3 flex gap-2">
        <Input
          aria-label="Cupom de desconto"
          placeholder="Digite seu cupom"
          value={coupon}
          onChange={(e) => setCoupon(e.target.value)}
          className="h-10"
        />
        <Button
          type="button"
          variant="outline"
          className="h-10 shrink-0"
          onClick={applyCoupon}
          disabled={couponApplied}
        >
          Aplicar
        </Button>
      </div>

      {/* Produtos favoritos / Sugestões */}
      {favoriteProducts.length > 0 && (
        <div className="mt-6">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-[#1D1921]">
            <Heart className="size-4 text-[#E83E8C]" />
            Seus favoritos
          </h3>
          <p className="mt-1 text-xs text-muted-foreground">Adicione à sua compra</p>
          <div className="mt-3 space-y-2">
            {favoriteProducts.map((product) => (
              <button
                key={product.id}
                type="button"
                onClick={() => toast.info("Adicione pela página do produto")}
                className="flex gap-3 w-full p-2 rounded-lg border border-border hover:bg-[#F8F3FF] transition-colors text-left"
              >
                <MediaSlot
                  ratio={1}
                  rounded="md"
                  imageSrc={product.image || undefined}
                  alt={product.name}
                  fit="contain"
                  className="w-12 h-12 shrink-0 !bg-white"
                />
                <div className="flex-1 min-w-0">
                  <p className="truncate text-sm font-medium text-[#1D1921]">{product.name}</p>
                  <p className="text-xs text-muted-foreground">{formatPrice(product.price)}</p>
                </div>
                <Button size="sm" variant="ghost" className="h-8 p-0">
                  <span className="text-xs">Adicionar</span>
                </Button>
              </button>
            ))}
          </div>
        </div>
      )}

      <dl className="mt-4 space-y-2 border-t border-border pt-4 text-sm">
        <div className="flex justify-between">
          <dt className="text-muted-foreground">Subtotal</dt>
          <dd>{formatPrice(summary.subtotal)}</dd>
        </div>
        {summary.discount > 0 ? (
          <div className="flex justify-between text-[#15803D]">
            <dt>Desconto</dt>
            <dd>- {formatPrice(summary.discount)}</dd>
          </div>
        ) : null}
        <div className="flex justify-between">
          <dt className="text-muted-foreground">Frete</dt>
          <dd>{summary.shipping === 0 ? "Grátis" : formatPrice(summary.shipping)}</dd>
        </div>
        <div className="flex justify-between border-t border-border pt-3 text-base font-bold text-[#1D1921]">
          <dt>Total</dt>
          <dd>{formatPrice(summary.total)}</dd>
        </div>
      </dl>

      <Button
        className="mt-5 h-[56px] w-full text-base font-semibold"
        size="lg"
        disabled={processing}
        onClick={onSubmit}
      >
        {processing ? "Processando..." : "Finalizar compra"}
      </Button>
    </div>
  );
}

/* ------------------------------ Etapa título ------------------------------ */
function StepTitle({ n, title }: { n: number; title: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="grid size-7 place-items-center rounded-full bg-primary text-sm font-bold text-white">
        {n}
      </span>
      <h2 className="text-lg font-semibold text-[#1D1921]">{title}</h2>
    </div>
  );
}

/* ------------------------------ Header/Footer checkout ------------------------------ */
function CheckoutHeader() {
  return (
    <header className="border-b border-border bg-white">
      <div className="container-page flex h-16 items-center justify-between">
        <Logo />
        <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <Lock className="size-3.5 text-primary" /> Compra segura
        </span>
      </div>
    </header>
  );
}

function CheckoutFooter() {
  return (
    <footer className="border-t border-border bg-white">
      <div className="container-page flex flex-col items-center justify-between gap-3 py-6 text-xs text-muted-foreground sm:flex-row">
        <p>© {new Date().getFullYear()} Flor Leve. Todos os direitos reservados.</p>
        <nav
          aria-label="Links do checkout"
          className="flex flex-wrap items-center justify-center gap-4"
        >
          <Link to="/contato" className="transition-colors hover:text-primary">
            Contato
          </Link>
          <Link to="/politica-de-privacidade" className="transition-colors hover:text-primary">
            Privacidade
          </Link>
          <Link to="/termos-de-uso" className="transition-colors hover:text-primary">
            Termos
          </Link>
          <Link to="/carrinho" className="transition-colors hover:text-primary">
            Sacola
          </Link>
        </nav>
      </div>
    </footer>
  );
}

/* ------------------------------ Estado vazio ------------------------------ */
function EmptyCheckout() {
  return (
    <div className="flex min-h-screen flex-col bg-[#FFFDFC]">
      <CheckoutHeader />
      <div className="container-page flex flex-1 items-center justify-center py-16">
        <div className="w-full max-w-md rounded-2xl border border-border bg-white p-10 text-center shadow-soft">
          <div className="mx-auto grid size-14 place-items-center rounded-full bg-[#F8F3FF] text-primary">
            <ShoppingBag className="size-7" />
          </div>
          <h1 className="mt-5 text-xl font-semibold text-[#1D1921]">Sua sacola está vazia</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Adicione produtos à sua sacola antes de finalizar o pedido.
          </p>
          <Button asChild className="mt-6 w-full">
            <Link to="/produtos">Continuar comprando</Link>
          </Button>
        </div>
      </div>
      <CheckoutFooter />
    </div>
  );
}
