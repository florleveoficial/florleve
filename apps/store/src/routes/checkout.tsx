import { PaymentAttempt } from "@/lib/payment-attempt";
import { getEffectivePayerEmail, getEffectiveCardPayer } from "@/lib/mercado-pago-payer";
import { ensureMercadoPagoDeviceScript, getMercadoPagoDeviceId } from "@/lib/mercado-pago-device";
import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import { useCallback, useMemo, useState, useEffect, useRef } from "react";
import { toast } from "sonner";
import { useStore } from "@florleve/shared/lib/store";
import { useAuth } from "@florleve/shared/lib/auth";
import { supabase } from "@florleve/shared/integrations/supabase/client";
import { getProductsBySlugs } from "@florleve/shared/lib/catalog-db";
import type { Product } from "@florleve/shared/lib/catalog";
import {
  fetchCep,
  isValidCep,
  isValidCpf,
  isValidEmail,
  isValidPhone,
  isValidUf,
  maskCep,
  onlyDigits,
  readCheckoutForm,
  saveCheckoutForm,
  type CheckoutFormData,
  resolveVariant,
  readCheckoutDraft,
  saveCheckoutDraft,
  clearCheckoutDraft,
  type CheckoutDraft,
  type CepLookupResult,
  type ShippingAddressData,
  validateShippingAddress,
  normalizeStreet,
  type ResolvedItem,
  computeSummary,
  resolveUnitPrice,
} from "@/lib/checkout";
import { cn } from "@florleve/shared/lib/utils";
import {
  normalizeCouponCodeLocal,
  validateCouponCheckout,
  type CheckoutCouponItem,
} from "@florleve/shared/lib/coupons-db";
import { getStoreSettings } from "@florleve/shared/lib/settings-db";
import { getPublishedStoreReviews } from "@florleve/shared/lib/store-reviews-db";
import {
  getAllActiveOrderBumps,
  type OrderBump,
} from "@florleve/shared/lib/order-bumps-db";
import { initMercadoPago } from "@mercadopago/sdk-react";
import {
  getCheckoutAttribution,
  getCheckoutSessionId,
  markCheckoutConverted,
  upsertCheckoutSession,
} from "@/lib/checkout-sessions";
import { StepTitle } from "./checkout/ui/-StepTitle";
import { IdentificationStep } from "./checkout/ui/-IdentificationStep";
import { DeliveryStep } from "./checkout/ui/-DeliveryStep";
import { PaymentStep } from "./checkout/ui/-PaymentStep";
import { SummaryAside } from "./checkout/ui/-SummaryAside";
import { CheckoutHeader } from "./checkout/ui/-CheckoutHeader";
import { CheckoutFooter } from "./checkout/ui/-CheckoutFooter";
import { EmptyCheckout } from "./checkout/ui/-EmptyCheckout";
import { CheckoutStoreReviews } from "./checkout/ui/-CheckoutStoreReviews";
import { Check } from "lucide-react";
import { cardPaymentMessage, safeBrickErrorValue } from "./checkout/-utils";

let initializedMercadoPagoPublicKey: string | null = null;

export const Route = createFileRoute("/checkout")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Checkout — Flor Leve" },
      { name: "description", content: "Finalize sua compra na Flor Leve." },
      { name: "robots", content: "noindex" },
    ],
  }),
  loader: async () => {
    const { data } = await supabase.auth.getSession();
    if (!data.session) {
      return { products: [] as Product[], storeReviews: [], orderBumps: [] as OrderBump[] };
    }
    const [storeReviews, orderBumps] = await Promise.all([
      getPublishedStoreReviews(),
      getAllActiveOrderBumps().catch((err) => {
        console.error("[Checkout loader] getAllActiveOrderBumps failed:", err);
        return [] as OrderBump[];
      }),
    ]);

    // Busca somente os produtos do carrinho + produtos das ofertas (order
    // bumps). Antes: catálogo inteiro (getPublicProducts) em toda visita.
    let cartSlugs: string[] = [];
    try {
      const raw = typeof window !== "undefined" ? localStorage.getItem("florleve.cart") : null;
      if (raw) {
        const cart = JSON.parse(raw) as Array<{ slug: string }>;
        cartSlugs = [...new Set(cart.map((l) => l.slug).filter(Boolean))];
      }
    } catch {
      cartSlugs = [];
    }
    const bumpSlugs = orderBumps
      .map((bump) => bump.product?.slug)
      .filter((slug): slug is string => Boolean(slug));
    const slugs = [...new Set([...cartSlugs, ...bumpSlugs])];
    const products = slugs.length > 0 ? await getProductsBySlugs(slugs) : [];

    return { products, storeReviews, orderBumps };
  },
  component: CheckoutRoute,
});

function CheckoutRoute() {
  const { user, loading } = useAuth();
  if (loading) return <p role="status" className="p-6 text-center">Carregando...</p>;
  if (!user) return <Navigate to="/conta" search={{ redirect: "/checkout" }} replace />;
  return <CheckoutPage />;
}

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
type SavedAddress = Pick<
  CheckoutFormData,
  "recipient" | "zip" | "street" | "number" | "complement" | "district" | "city" | "state"
> & { id: string; cepData: ShippingAddressData };
type ShippingMethod = "economic" | "fast";
const FAST_SHIPPING_COST = 15.32;
const PIX_PAYMENT_STORAGE_KEY = "florleve.checkout.pix-payment";

// Cupom validado no backend. O desconto exibido vem do servidor e o valor
// cobrado no Mercado Pago é recalculado do zero pelo backend no pagamento.
export type AppliedCoupon = {
  code: string;
  discountAmount: number;
};

type PixPaymentData = {
  orderId?: string;
  orderNumber?: string;
  paymentId?: string | null;
  transactionId?: string | null;
  orderIdMp?: string;
  createdAt?: string;
  qrCode?: string;
  qrCodeBase64?: string;
  ticketUrl?: string;
};

