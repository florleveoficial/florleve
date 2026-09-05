import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useMemo, useState, useEffect, useRef } from "react";
import { toast } from "sonner";
import {
  Lock,
  Clock3,
  Minus,
  Plus,
  Trash2,
  Pencil,
  ArrowLeft,
  Barcode,
  ShoppingBag,
  Truck,
  CreditCard,
  QrCode,
  Check,
  ChevronDown,
  ChevronUp,
  Star,
} from "lucide-react";
import { Logo } from "@/components/Logo";
import { MediaSlot } from "@/components/MediaSlot";
import { ProductTitle } from "@/components/ProductTitle";
import { VariantColorLabel } from "@/components/VariantColorLabel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useStore } from "@/lib/store";
import { supabase } from "@/integrations/supabase/client";
import { getPublicProducts, resolveVariantProductImage } from "@/lib/catalog-db";
import {
  computeSummary,
  FREE_SHIPPING_LABEL,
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
  getPixPrice,
  getPixSavings,
  getTotalPixSavingsValue,
  resolveVariant,
  resolveUnitPrice,
  readCheckoutDraft,
  saveCheckoutDraft,
  clearCheckoutDraft,
  type CheckoutDraft,
  type CepLookupResult,
  type ShippingAddressData,
  type ShippingAddressFields,
  validateShippingAddress,
  normalizeStreet,
  getProductDiscountPercent,
} from "@/lib/checkout";
import { formatPrice } from "@/lib/catalog";
import { cn } from "@/lib/utils";
import {
  normalizeCouponCodeLocal,
  validateCouponCheckout,
  type CheckoutCouponItem,
} from "@/lib/coupons-db";
import { getStoreSettings, getWhatsAppUrl, type StoreSettings } from "@/lib/settings-db";
import { getPublishedStoreReviews, type StoreReview } from "@/lib/store-reviews-db";
import {
  bumpCtaText,
  getAllActiveOrderBumps,
  getEligibleBumps,
  type CheckoutPaymentMethod,
  type OrderBump,
} from "@/lib/order-bumps-db";
import { OrderBumpOffer } from "@/components/OrderBumpOffer";
import { CardPayment, initMercadoPago } from "@mercadopago/sdk-react";
import {
  getCheckoutAttribution,
  getCheckoutSessionId,
  markCheckoutConverted,
  upsertCheckoutSession,
} from "@/lib/checkout-sessions";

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
    const [products, storeReviews, orderBumps] = await Promise.all([
      getPublicProducts(),
      getPublishedStoreReviews(),
      getAllActiveOrderBumps().catch((err) => {
        console.error("[Checkout loader] getAllActiveOrderBumps failed:", err);
        return [] as OrderBump[];
      }),
    ]);
    console.debug("[Checkout loader] orderBumps loaded:", orderBumps.length);
    return { products, storeReviews, orderBumps };
  },
  component: CheckoutPage,
});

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
  paymentId?: string;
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
  const [cardReady, setCardReady] = useState(false);
  const [brickMountKey, setBrickMountKey] = useState(0);
  const handleCardReady = useCallback(() => {
    setCardReady(true);
    setMercadoPagoInitError(false);
    console.log("[MP-BRICK] ready");
  }, []);
  const handleCardError = useCallback((error: unknown) => {
    setCardReady(false);
    console.error("[MP-BRICK] error", error);
  }, []);
  const handlePaymentMethodChange = useCallback((nextMethod: "pix" | "card" | "boleto") => {
    setMethod(nextMethod);
    setCardReady(false);
    if (nextMethod !== "card") {
      console.log("[MP-BRICK] unmount (method changed to", nextMethod, ")");
    }
  }, []);

  const initializeMercadoPago = useCallback(() => {
    const publicKey = String(import.meta.env["VITE_MERCADO_PAGO_PUBLIC_KEY"] ?? "").trim();
    console.log("[MP-BRICK] init SDK", {
      publicKeyPresent: Boolean(publicKey),
      publicKeyPrefix: publicKey ? publicKey.slice(0, 8) : null,
    });
    if (!publicKey) {
      console.error("[MP-BRICK] public key not configured");
      setMercadoPagoInitError(true);
      return;
    }
    try {
      if (initializedMercadoPagoPublicKey === publicKey) {
        console.log("[MP-BRICK] SDK already initialized");
        setMercadoPagoReady(true);
        setMercadoPagoInitError(false);
        return;
      }
      initMercadoPago(publicKey);
      initializedMercadoPagoPublicKey = publicKey;
      setMercadoPagoReady(true);
      setMercadoPagoInitError(false);
      console.log("[MP-BRICK] SDK initialized");
    } catch (error) {
      console.error("[MP-BRICK] SDK init failed", error);
      setMercadoPagoInitError(true);
    }
  }, []);

  // Initialize Mercado Pago SDK
  useEffect(() => {
    initializeMercadoPago();
  }, [initializeMercadoPago]);

  const items: ResolvedItem[] = useMemo(() => {
    return cart
      .map((line) => {
        const product = loader.products.find((p) => p.slug === line.slug);
        return product ? { line, product } : null;
      })
      .filter(
        (v): v is { line: ResolvedItem["line"]; product: ResolvedItem["product"] } => v !== null,
      )
      .map(({ line, product }) => ({ line, product, variant: resolveVariant(product, line) }));
  }, [cart, loader.products]);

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
            "X-Idempotency-Key": crypto.randomUUID(),
          },
          body: JSON.stringify({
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
              email: form.email,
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
      const idempotencyKey = crypto.randomUUID();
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
              email: form.email,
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
      setProcessing(false);

      if (!response.ok) {
        console.error("Create payment failed", response.status, JSON.stringify(data, null, 2));
        throw new Error(data.error || "Erro ao processar pagamento");
      }

      if (method === "pix" && data.pix) {
        if (!data.paymentId || !data.orderId) {
          throw new Error("O Mercado Pago não retornou o identificador do PIX.");
        }
        console.debug("[PIX]", {
          orderId: data.orderId,
          paymentId: data.paymentId,
          frontendStatus: "pending",
        });
        setPixData({
          ...data.pix,
          orderId: data.orderId,
          orderNumber: data.orderNumber,
          paymentId: data.paymentId,
          createdAt: data.createdAt,
        });
        localStorage.setItem(
          PIX_PAYMENT_STORAGE_KEY,
          JSON.stringify({
            ...data.pix,
            orderId: data.orderId,
            orderNumber: data.orderNumber,
            paymentId: data.paymentId,
            createdAt: data.createdAt,
          }),
        );
        toast.success("PIX gerado! Escaneie o QR Code ou copie o código.");
        void markCheckoutConverted(data.orderId);
      }
    } catch (error) {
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
    console.debug("[MercadoPago] Token gerado: true");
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
      const idempotencyKey = crypto.randomUUID();
      void additionalData;
      const paymentMethod = "credit_card" as const;
      console.debug("[MercadoPago] Payment request iniciado");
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
              email: form.email,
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
            paymentMethodId: cardData.payment_method_id,
            issuerId: cardData.issuer_id || undefined,
            installments,
          }),
        },
      );

      const data = await response.json();
      setProcessing(false);

      if (!response.ok) {
        console.error("Create card payment failed", response.status, JSON.stringify(data, null, 2));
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
                payerEmail={form.email}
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
              summary={summary}
              coupon={coupon}
              setCoupon={setCoupon}
              appliedCoupon={appliedCoupon}
              couponValidating={couponValidating}
              onApplyCoupon={() => void applyCoupon()}
              onRemoveCoupon={removeCoupon}
              shippingReady={!!isDeliveryComplete}
              shippingMethod={shippingMethod}
            />
          </div>
        </div>
      </main>

      <CheckoutStoreReviews reviews={loader.storeReviews} />

      <CheckoutFooter />
    </div>
  );
}