type BoletoPaymentData = {
  orderId: string;
  orderNumber: string;
  paymentId: string;
  total: number;
  expirationDate: string | null;
  barcode: string | null;
  boletoUrl: string | null;
  status: string;
};

function readStoredPixPayment(): PixPaymentData | null {
  if (typeof window === "undefined") return null;
  try {
    const value = localStorage.getItem(PIX_PAYMENT_STORAGE_KEY);
    return value ? (JSON.parse(value) as PixPaymentData) : null;
  } catch {
    return null;
  }
}

function CheckoutPage() {
  const loader = Route.useLoaderData();
  const {
    cart,
    setQty,
    removeFromCart,
    removeOrderBump,
    clearCart,
    addToCart,
    hydrated: cartHydrated,
  } = useStore();
  const initialDraft = readCheckoutDraft();
  const [form, setForm] = useState<CheckoutFormData>(() =>
    initialDraft?.form ? { ...readCheckoutForm(), ...initialDraft.form } : readCheckoutForm(),
  );
  const [errors, setErrors] = useState<FieldErrors>({});
  const [touched, setTouched] = useState<Partial<Record<keyof CheckoutFormData, boolean>>>({});
  const [cepLoading, setCepLoading] = useState(false);
  const [cepStatus, setCepStatus] = useState<
    "idle" | "loading" | "found" | "not_found" | "unavailable" | "manual"
  >(initialDraft?.cepStatus ?? "idle");
  const [cepData, setCepData] = useState<ShippingAddressData | null>(initialDraft?.cepData ?? null);
  const cepRequestId = useRef(0);
  const cepAbortController = useRef<AbortController | null>(null);
  const [method, setMethod] = useState<"pix" | "card" | "boleto" | null>(
    initialDraft?.paymentMethod ?? null,
  );
  const [coupon, setCoupon] = useState(initialDraft?.coupon ?? "");
  const [appliedCoupon, setAppliedCoupon] = useState<AppliedCoupon | null>(
    initialDraft?.appliedCoupon ?? null,
  );
  const [couponValidating, setCouponValidating] = useState(false);
  const [processing, setProcessing] = useState(false);
  const cardAttempt = useRef(new PaymentAttempt());
  const [pixData, setPixData] = useState<PixPaymentData | null>(() => readStoredPixPayment());
  const [boletoData, setBoletoData] = useState<BoletoPaymentData | null>(null);
  const [addresses, setAddresses] = useState<SavedAddress[]>(() => initialDraft?.addresses ?? []);
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(
    initialDraft?.selectedAddressId ?? null,
  );
  const [shippingMethod, setShippingMethod] = useState<ShippingMethod | null>(
    initialDraft?.shippingMethod ?? "economic",
  );
  const [mercadoPagoReady, setMercadoPagoReady] = useState(false);
  const [mercadoPagoInitError, setMercadoPagoInitError] = useState(false);
  // Produtos adicionados ao carrinho após o loader (ex.: outra aba): busca
  // complementar somente dos slugs ausentes, preservando a resolução anterior.
  const [extraProducts, setExtraProducts] = useState<Product[]>([]);
  const allProducts = useMemo(
    () => [...loader.products, ...extraProducts.filter((p) => !loader.products.some((l) => l.slug === p.slug))],
    [loader.products, extraProducts],
  );
  const [cardReady, setCardReady] = useState(false);
  const [brickMountKey, setBrickMountKey] = useState(0);
  const handleCardReady = useCallback(() => {
    setCardReady(true);
    setMercadoPagoInitError(false);

  }, []);
  const handleCardError = useCallback((error: unknown) => {
    setCardReady(false);
    console.error("[MP-BRICK] error", error);
  }, []);
  const handlePaymentMethodChange = useCallback((nextMethod: "pix" | "card" | "boleto") => {
    setMethod(nextMethod);
    setCardReady(false);
    if (nextMethod !== "card") {

    }
  }, []);

  const initializeMercadoPago = useCallback(() => {
    const publicKey = String(import.meta.env["VITE_MERCADO_PAGO_PUBLIC_KEY"] ?? "").trim();

    if (!publicKey) {
      console.error("[MP-BRICK] public key not configured");
      setMercadoPagoInitError(true);
      return;
    }
    try {
      if (initializedMercadoPagoPublicKey === publicKey) {

        setMercadoPagoReady(true);
        setMercadoPagoInitError(false);
        return;
      }
      initMercadoPago(publicKey);
      initializedMercadoPagoPublicKey = publicKey;
      setMercadoPagoReady(true);
      setMercadoPagoInitError(false);

    } catch (error) {
      console.error("[MP-BRICK] SDK init failed", error);
      setMercadoPagoInitError(true);
    }
  }, []);

  // Initialize Mercado Pago SDK
  useEffect(() => {
    initializeMercadoPago();
    ensureMercadoPagoDeviceScript();
  }, [initializeMercadoPago]);

  const items: ResolvedItem[] = useMemo(() => {
    return cart
      .map((line) => {
        const product = allProducts.find((p) => p.slug === line.slug);
        return product ? { line, product } : null;
      })
      .filter(
        (v): v is { line: ResolvedItem["line"]; product: ResolvedItem["product"] } => v !== null,
      )
      .map(({ line, product }) => ({ line, product, variant: resolveVariant(product, line) }));
  }, [cart, allProducts]);

  useEffect(() => {
    const known = new Set(allProducts.map((p) => p.slug));
    const missing = [...new Set(cart.map((line) => line.slug).filter((s) => !known.has(s)))];
    if (!missing.length) return;
    let cancelled = false;
    void getProductsBySlugs(missing).then((fetched) => {
      if (!cancelled && fetched.length) setExtraProducts((prev) => [...prev, ...fetched.filter((p) => !prev.some((e) => e.slug === p.slug))]);
    });
    return () => {
      cancelled = true;
    };
  }, [cart, allProducts]);

  const summary = useMemo(
    () =>
      computeSummary(
        items,
        shippingMethod === "fast" ? FAST_SHIPPING_COST : 0,
        appliedCoupon?.discountAmount ?? 0,
      ),
    [appliedCoupon, items, shippingMethod],
  );
  const originalPrice = useMemo(
    () =>
      items.reduce((total, item) => {
        const unit = resolveUnitPrice(item);
        const original = item.variant?.compareAtPrice ?? item.product.oldPrice;
        return total + (original != null && original > unit ? original : unit) * item.line.qty;
      }, 0),
    [items],
  );
  // IDs dos order bumps marcados (linhas do carrinho com orderBumpId).
  // A seleção sobrevive à troca de método de pagamento (mesma sessão).
  const selectedBumpIds = useMemo(
    () => new Set(cart.map((line) => line.orderBumpId).filter((id): id is string => Boolean(id))),
    [cart],
  );

  const toggleOrderBump = useCallback(
    (bump: OrderBump) => {
      if (!bump.product) return;
      const line = cart.find((l) => (l.orderBumpId ?? null) === bump.id);
      if (line) {
        // Remove SOMENTE a linha do bump (nunca a linha normal do produto).
        removeOrderBump(line.slug, bump.id);
        toast("Oferta removida do pedido.");
      } else {
        addToCart(bump.product.slug, 1, undefined, {
          id: bump.id,
          price: bump.sale_price,
        });
        toast.success("Oferta adicionada ao pedido.");
      }
    },
    [addToCart, cart, removeOrderBump],
  );

  const isEmpty = items.length === 0;

  const shippingCostValue = shippingMethod === "fast" ? FAST_SHIPPING_COST : 0;

  const buildCouponItems = useCallback(
    (): CheckoutCouponItem[] =>
      items.map((i) => ({
        productId: i.product.id,
        variantId: i.line.variantId ?? null,
        quantity: i.line.qty,
        orderBumpId: i.line.orderBumpId ?? null,
      })),
    [items],
  );

  const applyCoupon = useCallback(async () => {
    const code = normalizeCouponCodeLocal(coupon);
    if (!code) {
      toast.error("Digite seu cupom.");
      return;
    }
    setCouponValidating(true);
    try {
      const result = await validateCouponCheckout(code, buildCouponItems(), shippingCostValue);
      if (!result.valid) {
        toast.error(result.message);
        return;
      }
      setAppliedCoupon({ code: result.code, discountAmount: result.discountAmount });
      setCoupon(result.code);
      toast.success(`Cupom ${result.code} aplicado com sucesso.`);
    } catch {
      toast.error("Não foi possível validar o cupom. Tente novamente.");
    } finally {
      setCouponValidating(false);
    }
  }, [buildCouponItems, coupon, shippingCostValue]);

  const removeCoupon = useCallback(() => {
    setAppliedCoupon(null);
    setCoupon("");
    toast("Cupom removido.");
  }, []);

  // Revalida o cupom no backend quando carrinho ou frete mudam (e no refresh,
  // via draft restaurado): o desconto exibido acompanha o subtotal real.
  // Falha de rede mantém o cupom; invalidez comprovada remove com aviso.
  // (Efeito declarado após isHydrated — ver abaixo.)
  const appliedCouponCode = appliedCoupon?.code ?? null;

  const [currentStep, setCurrentStep] = useState<CheckoutStep>(
    initialDraft?.currentStep ?? "identification",
  );
  const [isHydrated, setIsHydrated] = useState(false);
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
    const selected = addresses.find((address) => address.id === selectedAddressId);
    const validation = validateShippingAddress(form, {
      cepData: selected?.cepData ?? cepData,
      cepStatus,
    });
    return (
      shippingMethod !== null &&
      selectedAddressId !== null &&
      Boolean(form.recipient.trim()) &&
      validation.valid
    );
  }, [addresses, cepData, cepStatus, form, selectedAddressId, shippingMethod]);

  function getDeliveryValidation() {
    const selected = addresses.find((address) => address.id === selectedAddressId);
    return validateShippingAddress(form, {
      cepData: selected?.cepData ?? cepData,
      cepStatus,
    });
  }

  function validateDeliveryAddress(): boolean {
    const validation = getDeliveryValidation();
    const recipientError = validateField("recipient", form.recipient);
    const addressKeys = ["zip", "street", "number", "district", "city", "state"] as const;
    setErrors((prev) => {
      const next = { ...prev };
      addressKeys.forEach((key) => delete next[key]);
      return { ...next, ...validation.errors };
    });
    return validation.valid && !recipientError;
  }

  useEffect(() => {
    let restoredStep = currentStep;
    if (!isIdentificationComplete) restoredStep = "identification";
    else if (restoredStep === "payment" && !isDeliveryComplete) restoredStep = "delivery";
    if (form.phone && !isValidPhone(form.phone)) {
      setTouched((prev) => ({ ...prev, phone: true }));
      setErrors((prev) => ({ ...prev, phone: "Informe um celular/WhatsApp válido." }));
    }
    setCurrentStep(restoredStep);
    setIsHydrated(true);
    // The initial state is read synchronously from sessionStorage before render.
    // This effect only downgrades an invalid restored step.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!isHydrated) return;
    saveCheckoutDraft({
      version: 1,
      currentStep,
      form,
      addresses,
      selectedAddressId,
      shippingMethod,
      coupon,
      appliedCoupon,
      cepStatus,
      cepData,
      paymentMethod: method,
      cart,
    });
  }, [
    addresses,
    appliedCoupon,
    cart,
    cepData,
    cepStatus,
    coupon,
    currentStep,
    form,
    isHydrated,
    method,
    selectedAddressId,
    shippingMethod,
  ]);

  useEffect(() => {
    if (!isHydrated || !cartHydrated || isEmpty) return;
    const timer = window.setTimeout(() => {
      void upsertCheckoutSession({
        cartItems: cart,
        cartTotal: summary.total,
        step: currentStep,
        email: form.email,
        phone: form.phone,
      });
    }, 800);
    return () => window.clearTimeout(timer);
  }, [cart, cartHydrated, currentStep, form.email, form.phone, isEmpty, isHydrated, summary.total]);

  useEffect(() => {
    if (isHydrated && cartHydrated && isEmpty) clearCheckoutDraft();
  }, [cartHydrated, isEmpty, isHydrated]);

  // Revalida o cupom no backend quando carrinho ou frete mudam (e no refresh,
  // via draft restaurado): o desconto exibido acompanha o subtotal real.
  // Falha de rede mantém o cupom; invalidez comprovada remove com aviso.
  useEffect(() => {
    if (!isHydrated || !appliedCouponCode || isEmpty) return;
    const timer = window.setTimeout(() => {
      void (async () => {
        let result: Awaited<ReturnType<typeof validateCouponCheckout>> | null = null;
        try {
          result = await validateCouponCheckout(
            appliedCouponCode,
            buildCouponItems(),
            shippingCostValue,
          );
        } catch {
          return;
        }
        if (!result.valid) {
          setAppliedCoupon(null);
          toast.error(result.message);
        } else {
          const next = { code: result.code, discountAmount: result.discountAmount };
          setAppliedCoupon((prev) =>
            prev &&
            prev.code === next.code &&
            Math.abs(prev.discountAmount - next.discountAmount) < 0.005
              ? prev
              : next,
          );
        }
      })();
    }, 600);
    return () => window.clearTimeout(timer);
  }, [appliedCouponCode, buildCouponItems, isEmpty, isHydrated, shippingCostValue]);

  // Auto-advance steps when complete
  useEffect(() => {
    setStepCompletion(
      (prev) =>
        ({
          ...prev,
          identification: isIdentificationComplete,
        }) as Record<CheckoutStep, boolean>,
    );
  }, [isIdentificationComplete]);

  useEffect(() => {
    setStepCompletion(
      (prev) =>
        ({
          ...prev,
          delivery: isDeliveryComplete,
        }) as Record<CheckoutStep, boolean>,
    );
  }, [isDeliveryComplete]);

  // Allow going back to previous steps
  const goToStep = (step: CheckoutStep) => {
    const stepOrder: CheckoutStep[] = ["identification", "delivery", "payment"];
    const currentIndex = stepOrder.indexOf(currentStep);
    const targetIndex = stepOrder.indexOf(step);
    const prevStep = targetIndex > 0 ? stepOrder[targetIndex - 1] : "identification";
    const isPrevComplete = stepCompletion[prevStep as CheckoutStep];
    if (targetIndex <= currentIndex || isPrevComplete) {
      setCurrentStep(step);
    }
  };

  function markTouched(key: keyof CheckoutFormData) {
    setTouched((prev) => ({ ...prev, [key]: true }));
    validateField(key, String(form[key] ?? ""));
  }

  function setField<K extends keyof CheckoutFormData>(key: K, value: CheckoutFormData[K]) {
    if (["zip", "street", "number", "complement", "district", "city", "state"].includes(key)) {
      setSelectedAddressId(null);
    }
    const nextForm = { ...form, [key]: value };
    setForm(nextForm);
    saveCheckoutForm(nextForm);
    if (key === "zip") setCepData(null);

    setErrors((prev) => {
      const next = { ...prev };
      if (["zip", "street", "number", "district", "city", "state"].includes(key)) {
        const validation = validateShippingAddress(nextForm, {
          cepData: key === "zip" ? null : cepData,
          cepStatus: key === "zip" ? "idle" : cepStatus,
        });
        const addressKey = key as keyof typeof validation.errors;
        if (validation.errors[addressKey]) {
          next[addressKey] = validation.errors[addressKey];
        } else {
          delete next[addressKey];
        }
      } else {
        if (key === "phone" && touched.phone && !isValidPhone(String(value))) {
          next.phone = "Informe um celular/WhatsApp válido.";
        } else {
          delete next[key];
        }
      }
      return next;
    });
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
        if (!isValidPhone(value)) message = "Informe um celular/WhatsApp válido.";
        break;
      case "recipient":
        if (!value.trim()) message = "Informe o destinatário.";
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

  function clearDeliveryFields() {
    setCepData(null);
    setForm((prev) => {
      const next = {
        ...prev,
        street: "",
        number: "",
        complement: "",
        district: "",
        city: "",
        state: "",
      };
      saveCheckoutForm(next);
      return next;
    });
    setErrors((prev) => {
      const next = { ...prev };
      for (const key of ["street", "number", "complement", "district", "city", "state"] as const) {
        delete next[key];
      }
      return next;
    });
  }

  async function lookupCep(value: string) {
    const digits = onlyDigits(value);
    if (digits.length !== 8) return;

    cepAbortController.current?.abort();
    const controller = new AbortController();
    cepAbortController.current = controller;
    const requestId = ++cepRequestId.current;
    setCepData(null);
    setCepLoading(true);
    setCepStatus("loading");
    let result: CepLookupResult;
    try {
      result = await fetchCep(digits, { signal: controller.signal });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      result = { status: "unavailable" };
    }
    if (requestId !== cepRequestId.current) return;
    setCepLoading(false);
    cepAbortController.current = null;

    if (result.status === "not_found") {
      setCepStatus("not_found");
      setErrors((prev) => ({ ...prev, zip: "CEP não encontrado. Confira o número informado." }));
      return;
    }
    if (result.status === "unavailable") {
      setCepStatus("unavailable");
      toast.info(
        "Não foi possível consultar o CEP agora. Você pode tentar novamente ou preencher o endereço manualmente.",
      );
      return;
    }

    const address = result.data;
    const normalizedStreet = normalizeStreet(address.street);
    const nextCepData: ShippingAddressData = {
      cep: digits,
      street: normalizedStreet,
      district: address.district,
      city: address.city,
      state: address.state.toUpperCase(),
      source: "cep",
    };
    setForm((prev) => {
      const next = {
        ...prev,
        street: normalizedStreet,
        district: address.district,
        city: address.city,
        state: address.state,
      };
      saveCheckoutForm(next);
      return next;
    });
    setCepData(nextCepData);
    setCepStatus("found");
    const validation = validateShippingAddress(
      {
        zip: digits,
        street: normalizedStreet,
        number: "",
        district: address.district,
        city: address.city,
        state: address.state,
      },
      { cepData: nextCepData, cepStatus: "found" },
    );
    setErrors((prev) => {
      const next = { ...prev };
      for (const key of ["zip", "street", "district", "city", "state"] as const) {
        delete next[key];
      }
      return { ...next, ...validation.errors };
    });
  }

  useEffect(() => {
    if (isValidCep(form.zip) && addresses.length === 0) {
      clearDeliveryFields();
      void lookupCep(form.zip);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleCepChange(value: string) {
    const formatted = maskCep(value);
    cepRequestId.current += 1;
    clearDeliveryFields();
    setField("zip", formatted);
    setCepStatus("idle");
    setCepLoading(false);
    cepAbortController.current?.abort();
    cepAbortController.current = null;
    if (onlyDigits(formatted).length === 8) void lookupCep(formatted);
  }

  function enableManualAddress() {
    cepAbortController.current?.abort();
    cepAbortController.current = null;
    setCepLoading(false);
    clearDeliveryFields();
    setCepData({
      cep: onlyDigits(form.zip),
      street: "",
      district: "",
      city: "",
      state: "",
      source: "manual",
    });
    setCepStatus("manual");
  }

  function selectAddress(address: SavedAddress) {
    setForm((prev) => {
      const next = { ...prev, ...address };
      saveCheckoutForm(next);
      return next;
    });
    setSelectedAddressId(address.id);
    setCepData(address.cepData);
    setCepStatus(address.cepData.source === "manual" ? "manual" : "found");
    setErrors({});
  }

  function saveAddress(address: Omit<SavedAddress, "id" | "cepData">, editingId?: string): boolean {
    const validation = validateShippingAddress(address, { cepData, cepStatus });
    const recipientError = validateField("recipient", address.recipient);
    if (!validation.valid || recipientError) {
      const addressKeys = ["zip", "street", "number", "district", "city", "state"] as const;
      setErrors((prev) => {
        const next = { ...prev };
        addressKeys.forEach((key) => delete next[key]);
        if (recipientError) next.recipient = recipientError;
        return { ...next, ...validation.errors };
      });
      return false;
    }
    const id = editingId ?? crypto.randomUUID();
    const savedAddress = { ...address, id, cepData: cepData! };
    setAddresses((prev) =>
      editingId
        ? prev.map((item) => (item.id === editingId ? savedAddress : item))
        : [...prev, savedAddress],
    );
    selectAddress(savedAddress);
    return true;
  }

  function deleteAddress(id: string) {
    const remaining = addresses.filter((address) => address.id !== id);
    setAddresses(remaining);
    if (selectedAddressId === id) {
      if (remaining[0]) {
        selectAddress(remaining[0]);
      } else {
        setSelectedAddressId(null);
        startNewAddress();
      }
    }
  }

  function startNewAddress() {
    setSelectedAddressId(null);
    setCepData(null);
    setCepStatus("idle");
    setForm((prev) => {
      const next = {
        ...prev,
        zip: "",
        recipient: "",
        street: "",
        number: "",
        complement: "",
        district: "",
        city: "",
        state: "",
      };
      saveCheckoutForm(next);
      return next;
    });
    setErrors({});
  }

  function validateAll(): boolean {
    const keys: (keyof CheckoutFormData)[] = [
      "email",
      "cpf",
      "name",
      "phone",
      "recipient",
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

  function continueFromIdentification() {
    const keys: (keyof CheckoutFormData)[] = ["name", "email", "cpf", "phone"];
    let ok = true;
    setTouched((prev) => ({ ...prev, name: true, email: true, cpf: true, phone: true }));
    for (const key of keys) {
      if (validateField(key, String(form[key] ?? ""))) ok = false;
    }
    if (ok) goToStep("delivery");
    else toast.error("Revise os campos destacados para continuar.");
  }

  // Reuse the key across timeouts, double-clicks and reloads. Never store card data.
  function paymentAttemptKey(userId: string, paymentMethod: string): string {
    const storageKey = "florleve:payment-attempt:" + userId + ":" + getCheckoutSessionId() + ":" + paymentMethod;
    const previous = sessionStorage.getItem(storageKey);
    if (previous) return previous;
    const key = crypto.randomUUID();
    sessionStorage.setItem(storageKey, key);
    return key;
  }

  function finishPaymentAttempt(userId: string, paymentMethod: string, httpStatus: number, error?: string) {
    // Only a definitive rejection permits a fresh attempt. An uncertain result
    // keeps its key so submitting again cannot create a second payment.
    if (httpStatus >= 400 && httpStatus < 500 &&
        !["PAYMENT_RECONCILIATION_REQUIRED", "IDEMPOTENCY_CONFLICT"].includes(error ?? "")) {
      sessionStorage.removeItem("florleve:payment-attempt:" + userId + ":" + getCheckoutSessionId() + ":" + paymentMethod);
    }
  }

  async function handleBoletoSubmit(): Promise<void> {
    if (!validateDeliveryAddress()) {
      toast.error("Revise os dados de entrega para continuar.");
      return;
    }
    if (!validateAll()) {
      toast.error("Revise os campos destacados para continuar.");
      return;
    }
    setProcessing(true);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.access_token) {
        toast.error("Você precisa estar logado para finalizar a compra.", {
          description: "Faça login e tente novamente.",
        });
        setProcessing(false);
        return;
      }
      const response = await fetch(
        `${import.meta.env["VITE_SUPABASE_URL"]}/functions/v1/mercado-pago-create-boleto`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session.access_token}`,
            "X-Idempotency-Key": paymentAttemptKey(session.user.id, "boleto"),
          },
          body: JSON.stringify({
            deviceId: await getMercadoPagoDeviceId(),
            checkoutSessionId: getCheckoutSessionId(),
            ...getCheckoutAttribution(),
            items: items.map((i) => ({
              productId: i.product.id,
              variantId: i.line.variantId,
              quantity: i.line.qty,
              orderBumpId: i.line.orderBumpId ?? null,
            })),
            // Somente identificadores: o servidor recalcula subtotal, valida o
            // cupom no banco e define o total cobrado no Mercado Pago.
            couponCode: appliedCoupon?.code ?? null,
            // O servidor só aceita fretes permitidos (0 ou 15.32).
            shippingCost: summary.shipping,
            customer: {
              email: getEffectivePayerEmail(form.email),
              cpf: form.cpf,
              name: form.name,
              phone: form.phone,
            },
            shipping: {
              recipient: form.recipient,
              zipCode: form.zip.replace(/\D/g, ""),
              street: form.street,
              number: form.number,
              complement: form.complement,
              district: form.district,
              city: form.city,
              state: form.state.toUpperCase(),
            },
          }),
        },
      );
      const data = (await response.json()) as BoletoPaymentData & { error?: string };
      finishPaymentAttempt(session.user.id, "boleto", response.status, data.error);
      if (!response.ok) throw new Error(data.error || "Não foi possível gerar o boleto.");
      setBoletoData(data);
      if (data.orderId) void markCheckoutConverted(data.orderId);
      toast.success("Boleto gerado com sucesso.");
    } catch (error) {
      toast.error("Não foi possível gerar o boleto.", {
        description: error instanceof Error ? error.message : "Erro desconhecido",
      });
    } finally {
      setProcessing(false);
    }
  }

  async function handleSubmit() {
    if (method === "card" || method === "boleto") {
      // CardPayment owns card validation and tokenization. Never bypass it.
      if (method === "boleto") void handleBoletoSubmit();
      return;
    }
    if (!validateDeliveryAddress()) {
      toast.error("Revise os dados de entrega para continuar.");
      return;
    }
    if (!validateAll()) {
      toast.error("Revise os campos destacados para continuar.");
      return;
    }
    setProcessing(true);

    // Nova tentativa de PIX: descarta qualquer QR Code de tentativas anteriores
    // (vindas do armazenamento local) para nunca exibir um pagamento antigo.
    setPixData(null);
    localStorage.removeItem(PIX_PAYMENT_STORAGE_KEY);

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.access_token) {
        toast.error("Você precisa estar logado para finalizar a compra.", {
          description: "Faça login e tente novamente.",
        });
        setProcessing(false);
        return;
      }
      const idempotencyKey = paymentAttemptKey(session.user.id, "pix");
      const response = await fetch(
        `${import.meta.env["VITE_SUPABASE_URL"]}/functions/v1/mercado-pago-create-payment`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session.access_token}`,
            "X-Idempotency-Key": idempotencyKey,
          },
          body: JSON.stringify({
            deviceId: await getMercadoPagoDeviceId(),
            checkoutSessionId: getCheckoutSessionId(),
            ...getCheckoutAttribution(),
            items: items.map((i) => ({
              productId: i.product.id, // Need to get product ID from catalog
              variantId: i.line.variantId,
              quantity: i.line.qty,
              orderBumpId: i.line.orderBumpId ?? null,
            })),
            // Somente identificadores: o servidor recalcula subtotal, valida o
            // cupom no banco e define o total cobrado no Mercado Pago.
            couponCode: appliedCoupon?.code ?? null,
            // O servidor só aceita fretes permitidos (0 ou 15.32).
            shippingCost: summary.shipping,
            customer: {
              email: getEffectivePayerEmail(form.email),
              cpf: form.cpf,
              name: form.name,
              phone: form.phone,
            },
            shipping: {
              recipient: form.recipient,
              zipCode: form.zip.replace(/\D/g, ""),
              street: form.street,
              number: form.number,
              complement: form.complement,
              district: form.district,
              city: form.city,
              state: form.state.toUpperCase(),
            },
            paymentMethod: "pix",
          }),
        },
      );

      const data = await response.json();
      finishPaymentAttempt(session.user.id, "pix", response.status, data.error);
      setProcessing(false);

      if (!response.ok) {
        console.error("Create payment failed", response.status, JSON.stringify(data, null, 2));
        throw new Error(data.message || data.error || "Erro ao processar pagamento");
      }

      if (method === "pix" && data.pix) {
        if (!data.orderId) {
          throw new Error("O Mercado Pago não retornou o identificador do PIX.");
        }

        setPixData({
          ...data.pix,
          orderId: data.orderId,
          orderNumber: data.orderNumber,
          paymentId: data.paymentId,
          transactionId: data.transactionId,
          orderIdMp: data.orderIdMp,
          createdAt: data.createdAt,
        });
        localStorage.setItem(
          PIX_PAYMENT_STORAGE_KEY,
          JSON.stringify({
            ...data.pix,
            orderId: data.orderId,
            orderNumber: data.orderNumber,
            paymentId: data.paymentId,
          transactionId: data.transactionId,
          orderIdMp: data.orderIdMp,
            createdAt: data.createdAt,
          }),
        );
        toast.success("PIX gerado! Escaneie o QR Code ou copie o código.");
        void markCheckoutConverted(data.orderId);
      }
    } catch (error) {
      setPixData(null);
      localStorage.removeItem(PIX_PAYMENT_STORAGE_KEY);
      setProcessing(false);
      toast.error("Não foi possível concluir o pagamento.", {
        description: error instanceof Error ? error.message : "Erro desconhecido",
      });
    }
  }

  async function handleCardSubmit(formData: unknown, additionalData?: unknown): Promise<void> {
    if (!validateAll()) {
      toast.error("Revise os campos destacados para continuar.");
      return;
    }
    const cardData = formData as {
      token?: string;
      payment_method_id?: string;
      issuer_id?: string;
      installments?: number;
      payer?: { email?: string; identification?: { type?: string; number?: string } };
    };
    const token = cardData?.token?.trim();
    if (!token) {
      console.error("Mercado Pago card token ausente", {
        hasToken: false,
        hasPaymentMethodId: Boolean(cardData?.payment_method_id),
      });
      toast.error("Preencha corretamente os dados do cartão.");
      return;
    }
    if (!cardData.payment_method_id) {
      console.error("Mercado Pago payment method ausente");
      toast.error("Preencha corretamente os dados do cartão.");
      return;
    }
    const installments = Number(cardData.installments);
    if (!Number.isInteger(installments) || installments < 1) {
      toast.error("Selecione o número de parcelas.");
      return;
    }

    if (!cardAttempt.current.enter()) return;
    setProcessing(true);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.access_token) {
        toast.error("Você precisa estar logado para finalizar a compra.", {
          description: "Faça login e tente novamente.",
        });
        setProcessing(false);
        return;
      }
      const attemptScope = "florleve:payment-attempt:" + session.user.id + ":" + getCheckoutSessionId() + ":card";
      const paymentType = (additionalData as { paymentTypeId?: string } | undefined)?.paymentTypeId;
      const paymentMethod = paymentType === "debit_card" ? "debit_card" : "credit_card";

      const paymentPayload = {
            checkoutSessionId: getCheckoutSessionId(),
            ...getCheckoutAttribution(),
            items: items.map((i) => ({
              productId: i.product.id,
              variantId: i.line.variantId,
              quantity: i.line.qty,
              orderBumpId: i.line.orderBumpId ?? null,
            })),
            // Somente identificadores: o servidor recalcula subtotal, valida o
            // cupom no banco e define o total cobrado no Mercado Pago.
            couponCode: appliedCoupon?.code ?? null,
            // O servidor só aceita fretes permitidos (0 ou 15.32).
            shippingCost: summary.shipping,
            customer: {
              email: getEffectivePayerEmail(form.email),
              cpf: form.cpf,
              name: form.name,
              phone: form.phone,
            },
            shipping: {
              recipient: form.recipient,
              zipCode: form.zip.replace(/\D/g, ""),
              street: form.street,
              number: form.number,
              complement: form.complement,
              district: form.district,
              city: form.city,
              state: form.state.toUpperCase(),
            },
            paymentMethod,
            cardToken: token,
            cardPayer: getEffectiveCardPayer(form.email, cardData.payer),
            paymentMethodId: cardData.payment_method_id,
            issuerId: cardData.issuer_id || undefined,
            installments,
          };
      const idempotencyKey = await cardAttempt.current.key(sessionStorage, attemptScope, { userId: session.user.id, total: summary.total, ...paymentPayload });

      const response = await fetch(
        `${import.meta.env["VITE_SUPABASE_URL"]}/functions/v1/mercado-pago-create-payment`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session.access_token}`,
            "X-Idempotency-Key": idempotencyKey,
          },
          body: JSON.stringify({ ...paymentPayload, deviceId: await getMercadoPagoDeviceId() }),
        },
      );

      const data = await response.json();
      cardAttempt.current.finish(sessionStorage, attemptScope, response.status, data.error, data.retryAllowed);
      setProcessing(false);

      if (!response.ok) {
        console.error("Create card payment failed", { status: response.status });
        throw new Error(data.message || data.statusDetail || data.error || "Erro ao processar pagamento");
      }

      if (data.orderId && data.paymentStatus === "approved") {
        void markCheckoutConverted(data.orderId);
        toast.success("Pagamento aprovado!");
        clearCart();
        clearCheckoutDraft();
        window.location.href = "/conta?tab=pedidos";
      } else if (data.paymentStatus === "pending" || data.paymentStatus === "in_process") {
        if (data.orderId) void markCheckoutConverted(data.orderId);
        toast.info("Pagamento em análise", {
          description: "Aguardamos a confirmação do Mercado Pago.",
        });
      } else if (data.paymentStatus === "rejected") {
        toast.error("Pagamento não aprovado", {
          description: cardPaymentMessage(data.statusDetail),
        });
      }
    } catch (error) {
      setProcessing(false);
      console.error("[CARD PAYMENT]", {
        message: error instanceof Error ? error.message : "Erro desconhecido",
      });
      toast.error("Não foi possível concluir o pagamento.", {
        description: cardPaymentMessage(error instanceof Error ? error.message : ""),
      });
    } finally {
      cardAttempt.current.leave();
    }
  }

  if (!isHydrated || !cartHydrated) return null;

  if (isEmpty && !pixData?.orderId) {
    return <EmptyCheckout />;
  }

  // Step progress indicator
  const steps: { id: CheckoutStep; label: string; number: number }[] = [
    { id: "identification", label: "Informações pessoais", number: 1 },
    { id: "delivery", label: "Entrega", number: 2 },
    { id: "payment", label: "Pagamento", number: 3 },
  ];

  return (
    <div className="min-h-screen w-full min-w-0 max-w-full overflow-x-clip bg-[#FFFDFC]">
      <CheckoutHeader />

      <main className="container-page w-full min-w-0 max-w-full overflow-x-clip px-3 pb-10 pt-5 sm:pb-12 sm:pt-8 [&_iframe]:max-w-full [&_img]:h-auto [&_img]:max-w-full [&_input]:box-border [&_input]:max-w-full [&_input]:min-w-0 [&_input]:w-full [&_textarea]:box-border [&_textarea]:max-w-full">
        <div className="relative mb-4 grid w-full min-w-0 grid-cols-3 border-b border-[#E8DDF4] bg-white px-1 py-2.5 shadow-none sm:mb-6 sm:rounded-2xl sm:border sm:px-6 sm:py-3 sm:shadow-soft">
          <div className="pointer-events-none absolute inset-x-0 top-6 h-px bg-border sm:top-[30px]">
            <div
              className="h-full bg-primary/75 transition-[width] duration-300 ease-out"
              style={{
                width: `${((steps.findIndex((step) => step.id === currentStep) + 1) / 3) * 100}%`,
              }}
            />
          </div>
          {steps.map((step) => {
            const active = currentStep === step.id || stepCompletion[step.id];
            const completed = stepCompletion[step.id];
            return (
              <div
                key={step.id}
                className="relative z-10 flex min-w-0 flex-col items-center gap-1.5 text-center"
              >
                <div
                  className={cn(
                    "flex size-6 shrink-0 items-center justify-center rounded-full border-2 border-white text-[10px] font-semibold transition-all duration-300 sm:size-7 sm:text-xs",
                    active
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground",
                    completed && "stepper-complete",
                  )}
                >
                  <span key={completed ? "check" : "number"} className="stepper-mark">
                    {completed ? <Check className="size-3.5 sm:size-4" /> : step.number}
                  </span>
                </div>
                <span
                  className={cn(
                    "min-h-6 max-w-[84px] break-words text-[10px] font-semibold leading-[1.15] sm:max-w-none sm:text-xs",
                    active ? "text-[#1D1921]" : "text-muted-foreground",
                  )}
                >
                  {step.label}
                </span>
              </div>
            );
          })}
        </div>

        <div className="grid gap-3 lg:grid-cols-[minmax(0,1.15fr)_minmax(340px,0.85fr)] lg:gap-8 xl:gap-12">
          {/* Coluna formulário */}
          <div className="order-2 space-y-5 lg:order-1">
            {/* Step 1: Identification */}
            <div
              className={cn(
                "min-w-0 overflow-hidden transition-all duration-300 ease-in-out",
                currentStep === "identification"
                  ? "visible max-h-[2000px] opacity-100"
                  : "invisible max-h-0 opacity-0",
              )}
            >
              <IdentificationStep
                form={form}
                errors={errors}
                touched={touched}
                setField={setField}
                markTouched={markTouched}
                onComplete={continueFromIdentification}
                isComplete={!!isIdentificationComplete}
              />
            </div>

            {/* Step 2: Delivery */}
            <div
              className={cn(
                "min-w-0 overflow-hidden transition-all duration-300 ease-in-out",
                currentStep === "delivery"
                  ? "visible max-h-[2000px] opacity-100"
                  : "invisible max-h-0 opacity-0",
              )}
            >
              <DeliveryStep
                form={form}
                errors={errors}
                touched={touched}
                setField={setField}
                markTouched={markTouched}
                cepLoading={cepLoading}
                cepStatus={cepStatus}
                cepData={cepData}
                handleCepChange={handleCepChange}
                onManualAddress={enableManualAddress}
                addresses={addresses}
                selectedAddressId={selectedAddressId}
                onSelectAddress={selectAddress}
                onSaveAddress={saveAddress}
                onDeleteAddress={deleteAddress}
                onNewAddress={startNewAddress}
                shippingMethod={shippingMethod}
                onShippingMethodChange={setShippingMethod}
                onComplete={() => {
                  if (validateDeliveryAddress()) {
                    setMethod(null);
                    goToStep("payment");
                  } else toast.error("Revise os dados de entrega para continuar.");
                }}
                onBack={() => goToStep("identification")}
                isComplete={!!isDeliveryComplete}
              />
            </div>

            {/* Step 3: Payment */}
            <div
              className={cn(
                "min-w-0 overflow-hidden transition-[max-height,opacity] duration-300 ease-in-out",
                currentStep === "payment"
                  ? "visible max-h-[2000px] opacity-100"
                  : "invisible max-h-0 opacity-0",
              )}
            >
              <PaymentStep
                method={method}
                setMethod={handlePaymentMethodChange}
                currentStep={currentStep}
                total={summary.total}
                originalPrice={originalPrice}
                onCardSubmit={handleCardSubmit}
                payerEmail={getEffectivePayerEmail(form.email)}
                onPixSubmit={handleSubmit}
                processing={processing}
                pixData={pixData}
                onPixPaid={() => {
                  clearCart();
                  clearCheckoutDraft();
                }}
                boletoData={boletoData}
                onBoletoSubmit={handleBoletoSubmit}
                cardReady={cardReady}
                onCardReady={handleCardReady}
                onCardError={handleCardError}
                mercadoPagoReady={mercadoPagoReady}
                mercadoPagoInitError={mercadoPagoInitError}
                onMercadoPagoRetry={() => {
                  setBrickMountKey((k) => k + 1);
                  setMercadoPagoInitError(false);
                  setCardReady(false);
                  initializeMercadoPago();
                }}
                onBack={() => goToStep("delivery")}
                brickMountKey={brickMountKey}
                orderBumps={loader.orderBumps}
                cart={items.map((item) => ({
                  slug: item.product.slug,
                  productId: item.product.id,
                  orderBumpId: item.line.orderBumpId ?? null,
                }))}
                selectedBumpIds={selectedBumpIds}
                onToggleOrderBump={toggleOrderBump}
              />
            </div>
          </div>

          {/* Coluna resumo */}
          <div className="order-1 lg:order-2">
            <SummaryAside
              items={items}
              setQty={setQty}
              removeFromCart={removeFromCart}
              removeOrderBump={removeOrderBump}
              summary={summary}
              coupon={coupon}
              setCoupon={setCoupon}
              appliedCoupon={appliedCoupon}
              couponValidating={couponValidating}
              onApplyCoupon={() => void applyCoupon()}
              onRemoveCoupon={removeCoupon}
              shippingReady={!!isDeliveryComplete}
              shippingMethod={shippingMethod}
              method={method}
            />
          </div>
        </div>
      </main>

      <CheckoutStoreReviews reviews={loader.storeReviews} />

      <CheckoutFooter />
    </div>
  );
}
// Seção única de Order Bump usada por cartão, Pix e boleto: mesma seleção
// (linhas do carrinho), mesma elegibilidade e o MESMO box do Preview do
// Admin. Preço final sempre recalculado no backend — o frontend só envia o id.
/* ------------------------------ Etapa título ------------------------------ */