function PixPaymentPanel({
  isOpen,
  onPaid,
  pixData,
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
  pixData: {
    orderId?: string;
    orderNumber?: string;
    paymentId?: string;
    createdAt?: string;
    qrCode?: string;
    qrCodeBase64?: string;
    ticketUrl?: string;
  } | null;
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
  const [activePaymentId, setActivePaymentId] = useState(pixData?.paymentId);
  const [paymentStarted, setPaymentStarted] = useState(false);

  useEffect(() => {
    if (!isOpen) setPaymentStarted(false);
  }, [isOpen]);

  useEffect(() => {
    setActivePaymentId(pixData?.paymentId);
  }, [pixData?.paymentId]);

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
      const query = activePaymentId
        ? `paymentId=${encodeURIComponent(activePaymentId)}`
        : `orderId=${encodeURIComponent(orderId)}`;
      const response = await fetch(
        `${import.meta.env["VITE_SUPABASE_URL"]}/functions/v1/mercado-pago-payment-status?${query}`,
        { headers: { Authorization: `Bearer ${session.access_token}` } },
      );
      const data = (await response.json()) as { status?: string; paymentId?: string };
      if (!active || !response.ok) return;
      if (data.paymentId && data.paymentId !== activePaymentId) {
        setActivePaymentId(data.paymentId);
        localStorage.setItem(
          PIX_PAYMENT_STORAGE_KEY,
          JSON.stringify({ ...pixData, paymentId: data.paymentId }),
        );
      }
      console.debug("[PIX STATUS CHECK]", {
        paymentId: data.paymentId || activePaymentId,
        mercadoPagoStatus: data.status,
      });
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
  }, [activePaymentId, isOpen, paymentStarted, pixData]);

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
  onComplete,
  isComplete = false,
}: {
  form: CheckoutFormData;
  errors: FieldErrors;
  touched: Partial<Record<keyof CheckoutFormData, boolean>>;
  setField: <K extends keyof CheckoutFormData>(k: K, v: CheckoutFormData[K]) => void;
  markTouched: (k: keyof CheckoutFormData) => void;
  onComplete?: () => void;
  isComplete?: boolean;
}) {
  return (
    <section className="w-full min-w-0 max-w-full rounded-2xl border border-border bg-white p-4 shadow-soft sm:p-7">
      <StepTitle n={1} title="Identificação" isComplete={isComplete} />
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
        Utilizaremos seus dados para identificar seu pedido, enviar atualizações da compra e
        facilitar o atendimento.
      </p>
      <div className="mt-5 grid min-w-0 gap-4">
        <div>
          <Label htmlFor="checkout-name" className="mb-1.5 block">
            Nome completo *
          </Label>
          <Input
            id="checkout-name"
            autoComplete="name"
            placeholder="ex.: Maria de Almeida Cruz"
            value={form.name}
            onChange={(e) => setField("name", e.target.value)}
            onBlur={() => markTouched("name")}
            className={cn(
              "h-12 rounded-full border-0 bg-[#F5F5F7] shadow-none focus-visible:ring-1 focus-visible:ring-primary",
              errors.name && "bg-[#FFF1F4]",
            )}
          />
          {touched.name || errors.name ? <FieldError message={errors.name} /> : null}
        </div>
        <div>
          <Label htmlFor="checkout-email" className="mb-1.5 block">
            E-mail *
          </Label>
          <Input
            id="checkout-email"
            type="email"
            inputMode="email"
            autoComplete="email"
            placeholder="ex.: maria@gmail.com"
            value={form.email}
            onChange={(e) => setField("email", e.target.value)}
            onBlur={() => markTouched("email")}
            className={cn(
              "h-12 rounded-full border-0 bg-[#F5F5F7] shadow-none focus-visible:ring-1 focus-visible:ring-primary",
              errors.email && "bg-[#FFF1F4]",
            )}
          />
          {touched.email || errors.email ? <FieldError message={errors.email} /> : null}
        </div>
        <div className="max-w-[220px]">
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
            className={cn(
              "h-12 w-full rounded-full border-0 bg-[#F5F5F7] shadow-none focus-visible:ring-1 focus-visible:ring-primary",
              errors.cpf && "bg-[#FFF1F4]",
            )}
          />
          {touched.cpf || errors.cpf ? <FieldError message={errors.cpf} /> : null}
        </div>
        <div>
          <Label htmlFor="checkout-phone" className="mb-1.5 block">
            Celular / WhatsApp *
          </Label>
          <div
            className={cn(
              "flex min-w-0 items-center rounded-full bg-[#F5F5F7]",
              errors.phone && "border border-destructive bg-[#FFF1F4]",
            )}
          >
            <span className="shrink-0 border-r border-[#E0DEE4] px-4 text-sm text-[#5F536B]">
              +55
            </span>
            <Input
              id="checkout-phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="(00) 00000-0000"
              value={form.phone}
              onChange={(e) => setField("phone", maskPhone(e.target.value))}
              onBlur={() => markTouched("phone")}
              className="min-w-0 flex-1 border-0 bg-transparent shadow-none focus-visible:ring-0"
            />
          </div>
          {touched.phone || errors.phone ? <FieldError message={errors.phone} /> : null}
        </div>
      </div>
      <Button
        type="button"
        className="checkout-primary-action mt-6 h-12 w-full"
        onClick={onComplete}
      >
        IR PARA ENTREGA
      </Button>
      <Link
        to="/carrinho"
        resetScroll={false}
        className="mt-2.5 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-primary bg-white px-5 text-sm font-semibold text-primary transition-colors hover:bg-[#F8F3FF]"
      >
        <ArrowLeft className="size-4" />
        VOLTAR
      </Link>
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
  cepStatus,
  cepData,
  handleCepChange,
  onManualAddress,
  addresses,
  selectedAddressId,
  onSelectAddress,
  onSaveAddress,
  onDeleteAddress,
  onNewAddress,
  shippingMethod,
  onShippingMethodChange,
  onComplete,
  onBack,
  isComplete = false,
}: {
  form: CheckoutFormData;
  errors: FieldErrors;
  touched: Partial<Record<keyof CheckoutFormData, boolean>>;
  setField: <K extends keyof CheckoutFormData>(k: K, v: CheckoutFormData[K]) => void;
  markTouched: (k: keyof CheckoutFormData) => void;
  cepLoading: boolean;
  cepStatus: "idle" | "loading" | "found" | "not_found" | "unavailable" | "manual";
  cepData: ShippingAddressData | null;
  handleCepChange: (value: string) => void;
  onManualAddress: () => void;
  addresses: SavedAddress[];
  selectedAddressId: string | null;
  onSelectAddress: (address: SavedAddress) => void;
  onSaveAddress: (address: Omit<SavedAddress, "id" | "cepData">, editingId?: string) => boolean;
  onDeleteAddress: (id: string) => void;
  onNewAddress: () => void;
  shippingMethod: ShippingMethod | null;
  onShippingMethodChange: (method: ShippingMethod) => void;
  onComplete?: () => void;
  onBack: () => void;
  isComplete?: boolean;
}) {
  const numberRef = useRef<HTMLInputElement>(null);
  const [editingId, setEditingId] = useState<string | undefined>();
  const [showForm, setShowForm] = useState(false);

  useEffect(() => {
    if (cepStatus !== "found") return;
    requestAnimationFrame(() => numberRef.current?.focus({ preventScroll: true }));
  }, [cepStatus]);

  const addressFieldsVisible =
    cepStatus === "found" || cepStatus === "manual" || editingId !== undefined || showForm;
  const addressCardVisible = addresses.length > 0 && !showForm && editingId === undefined;
  const selectedAddress = addresses.find((address) => address.id === selectedAddressId);
  const detectedLocation = selectedAddress?.cepData ?? cepData;
  const addressValidation = validateShippingAddress(form, {
    cepData: selectedAddress?.cepData ?? cepData,
    cepStatus,
  });
  function isAddressFieldValid(field: keyof CheckoutFormData): boolean {
    if (field === "recipient") return Boolean(form.recipient.trim());
    if (field === "zip") {
      return isValidCep(form.zip) && !addressValidation.errors.zip;
    }
    const addressField = field as keyof ShippingAddressFields;
    return Boolean(String(form[field] ?? "").trim()) && !addressValidation.errors[addressField];
  }
  function addressFieldClass(field: keyof CheckoutFormData) {
    return cn(
      "h-12 w-full rounded-full border-0 bg-[#F5F5F7] pr-10 shadow-none focus-visible:ring-1 focus-visible:ring-primary",
      errors[field] && "border border-destructive bg-[#FFF1F4]",
    );
  }
  function handleSaveAddress() {
    const saved = onSaveAddress(
      {
        recipient: form.recipient,
        zip: form.zip,
        street: form.street,
        number: form.number,
        complement: form.complement,
        district: form.district,
        city: form.city,
        state: form.state,
      },
      editingId,
    );
    if (!saved) return;
    setEditingId(undefined);
    setShowForm(false);
  }

  return (
    <section className="w-full min-w-0 max-w-full rounded-2xl border border-border bg-white p-4 shadow-soft sm:p-7">
      <div className="flex items-center justify-between gap-3">
        <StepTitle n={2} title="Entrega" isComplete={isComplete} />
        <span className="shrink-0 text-xs text-muted-foreground">2 de 3</span>
      </div>
      <p className="mt-2 text-sm text-muted-foreground">Para onde devemos enviar seu pedido?</p>
      {addresses.length > 0 ? (
        <div className="mt-5 space-y-3" role="radiogroup" aria-label="Endereços de entrega">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-semibold text-[#28232E]">Endereços salvos</p>
            <span className="text-xs text-muted-foreground">{addresses.length} de 3</span>
          </div>
          {addresses.map((address) => {
            const active = selectedAddressId === address.id;
            return (
              <div
                key={address.id}
                className={cn(
                  "overflow-hidden rounded-xl border-2 p-3 transition-colors",
                  active ? "border-primary bg-[#F8F3FF]" : "border-[#E9E1F1] bg-white",
                )}
              >
                <div className="grid min-w-0 grid-cols-[20px_minmax(0,1fr)_64px] items-start gap-3">
                  <input
                    type="radio"
                    name="checkout-address"
                    checked={active}
                    onChange={() => onSelectAddress(address)}
                    aria-label={`Selecionar endereço ${address.street}`}
                    className="mt-1 size-4 accent-primary"
                  />
                  <button
                    type="button"
                    onClick={() => onSelectAddress(address)}
                    className="w-full min-w-0 whitespace-normal text-left text-sm leading-relaxed text-[#28232E]"
                  >
                    <span className="block break-words font-semibold">
                      {address.recipient} · {address.street}, {address.number}
                    </span>
                    <span className="block break-words text-xs text-muted-foreground">
                      {address.district}
                    </span>
                    {address.complement ? (
                      <span className="block break-words text-xs text-muted-foreground">
                        {address.complement}
                      </span>
                    ) : null}
                    <span className="block break-words text-xs text-muted-foreground">
                      {address.city} - {address.state} | CEP {address.zip}
                    </span>
                  </button>
                  <div className="flex shrink-0 gap-1">
                    <button
                      type="button"
                      aria-label="Editar endereço"
                      onClick={() => {
                        onSelectAddress(address);
                        setEditingId(address.id);
                        setShowForm(true);
                      }}
                      className="grid size-8 place-items-center rounded-full text-muted-foreground hover:bg-white hover:text-primary"
                    >
                      <Pencil className="size-4" />
                    </button>
                    <button
                      type="button"
                      aria-label="Excluir endereço"
                      onClick={() => onDeleteAddress(address.id)}
                      className="grid size-8 place-items-center rounded-full text-muted-foreground hover:bg-red-50 hover:text-destructive"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
          <Button
            type="button"
            variant="outline"
            className="h-11 w-full"
            disabled={addresses.length >= 3}
            onClick={() => {
              setEditingId(undefined);
              setShowForm(true);
              onNewAddress();
            }}
          >
            + Novo endereço
          </Button>
        </div>
      ) : null}

      {addresses.length === 0 || showForm ? (
        <div className="mt-5 grid min-w-0 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Label htmlFor="checkout-recipient" className="mb-1.5 block">
              Destinatário
            </Label>
            <div className="relative">
              <Input
                id="checkout-recipient"
                autoComplete="name"
                placeholder="Nome de quem receberá"
                value={form.recipient}
                onChange={(e) => setField("recipient", e.target.value)}
                onBlur={() => markTouched("recipient")}
                className={addressFieldClass("recipient")}
              />
              {isAddressFieldValid("recipient") && !errors.recipient ? (
                <Check className="pointer-events-none absolute right-4 top-1/2 size-4 -translate-y-1/2 text-[#16A34A]" />
              ) : null}
            </div>
            {touched.recipient || errors.recipient ? (
              <FieldError message={errors.recipient} />
            ) : null}
          </div>
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-3">
              <Label htmlFor="checkout-zip">CEP</Label>
              {detectedLocation?.city && detectedLocation.state ? (
                <span className="truncate text-xs text-[#5F5965]">
                  {detectedLocation.city} / {detectedLocation.state}
                </span>
              ) : null}
            </div>
            <div className="relative">
              <Input
                id="checkout-zip"
                inputMode="numeric"
                autoComplete="postal-code"
                placeholder="00000-000"
                value={form.zip}
                onChange={(e) => handleCepChange(e.target.value)}
                onBlur={() => markTouched("zip")}
                className={cn(addressFieldClass("zip"), "border border-[#D9D9DE] bg-white")}
              />
              {isAddressFieldValid("zip") && !errors.zip ? (
                <Check className="pointer-events-none absolute right-4 top-1/2 size-4 -translate-y-1/2 text-[#16A34A]" />
              ) : null}
            </div>
            {cepLoading ? (
              <p className="mt-1 text-xs text-muted-foreground">Buscando endereço...</p>
            ) : null}
            {touched.zip || errors.zip ? <FieldError message={errors.zip} /> : null}
            {cepStatus === "unavailable" ? (
              <>
                <p className="mt-1 text-xs text-muted-foreground">
                  Não foi possível consultar o CEP agora. Você pode tentar novamente ou preencher o
                  endereço manualmente.
                </p>
                <button
                  type="button"
                  onClick={onManualAddress}
                  className="mt-2 text-xs font-semibold text-primary underline underline-offset-2"
                >
                  Preencher endereço manualmente
                </button>
              </>
            ) : null}
          </div>

          {addressFieldsVisible ? (
            <div>
              <Label htmlFor="checkout-street" className="mb-1.5 block">
                Endereço
              </Label>
              <div className="relative">
                <Input
                  id="checkout-street"
                  autoComplete="street-address"
                  placeholder="Rua, avenida..."
                  value={form.street}
                  onChange={(e) => setField("street", e.target.value)}
                  onBlur={() => markTouched("street")}
                  className={addressFieldClass("street")}
                />
                {isAddressFieldValid("street") && !errors.street ? (
                  <Check className="pointer-events-none absolute right-4 top-1/2 size-4 -translate-y-1/2 text-[#16A34A]" />
                ) : null}
              </div>
              {touched.street || errors.street ? <FieldError message={errors.street} /> : null}
            </div>
          ) : null}

          {addressFieldsVisible ? (
            <div className="grid min-w-0 grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] gap-4 [&>*]:min-w-0">
              <div className="min-w-0">
                <Label htmlFor="checkout-number" className="mb-1.5 block">
                  Número
                </Label>
                <div className="relative">
                  <Input
                    id="checkout-number"
                    autoComplete="off"
                    placeholder="123"
                    ref={numberRef}
                    value={form.number}
                    onChange={(e) => setField("number", e.target.value)}
                    onBlur={() => markTouched("number")}
                    className={addressFieldClass("number")}
                  />
                  {isAddressFieldValid("number") && !errors.number ? (
                    <Check className="pointer-events-none absolute right-4 top-1/2 size-4 -translate-y-1/2 text-[#16A34A]" />
                  ) : null}
                </div>
                {touched.number || errors.number ? <FieldError message={errors.number} /> : null}
              </div>
              <div className="min-w-0">
                <Label htmlFor="checkout-complement" className="mb-1.5 block">
                  Complemento
                </Label>
                <Input
                  id="checkout-complement"
                  autoComplete="off"
                  placeholder="Apto, bloco..."
                  value={form.complement}
                  onChange={(e) => setField("complement", e.target.value)}
                  className="h-12 w-full rounded-full border-0 bg-[#F5F5F7] shadow-none focus-visible:ring-1 focus-visible:ring-primary"
                />
              </div>
            </div>
          ) : null}

          {addressFieldsVisible ? (
            <div>
              <Label htmlFor="checkout-district" className="mb-1.5 block">
                Bairro
              </Label>
              <div className="relative">
                <Input
                  id="checkout-district"
                  autoComplete="address-level2"
                  placeholder="Seu bairro"
                  value={form.district}
                  onChange={(e) => setField("district", e.target.value)}
                  onBlur={() => markTouched("district")}
                  className={addressFieldClass("district")}
                />
                {isAddressFieldValid("district") && !errors.district ? (
                  <Check className="pointer-events-none absolute right-4 top-1/2 size-4 -translate-y-1/2 text-[#16A34A]" />
                ) : null}
              </div>
              {touched.district || errors.district ? (
                <FieldError message={errors.district} />
              ) : null}
            </div>
          ) : null}

          {addressFieldsVisible && cepStatus !== "found" ? (
            <div className="grid min-w-0 grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] gap-4 [&>*]:min-w-0">
              <div className="min-w-0">
                <Label htmlFor="checkout-city" className="mb-1.5 block">
                  Cidade
                </Label>
                <div className="relative">
                  <Input
                    id="checkout-city"
                    autoComplete="address-level2"
                    placeholder="Sua cidade"
                    value={form.city}
                    onChange={(e) => setField("city", e.target.value)}
                    onBlur={() => markTouched("city")}
                    className={addressFieldClass("city")}
                  />
                  {isAddressFieldValid("city") && !errors.city ? (
                    <Check className="pointer-events-none absolute right-4 top-1/2 size-4 -translate-y-1/2 text-[#16A34A]" />
                  ) : null}
                </div>
                {touched.city || errors.city ? <FieldError message={errors.city} /> : null}
              </div>
              <div className="min-w-0">
                <Label htmlFor="checkout-state" className="mb-1.5 block">
                  Estado
                </Label>
                <Select value={form.state} onValueChange={(value) => setField("state", value)}>
                  <SelectTrigger
                    id="checkout-state"
                    className={cn(addressFieldClass("state"), "relative pr-16")}
                    aria-label="Selecione o estado"
                    onBlur={() => markTouched("state")}
                  >
                    <SelectValue placeholder="Selecione o estado" />
                    {isAddressFieldValid("state") && !errors.state ? (
                      <Check className="pointer-events-none absolute right-8 size-4 text-[#16A34A]" />
                    ) : null}
                  </SelectTrigger>
                  <SelectContent position="popper">
                    {BRAZILIAN_STATES.map((state) => (
                      <SelectItem key={state.code} value={state.code}>
                        {state.code} — {state.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {touched.state || errors.state ? <FieldError message={errors.state} /> : null}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {addresses.length === 0 || showForm ? (
        <Button
          type="button"
          variant="outline"
          className="mt-5 h-11 w-full"
          onClick={handleSaveAddress}
          disabled={!addressFieldsVisible || cepStatus === "loading"}
        >
          {editingId !== undefined ? "ATUALIZAR ENDEREÇO" : "SALVAR ENDEREÇO"}
        </Button>
      ) : null}
      {addressCardVisible ? (
        <ShippingMethodCard selected={shippingMethod} onSelect={onShippingMethodChange} />
      ) : null}
      {addresses.length > 0 && editingId === undefined && selectedAddressId === null ? (
        <p className="mt-2 text-xs text-muted-foreground">Selecione um endereço para continuar.</p>
      ) : null}
      {addressCardVisible ? (
        <>
          <Button
            type="button"
            className="checkout-primary-action mt-5 h-12 w-full"
            onClick={onComplete}
            disabled={!isComplete || cepStatus === "loading"}
          >
            IR PARA PAGAMENTO
          </Button>
          <button
            type="button"
            onClick={onBack}
            className="mt-2.5 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-primary bg-white px-5 text-sm font-semibold text-primary transition-colors hover:bg-[#F8F3FF]"
          >
            <ArrowLeft className="size-4" />
            VOLTAR
          </button>
        </>
      ) : null}
    </section>
  );
}

function ShippingMethodCard({
  selected,
  onSelect,
}: {
  selected: ShippingMethod | null;
  onSelect: (method: ShippingMethod) => void;
}) {
  const methods: { id: ShippingMethod; name: string; price: string }[] = [
    { id: "economic", name: "Frete Econômico", price: FREE_SHIPPING_LABEL },
    { id: "fast", name: "Frete Rápido", price: formatPrice(FAST_SHIPPING_COST) },
  ];

  return (
    <div className="mt-6 space-y-2">
      <p className="text-sm text-[#28232E]">Escolha uma forma de entrega:</p>
      {methods.map((method) => {
        const isSelected = selected === method.id;
        return (
          <label
            key={method.id}
            className={cn(
              "grid min-h-[58px] w-full min-w-0 grid-cols-[18px_minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border bg-white px-3 py-2.5 transition-colors",
              isSelected ? "border-[#282828]" : "border-[#D5D5D5]",
            )}
          >
            <input
              type="radio"
              name="checkout-shipping-method"
              checked={isSelected}
              onChange={() => onSelect(method.id)}
              className="m-0 size-4 accent-primary"
            />
            <span className="min-w-0 text-left text-[13px] leading-tight">
              <span className="block truncate font-semibold text-[#28232E]">{method.name}</span>
              <span className="mt-1 block text-xs font-normal text-[#6B6472]">
                Entrega garantida
              </span>
            </span>
            <span className="shrink-0 text-right text-xs font-medium text-[#28232E]">
              {method.price}
            </span>
          </label>
        );
      })}
    </div>
  );
}

/* ------------------------------ Etapa 3 ------------------------------ */
function PaymentStep({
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

function PaymentBrickLoading() {
  return (
    <div className="animate-pulse rounded-lg bg-[#FAF9FB] p-5 text-sm text-muted-foreground">
      Carregando pagamento seguro...
    </div>
  );
}

function CardBrandMarks() {
  return (
    <span className="ml-2 inline-flex min-w-0 shrink items-center" aria-label="Bandeiras aceitas">
      <img
        src="/ban-cartao.png"
        alt="Bandeiras de cartões aceitas"
        className="h-[15px] w-[110px] max-w-[110px] object-contain lg:h-[22px] lg:w-[160px] lg:max-w-[160px]"
      />
    </span>
  );
}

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

function PaymentBrickFailure({ onRetry }: { onRetry: () => void }) {
  const [retrying, setRetrying] = useState(false);
  return (
    <div className="border border-destructive/20 bg-destructive/5 p-4 text-sm text-destructive">
      <p>Não foi possível carregar o pagamento com cartão.</p>
      <button
        type="button"
        className="mt-3 font-semibold underline"
        disabled={retrying}
        onClick={() => {
          setRetrying(true);
          onRetry();
          window.setTimeout(() => setRetrying(false), 250);
        }}
      >
        {retrying ? "Tentando novamente..." : "Tentar novamente"}
      </button>
    </div>
  );
}

function safeBrickErrorValue(value: unknown, depth = 0): unknown {
  if (depth > 2 || value == null || typeof value !== "object") return value;
  if (Array.isArray(value))
    return value.slice(0, 20).map((item) => safeBrickErrorValue(item, depth + 1));
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !/(token|card|cvv|security|access|secret|key|number)/i.test(key))
      .slice(0, 30)
      .map(([key, item]) => [key, safeBrickErrorValue(item, depth + 1)]),
  );
}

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

// Seção única de Order Bump usada por cartão, Pix e boleto: mesma seleção
// (linhas do carrinho), mesma elegibilidade e o MESMO box do Preview do
// Admin. Preço final sempre recalculado no backend — o frontend só envia o id.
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

function PaymentSavings({ total, originalPrice }: { total: number; originalPrice: number }) {
  const pixPrice = getPixPrice(total);
  const pixSavings = getPixSavings(total, pixPrice);
  const totalSavings = getTotalPixSavingsValue(originalPrice, total);

  return (
    <div className="mt-4 space-y-2">
      <div className="min-w-0 bg-[#F7F1FF] p-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <img src="/iconis-pix.png" alt="Pix" className="size-8 shrink-0 object-contain" />
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <span className="text-base font-bold text-[#28232E]">
                {formatPrice(pixPrice)} no pix
              </span>
              <span className="whitespace-nowrap rounded-full bg-primary px-1.5 py-0.5 text-[9px] font-bold uppercase leading-none text-white">
                5% de desconto
              </span>
            </div>
            <p className="mt-0.5 text-xs text-[#6D7280]">
              Pague com pix e economize {formatPrice(pixSavings)}
            </p>
          </div>
        </div>
      </div>

      <span className="inline-flex w-fit max-w-full bg-[#5F27B5] px-3 py-1.5 text-[11px] font-bold uppercase text-white sm:text-xs">
        ECONOMIA DE {formatPrice(totalSavings)}
      </span>
    </div>
  );
}

function PaymentMethodCard({
  active,
  onClick,
  icon,
  title,
  subtitle,
  badge,
  trailing,
  children,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  badge?: string | false;
  trailing?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "border-b border-[#E9E1F1] bg-transparent transition-colors duration-200",
        active ? "bg-[#FCFBFD]" : "bg-transparent",
      )}
    >
      <button
        type="button"
        role="radio"
        aria-checked={active}
        onClick={onClick}
        className={cn(
          "flex w-full min-w-0 items-center gap-2.5 px-1 py-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-inset sm:px-5 lg:gap-3 lg:py-4",
        )}
      >
        <span
          className={cn(
            "grid size-5 shrink-0 place-items-center rounded-full border-2 lg:size-6",
            active ? "border-primary" : "border-[#CFC6DD]",
          )}
          aria-hidden="true"
        >
          {active ? <span className="size-2.5 rounded-full bg-primary lg:size-3" /> : null}
        </span>
        <span
          className={cn(
            "grid size-8 shrink-0 place-items-center rounded-md lg:size-10 [&_svg]:lg:size-6",
            active ? "bg-primary/10 text-primary" : "bg-[#F4EFFA] text-[#7D728A]",
          )}
        >
          {icon}
        </span>
        <div className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-2 text-sm font-semibold text-[#1D1921] lg:text-base">
            <span className="min-w-0 truncate">{title}</span>
            {trailing ? <span className="ml-auto shrink-0">{trailing}</span> : null}
            {badge ? (
              <span className="ml-2 inline-block rounded-full bg-primary px-2 py-0.5 align-middle text-[10px] font-bold text-white lg:px-2.5 lg:text-xs">
                {badge}
              </span>
            ) : null}
          </span>
          <span
            className={cn(
              "block text-xs text-muted-foreground lg:text-sm",
              trailing ? "mt-0" : "mt-0.5",
            )}
          >
            {subtitle}
          </span>
        </div>
        <span className="shrink-0 text-[#7D728A]" aria-hidden="true">
          {active ? (
            <ChevronUp className="size-4 lg:size-5" />
          ) : (
            <ChevronDown className="size-4 lg:size-5" />
          )}
        </span>
      </button>
      {active ? children : null}
    </div>
  );
}

function CheckoutStoreReviews({ reviews }: { reviews: StoreReview[] }) {
  void reviews;
  const visibleReviews = [
    {
      id: "juliana",
      customerName: "Juliana",
      comment:
        "Fiquei surpresa com a qualidade. O produto é muito bonito e chegou exatamente como eu esperava.",
      rating: 5,
    },
    {
      id: "bruna",
      customerName: "Bruna",
      comment: "Compra super tranquila. Recebi tudo certinho, bem embalado e sem nenhum problema.",
      rating: 5,
    },
    {
      id: "larissa",
      customerName: "Larissa",
      comment: "Amei o produto! Dá pra perceber o cuidado nos detalhes. Já quero comprar outros.",
      rating: 5,
    },
  ];

  if (!visibleReviews.length) return null;

  return (
    <section className="container-page w-full min-w-0 max-w-3xl px-3 pb-8 pt-0 sm:pb-12 lg:max-w-none">
      <div className="border-t border-[#E8DDF4] pt-4 sm:pt-6">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">
          Quem compra recomenda
        </p>
        <h2 className="mt-1 font-sans text-xl font-semibold text-[#1D1921] sm:text-2xl">
          Avaliações de clientes
        </h2>
      </div>
      <div className="mt-2 lg:grid lg:grid-cols-3 lg:gap-4">
        {visibleReviews.map((review, index) => {
          const rating = Math.max(1, Math.min(5, Math.round(review.rating)));
          const displayName = formatReviewName(review.customerName);
          const isAna = index === 0;
          const isAmanda = index === visibleReviews.length - 1;
          return (
            <article
              key={review.id}
              className={cn(
                "flex min-w-0 gap-3 py-3 lg:flex-col lg:rounded-2xl lg:border lg:border-[#EEEAF1] lg:bg-white lg:p-4",
                index < visibleReviews.length - 1 && "border-b border-[#EEEAF1]",
              )}
            >
              <img
                src={isAmanda ? "/check-1.jpg" : isAna ? "/check-2.jpg" : "/check-3.jpg"}
                alt={`Avatar de ${displayName}`}
                className="size-14 shrink-0 rounded-full object-cover"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span
                    className="flex shrink-0 items-center gap-0.5 text-[#C9972B]"
                    aria-label={`${rating} de 5 estrelas`}
                  >
                    {Array.from({ length: 5 }, (_, starIndex) => (
                      <Star
                        key={starIndex}
                        className="size-3.5"
                        fill={starIndex < rating ? "currentColor" : "none"}
                        aria-hidden="true"
                      />
                    ))}
                  </span>
                  <p className="min-w-0 truncate text-sm font-semibold text-[#28232E]">
                    {displayName}
                  </p>
                </div>
                <blockquote className="mt-1 text-sm leading-relaxed text-[#746C7C]">
                  “{review.comment}”
                </blockquote>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

function formatReviewName(name: string): string {
  const minorWords = new Set(["da", "das", "de", "do", "dos", "e"]);
  return name
    .trim()
    .toLocaleLowerCase("pt-BR")
    .split(/\s+/)
    .map((word, index) =>
      index > 0 && minorWords.has(word)
        ? word
        : `${word.charAt(0).toLocaleUpperCase("pt-BR")}${word.slice(1)}`,
    )
    .join(" ");
}

function cardPaymentMessage(detail: string): string {
  const messages: Record<string, string> = {
    cc_rejected_bad_filled_card_number: "Confira o número do cartão.",
    cc_rejected_bad_filled_security_code: "Confira o código de segurança.",
    cc_rejected_bad_filled_date: "Confira a validade do cartão.",
    cc_rejected_expired: "O cartão está vencido.",
    cc_rejected_insufficient_amount: "Pagamento não autorizado. Tente outro cartão.",
    cc_rejected_call_for_authorize: "O pagamento precisa ser autorizado pelo banco.",
    cc_rejected_other_reason: "O pagamento não foi autorizado. Tente outro cartão.",
  };
  return messages[detail] ?? "Confira os dados do cartão ou tente outro meio de pagamento.";
}

/* ------------------------------ Resumo ------------------------------ */
function SummaryAside({
  items,
  setQty,
  removeFromCart,
  summary,
  coupon,
  setCoupon,
  appliedCoupon,
  couponValidating,
  onApplyCoupon,
  onRemoveCoupon,
  shippingReady,
  shippingMethod,
}: {
  items: ResolvedItem[];
  setQty: (slug: string, qty: number, variantId?: string | null) => void;
  removeFromCart: (slug: string, variantId?: string | null) => void;
  summary: ReturnType<typeof computeSummary>;
  coupon: string;
  setCoupon: (v: string) => void;
  appliedCoupon: AppliedCoupon | null;
  couponValidating: boolean;
  onApplyCoupon: () => void;
  onRemoveCoupon: () => void;
  shippingReady: boolean;
  shippingMethod: ShippingMethod | null;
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
                {hasOriginalTotal ? (
                  <span className="block whitespace-nowrap text-xs font-medium text-[#746C7C] line-through">
                    {formatPrice(originalTotal)}
                  </span>
                ) : null}
                <span className="block whitespace-nowrap text-xl font-bold tracking-tight text-primary sm:text-2xl">
                  {formatPrice(currentTotal)}
                </span>
                <span className="mt-1 block text-[10px] font-semibold leading-tight text-[#71677D]">
                  em até 12x no cartão
                </span>
              </dd>
            </div>
          </dl>
        </>
      ) : null}
    </div>
  );
}

/* ------------------------------ Etapa título ------------------------------ */
function StepTitle({ n, title, isComplete }: { n: number; title: string; isComplete: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <span
        className={cn(
          "grid size-8 place-items-center rounded-full text-sm font-bold transition-colors",
          n === 1 || isComplete ? "bg-primary text-white" : "bg-[#F0E8FA] text-primary",
        )}
        data-complete={isComplete}
      >
        {isComplete ? <Check className="size-4 text-white" /> : <>{n}</>}
      </span>
      <h2 className="font-sans text-lg font-semibold text-[#1D1921]">{title}</h2>
    </div>
  );
}

/* ------------------------------ Header/Footer checkout ------------------------------ */
function CheckoutHeader() {
  return (
    <header className="border-b border-[#E8DDF4] bg-white">
      <div className="container-page flex h-[76px] items-center justify-between">
        <Logo
          ariaLabel="Voltar para a Flor Leve"
          className="rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        />
        <span className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
          <Lock className="size-3.5 text-primary" /> Ambiente seguro
        </span>
      </div>
      <OfferCountdownBar />
    </header>
  );
}

const OFFER_COUNTDOWN_KEY = "florleve.checkout.offer-deadline";
const OFFER_DURATION_MS = 60 * 60 * 1000;

function OfferCountdownBar() {
  const [remainingMs, setRemainingMs] = useState<number | null>(null);

  useEffect(() => {
    const now = Date.now();
    let storedDeadline = 0;
    try {
      storedDeadline = Number(window.localStorage.getItem(OFFER_COUNTDOWN_KEY));
    } catch {
      storedDeadline = 0;
    }
    let deadline =
      Number.isFinite(storedDeadline) && storedDeadline > now
        ? storedDeadline
        : now + OFFER_DURATION_MS;
    try {
      window.localStorage.setItem(OFFER_COUNTDOWN_KEY, String(deadline));
    } catch {
      // O timer continua funcionando apenas em memória.
    }

    const update = () => {
      const current = Date.now();
      if (current >= deadline) {
        deadline = current + OFFER_DURATION_MS;
        try {
          window.localStorage.setItem(OFFER_COUNTDOWN_KEY, String(deadline));
        } catch {
          // O timer continua funcionando apenas em memória.
        }
        setRemainingMs(OFFER_DURATION_MS);
        return;
      }
      setRemainingMs(deadline - current);
    };

    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const totalSeconds = Math.max(0, Math.floor((remainingMs ?? OFFER_DURATION_MS) / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const time = [hours, minutes, seconds].map((unit) => String(unit).padStart(2, "0")).join(":");

  return (
    <div className="flex min-h-10 items-center justify-center gap-1.5 bg-[#EDE9FE] px-3 py-2 text-center text-xs font-medium text-[#3B176D] sm:text-sm">
      <Clock3 className="size-4 shrink-0 text-[#7C3AED]" aria-hidden="true" />
      <span className="inline-flex items-center gap-1.5">
        Oferta termina em <strong className="font-extrabold tracking-wide">{time}</strong>
      </span>
    </div>
  );
}

function CheckoutFooter() {
  const [settings, setSettings] = useState<StoreSettings | null>(null);

  useEffect(() => {
    getStoreSettings()
      .then(setSettings)
      .catch(() => setSettings(null));
  }, []);

  const whatsappUrl = settings?.whatsapp ? getWhatsAppUrl(settings.whatsapp) : "";
  return (
    <footer className="w-full max-w-full overflow-hidden bg-[#28232E] text-white">
      <div className="container-page mx-auto flex max-w-3xl flex-col items-center px-4 py-9 text-center sm:px-6 sm:py-11">
        <h2 className="font-sans text-sm font-semibold tracking-[0.08em] text-[#F5EFFF]">
          Formas de pagamento
        </h2>

        <div className="relative mt-4 h-12 w-full max-w-[370px] overflow-hidden sm:h-[54px]">
          <img
            src="/banner-cke.png"
            alt="American Express, Visa, Mastercard, Elo, Hipercard e Pix"
            className="absolute inset-0 h-full w-full object-cover object-[center_54%]"
          />
        </div>

        <div className="mt-7 space-y-1 text-xs leading-relaxed text-[#E8DFEF] sm:mt-8 sm:text-sm">
          <p>
            © {new Date().getFullYear()} {settings?.storeName || "Flor Leve"}. Todos os direitos
            reservados.
          </p>
          {settings?.whatsapp || settings?.email ? (
            <p className="flex flex-wrap justify-center gap-x-3 gap-y-1">
              {settings.whatsapp && whatsappUrl ? (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="transition-colors hover:text-white hover:underline"
                >
                  WhatsApp: {settings.whatsapp}
                </a>
              ) : null}
              {settings.email ? (
                <a
                  href={`mailto:${settings.email}`}
                  className="transition-colors hover:text-white hover:underline"
                >
                  E-mail: {settings.email}
                </a>
              ) : null}
            </p>
          ) : null}
        </div>

        <nav
          aria-label="Links do checkout"
          className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 border-t border-white/10 pt-5 text-xs text-[#E8DFEF] sm:mt-7 sm:pt-6 sm:text-sm"
        >
          <Link to="/contato" className="transition-colors hover:text-white hover:underline">
            Contato
          </Link>
          <Link
            to="/politica-de-privacidade"
            className="transition-colors hover:text-white hover:underline"
          >
            Privacidade
          </Link>
          <Link to="/termos-de-uso" className="transition-colors hover:text-white hover:underline">
            Termos
          </Link>
          <Link to="/carrinho" className="transition-colors hover:text-white hover:underline">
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
