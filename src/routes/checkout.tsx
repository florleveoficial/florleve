import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState, useEffect, useRef } from "react";
import { toast } from "sonner";
import {
  Lock,
  Clock3,
  Minus,
  Plus,
  ShieldCheck,
  Trash2,
  Pencil,
  ArrowLeft,
  Barcode,
  ShoppingBag,
  Truck,
  CreditCard,
  QrCode,
  X,
  Check,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { Logo } from "@/components/Logo";
import { MediaSlot } from "@/components/MediaSlot";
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
  getInstallments,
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
} from "@/lib/checkout";
import { formatPrice, installment } from "@/lib/catalog";
import { cn } from "@/lib/utils";
import { getStoreSettings, getWhatsAppUrl, type StoreSettings } from "@/lib/settings-db";
import { initMercadoPago, Payment, usePaymentBrick } from "@mercadopago/sdk-react";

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
    const products = await getPublicProducts();
    return { products };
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

type PixPaymentData = {
  orderId?: string;
  orderNumber?: string;
  paymentId?: string;
  createdAt?: string;
  qrCode?: string;
  qrCodeBase64?: string;
  ticketUrl?: string;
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
  const { cart, setQty, removeFromCart, clearCart, hydrated: cartHydrated } = useStore();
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
  const [method, setMethod] = useState<"pix" | "card">(initialDraft?.paymentMethod ?? "pix");
  const [coupon, setCoupon] = useState(initialDraft?.coupon ?? "");
  const [processing, setProcessing] = useState(false);
  const [pixData, setPixData] = useState<PixPaymentData | null>(() => readStoredPixPayment());
  const [showPixModal, setShowPixModal] = useState(() => Boolean(readStoredPixPayment()?.orderId));
  const [addresses, setAddresses] = useState<SavedAddress[]>(() => initialDraft?.addresses ?? []);
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(
    initialDraft?.selectedAddressId ?? null,
  );
  const [shippingMethod, setShippingMethod] = useState<ShippingMethod | null>(
    initialDraft?.shippingMethod ?? "economic",
  );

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
      .map(({ line, product }) => ({ line, product, variant: resolveVariant(product, line) }));
  }, [cart, loader.products]);

  const summary = useMemo(
    () => computeSummary(items, shippingMethod === "fast" ? FAST_SHIPPING_COST : 0),
    [items, shippingMethod],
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
  const isEmpty = items.length === 0;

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
      cepStatus,
      cepData,
      paymentMethod: method,
      cart,
    });
  }, [
    addresses,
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
    if (isHydrated && cartHydrated && isEmpty) clearCheckoutDraft();
  }, [cartHydrated, isEmpty, isHydrated]);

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

  async function handleSubmit() {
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
        throw new Error("Sua sessão expirou. Entre novamente para finalizar o pedido.");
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
              recipient: form.recipient,
              zipCode: form.zip.replace(/\D/g, ""),
              street: form.street,
              number: form.number,
              complement: form.complement,
              district: form.district,
              city: form.city,
              state: form.state.toUpperCase(),
            },
            paymentMethod: method === "card" ? "credit_card" : "pix",
            installments: method === "card" ? 1 : undefined,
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
        setShowPixModal(true);
        toast.success("PIX gerado! Escaneie o QR Code ou copie o código.");
      } else if (method === "card") {
        // For card, the payment is processed via Payment Brick
        // The edge function already created the payment with the token
        if (data.orderId) {
          toast.success("Pagamento processado com sucesso!");
          clearCheckoutDraft();
          // Redirect to success page
          window.location.href = "/conta?tab=pedidos";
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
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.access_token) {
        throw new Error("Sua sessão expirou. Entre novamente para finalizar o pedido.");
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
              recipient: form.recipient,
              zipCode: form.zip.replace(/\D/g, ""),
              street: form.street,
              number: form.number,
              complement: form.complement,
              district: form.district,
              city: form.city,
              state: form.state.toUpperCase(),
            },
            paymentMethod: "credit_card",
            cardToken: (formData as { token?: string }).token ?? "",
            installments: (formData as { installments?: number }).installments ?? 1,
          }),
        },
      );

      const data = await response.json();
      setProcessing(false);

      if (!response.ok) {
        console.error("Create card payment failed", response.status, JSON.stringify(data, null, 2));
        throw new Error(data.error || "Erro ao processar pagamento");
      }

      if (data.orderId) {
        toast.success("Pagamento aprovado!");
        clearCart();
        clearCheckoutDraft();
        window.location.href = "/conta?tab=pedidos";
      }
    } catch (error) {
      setProcessing(false);
      toast.error("Não foi possível concluir o pagamento.", {
        description: error instanceof Error ? error.message : "Erro desconhecido",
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

      <main className="container-page w-full min-w-0 max-w-full overflow-x-clip px-3 pb-28 pt-5 sm:pb-16 sm:pt-8 [&_iframe]:max-w-full [&_img]:h-auto [&_img]:max-w-full [&_input]:box-border [&_input]:max-w-full [&_input]:min-w-0 [&_input]:w-full [&_textarea]:box-border [&_textarea]:max-w-full">
        <div className="relative mb-5 grid w-full min-w-0 grid-cols-3 border-b border-[#E8DDF4] bg-white px-1 py-3 shadow-none sm:mb-8 sm:rounded-2xl sm:border sm:px-6 sm:py-4 sm:shadow-soft">
          <div className="pointer-events-none absolute inset-x-0 top-6 h-px bg-border sm:top-[30px]">
            <div
              className="h-full bg-primary transition-[width] duration-300 ease-out"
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
                className="relative z-10 flex min-w-0 flex-col items-center gap-2 text-center"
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

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(340px,0.85fr)] lg:gap-8 xl:gap-12">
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
                  if (validateDeliveryAddress()) goToStep("payment");
                  else toast.error("Revise os dados de entrega para continuar.");
                }}
                onBack={() => goToStep("identification")}
                isComplete={!!isDeliveryComplete}
              />
            </div>

            {/* Step 3: Payment */}
            <div
              className={cn(
                "min-w-0 overflow-hidden transition-all duration-300 ease-in-out",
                currentStep === "payment"
                  ? "visible max-h-[2000px] opacity-100"
                  : "invisible max-h-0 opacity-0",
              )}
            >
              <PaymentStep
                method={method}
                setMethod={setMethod}
                total={summary.total}
                originalPrice={originalPrice}
                onCardSubmit={handleCardSubmit}
                payerEmail={form.email}
                onBack={() => goToStep("delivery")}
              />

              <SecurityNote />
            </div>

            {currentStep === "payment" ? (
              <>
                <CheckoutBenefits />
              </>
            ) : null}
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
              showFinalize={currentStep === "payment"}
              shippingReady={!!isDeliveryComplete}
            />
          </div>
        </div>
      </main>

      {currentStep === "payment" ? (
        <MobileActionBar summary={summary} processing={processing} onSubmit={handleSubmit} />
      ) : null}

      <PixModal
        isOpen={showPixModal}
        onClose={() => setShowPixModal(false)}
        onPaid={() => {
          clearCart();
          clearCheckoutDraft();
        }}
        pixData={pixData}
      />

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
          className="h-[52px] min-w-0 flex-1 text-base font-semibold sm:max-w-[190px]"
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
  onPaid,
  pixData,
}: {
  isOpen: boolean;
  onClose: () => void;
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
}) {
  const [status, setStatus] = useState("pending");
  const [remainingMs, setRemainingMs] = useState(24 * 60 * 60 * 1000);
  const [activePaymentId, setActivePaymentId] = useState(pixData?.paymentId);

  useEffect(() => {
    setActivePaymentId(pixData?.paymentId);
  }, [pixData?.paymentId]);

  useEffect(() => {
    if (!isOpen || !pixData?.orderId) return;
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
  }, [activePaymentId, isOpen, pixData]);

  useEffect(() => {
    if (!isOpen || !pixData) return;
    const createdAt = pixData.createdAt ? new Date(pixData.createdAt).getTime() : Date.now();
    const expiresAt = createdAt + 24 * 60 * 60 * 1000;
    const updateRemaining = () => setRemainingMs(Math.max(0, expiresAt - Date.now()));
    updateRemaining();
    const timer = window.setInterval(updateRemaining, 1000);
    return () => window.clearInterval(timer);
  }, [isOpen, pixData]);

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
          <div className="text-center mb-4">
            <img
              src={`data:image/png;base64,${pixData.qrCodeBase64}`}
              alt="QR Code PIX"
              className="mx-auto max-w-xs"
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
              className="mt-2 w-full rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-primary/90"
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

        {status !== "approved" && (
          <Button className="mt-6 w-full" onClick={onClose}>
            Fechar
          </Button>
        )}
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
      <Button type="button" className="mt-6 h-12 w-full" onClick={onComplete}>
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
      "pr-10",
      errors[field]
        ? "border-destructive bg-[#FFF1F4]"
        : isAddressFieldValid(field)
          ? "border-[#22C55E] bg-[#F0FDF4]"
          : undefined,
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
              Destinatário *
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
            <Label htmlFor="checkout-zip" className="mb-1.5 block">
              CEP *
            </Label>
            <div className="relative">
              <Input
                id="checkout-zip"
                inputMode="numeric"
                autoComplete="postal-code"
                placeholder="00000-000"
                value={form.zip}
                onChange={(e) => handleCepChange(e.target.value)}
                onBlur={() => markTouched("zip")}
                className={addressFieldClass("zip")}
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
                Endereço *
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
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label htmlFor="checkout-number" className="mb-1.5 block">
                  Número *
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
          ) : null}

          {addressFieldsVisible ? (
            <div>
              <Label htmlFor="checkout-district" className="mb-1.5 block">
                Bairro *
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

          {addressFieldsVisible ? (
            <div className="grid grid-cols-[1.6fr_1fr] gap-4">
              <div>
                <Label htmlFor="checkout-city" className="mb-1.5 block">
                  Cidade *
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
              <div>
                <Label htmlFor="checkout-state" className="mb-1.5 block">
                  Estado *
                </Label>
                <Select value={form.state} onValueChange={(value) => setField("state", value)}>
                  <SelectTrigger
                    id="checkout-state"
                    className={cn(addressFieldClass("state"), "relative pr-10")}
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
            className="mt-5 h-12 w-full"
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
              "grid min-h-[58px] w-full min-w-0 grid-cols-[18px_minmax(0,1fr)_auto] items-center gap-3 rounded-lg border px-3 py-2.5 transition-colors",
              isSelected ? "border-[#282828] bg-[#F5F6F7]" : "border-[#D5D5D5] bg-white",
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
  total,
  originalPrice,
  onCardSubmit,
  payerEmail,
  onBack,
}: {
  method: "pix" | "card";
  setMethod: (m: "pix" | "card") => void;
  total: number;
  originalPrice: number;
  onCardSubmit: (formData: unknown) => Promise<void>;
  payerEmail: string;
  onBack: () => void;
}) {
  return (
    <section className="w-full min-w-0 max-w-full overflow-hidden rounded-2xl border border-border bg-white p-4 shadow-soft sm:p-7">
      <StepTitle n={3} title="Pagamento" isComplete={false} />

      <div className="mt-6 grid min-w-0 gap-3 sm:grid-cols-2">
        <PaymentCard
          active={method === "card"}
          onClick={() => setMethod("card")}
          icon={<CreditCard className="size-5" />}
          title="Cartão de crédito"
          subtitle="Pague em até 12x sem juros."
          badge={false}
          value={total}
        />
        <PaymentCard
          active={method === "pix"}
          onClick={() => setMethod("pix")}
          icon={<QrCode className="size-5" />}
          title="PIX"
          subtitle="Pagamento rápido e seguro."
          badge="5% OFF"
          value={total}
        />
      </div>

      {method === "card" ? (
        <CardPaymentDetails total={total} />
      ) : (
        <PaymentSavings total={total} originalPrice={originalPrice} />
      )}

      {method === "card" && (
        <div className="mt-6 min-w-0 max-w-full overflow-hidden">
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
      <button
        type="button"
        onClick={onBack}
        className="mt-2.5 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-primary bg-white px-5 text-sm font-semibold text-primary transition-colors hover:bg-[#F8F3FF]"
      >
        <ArrowLeft className="size-4" />
        VOLTAR
      </button>
    </section>
  );
}

function PaymentSavings({ total, originalPrice }: { total: number; originalPrice: number }) {
  const pixPrice = getPixPrice(total);
  const pixSavings = getPixSavings(total, pixPrice);
  const totalSavings = getTotalPixSavingsValue(originalPrice, total);

  return (
    <div className="mt-4 space-y-2">
      <div className="flex min-w-0 items-center justify-between gap-3 rounded-xl border border-[#E9E1F1] bg-[#FBF8FF] p-3.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-[#F0E8FA] text-primary">
            <Barcode className="size-5" aria-hidden="true" />
          </span>
          <span className="min-w-0 text-sm font-medium text-[#28232E]">Boleto bancário</span>
        </div>
        <span className="shrink-0 text-sm font-semibold text-[#28232E]">{formatPrice(total)}</span>
      </div>

      <div className="min-w-0 rounded-md border border-[#E9E1F1] bg-[#F7F1FF] p-2.5">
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

      <span className="inline-flex w-fit max-w-full rounded-full bg-[#5F27B5] px-3.5 py-1.5 text-[11px] font-bold uppercase text-white sm:text-xs">
        ECONOMIA DE {formatPrice(totalSavings)}
      </span>
    </div>
  );
}

const paymentBrands = ["Mastercard", "Visa", "Elo", "Hipercard", "Amex"] as const;

function CardPaymentDetails({ total }: { total: number }) {
  const installments = getInstallments(total);
  const columns = [installments.slice(0, 6), installments.slice(6)];

  return (
    <div className="mt-4 min-w-0 rounded-xl border border-[#E9E1F1] bg-white p-3.5">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 border-b border-[#F1ECF8] pb-3">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5" aria-label="Bandeiras aceitas">
          {paymentBrands.map((brand) => (
            <span
              key={brand}
              className="rounded-md border border-[#E9E1F1] bg-[#FBF8FF] px-2 py-1 text-[10px] font-semibold text-[#5F27B5]"
            >
              {brand}
            </span>
          ))}
        </div>
        <span className="text-xs font-medium text-[#5F27B5]">Parcelas</span>
      </div>
      <div className="grid min-w-0 grid-cols-2 gap-x-8 gap-y-1.5 pt-3 text-xs text-[#6D7280]">
        {columns.map((column, columnIndex) => (
          <div key={columnIndex} className="space-y-1.5">
            {column.map(({ number, value }) => (
              <span key={number} className="flex min-w-0 justify-between gap-2">
                <span>{number}x de</span>
                <span className="font-medium text-[#28232E]">{formatPrice(value)}</span>
              </span>
            ))}
          </div>
        ))}
      </div>
      <div className="mt-2.5 flex min-w-0 items-center gap-4 border-t border-[#F1ECF8] pt-2.5 text-xs text-[#6D7280]">
        <span className="flex shrink-0 items-center gap-1.5">
          <Barcode className="size-3.5 shrink-0 text-[#7C3AED]" aria-hidden="true" />
          Boleto
        </span>
        <span className="font-semibold text-[#28232E]">{formatPrice(total)}</span>
      </div>
    </div>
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
        "relative flex min-w-0 items-start gap-3 rounded-xl border-2 p-4 text-left transition-colors",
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
            <span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-bold text-white">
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
  showFinalize,
  shippingReady,
}: {
  items: ResolvedItem[];
  setQty: (slug: string, qty: number, variantId?: string | null) => void;
  removeFromCart: (slug: string, variantId?: string | null) => void;
  summary: ReturnType<typeof computeSummary>;
  coupon: string;
  setCoupon: (v: string) => void;
  processing: boolean;
  onSubmit: () => void;
  showFinalize: boolean;
  shippingReady: boolean;
}) {
  const [couponApplied, setCouponApplied] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const originalTotal = items.reduce((total, { line, product, variant }) => {
    const unit = resolveUnitPrice({ line, product, variant });
    const normalPrice = variant?.compareAtPrice ?? product.oldPrice;
    return total + (normalPrice != null && normalPrice > unit ? normalPrice : unit) * line.qty;
  }, 0);
  const currentTotal = summary.total;
  const hasOriginalProductsTotal = originalTotal > summary.subtotal;
  const hasOriginalTotal = originalTotal > currentTotal;

  function applyCoupon() {
    if (!coupon.trim()) return;
    // Cupons ainda não possuem backend real no projeto. Não simulamos desconto.
    toast.info("Cupom não aplicado: a aplicação de cupons ainda não está conectada.");
  }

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
                  key={`${product.slug}-${line.variantId ?? "default"}`}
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
                      {product.name}
                    </p>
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
                          onClick={() => setQty(product.slug, line.qty - 1, line.variantId)}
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
                          onClick={() => setQty(product.slug, line.qty + 1, line.variantId)}
                          className="grid size-6 place-items-center rounded-full text-[#655975] transition-colors hover:bg-white hover:text-primary"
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

          {/* Cupom */}
          <div className="mt-5 border-t border-[#F0ECF4] pt-5">
            <p className="text-sm font-semibold text-[#28232E]">Tem um cupom?</p>
          </div>
          <div className="mt-3 flex min-w-0 items-stretch gap-2">
            <Input
              aria-label="Cupom de desconto"
              placeholder="Código do cupom"
              value={coupon}
              onChange={(e) => setCoupon(e.target.value)}
              className="h-10 min-w-0 flex-1 rounded-full border-0 bg-[#F7F4FA] px-4 text-xs shadow-none placeholder:text-[#958BA0] focus-visible:ring-1 focus-visible:ring-primary"
            />
            <Button
              type="button"
              className="h-10 shrink-0 rounded-full bg-primary px-4 text-[11px] font-bold uppercase tracking-wide text-white shadow-[0_3px_8px_rgba(124,58,237,0.16)] hover:bg-primary-hover"
              onClick={applyCoupon}
              disabled={couponApplied}
            >
              Adicionar
            </Button>
          </div>

          <dl className="mt-5 space-y-3 rounded-[15px] bg-[#F7F4FA] p-4 text-sm sm:p-5">
            <div className="flex min-w-0 justify-between gap-3">
              <dt className="min-w-0 text-xs text-[#655975]">Produtos</dt>
              <dd className="shrink-0 whitespace-nowrap text-right text-xs font-medium text-[#302938]">
                {hasOriginalProductsTotal ? (
                  <span className="block text-[#746C7C] line-through">
                    {formatPrice(originalTotal)}
                  </span>
                ) : null}
                {formatPrice(summary.subtotal)}
              </dd>
            </div>
            <div className="flex min-w-0 justify-between gap-3 text-primary">
              <dt className="min-w-0 text-xs">Total no Pix</dt>
              <dd className="shrink-0 whitespace-nowrap text-right text-xs font-semibold">
                {formatPrice(getPixPrice(shippingReady ? summary.total : summary.subtotal))}
              </dd>
            </div>
            <div className="flex min-w-0 justify-between gap-3">
              <dt className="min-w-0 text-xs text-[#655975]">Frete Econômico</dt>
              <dd className="shrink-0 whitespace-nowrap text-right text-xs font-semibold text-[#15803D]">
                {summary.shipping === 0 ? FREE_SHIPPING_LABEL : formatPrice(summary.shipping)}
              </dd>
            </div>
            {summary.discount > 0 ? (
              <div className="flex min-w-0 justify-between gap-3 text-[#15803D]">
                <dt className="min-w-0 text-xs">Desconto</dt>
                <dd className="shrink-0 whitespace-nowrap text-right">
                  - {formatPrice(summary.discount)}
                </dd>
              </div>
            ) : null}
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

          {showFinalize ? (
            <Button
              className="mt-5 h-[56px] w-full text-base font-semibold"
              size="lg"
              disabled={processing}
              onClick={onSubmit}
            >
              {processing ? "Processando..." : "Finalizar compra"}
            </Button>
          ) : null}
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
      <OfferCountdownBar />
      <div className="container-page flex h-[76px] items-center justify-between">
        <Logo
          ariaLabel="Voltar para a Flor Leve"
          className="rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        />
        <span className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
          <Lock className="size-3.5 text-primary" /> Ambiente seguro
        </span>
      </div>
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
    <div className="flex min-h-10 items-center justify-center gap-2 bg-[#EDE9FE] px-3 py-2 text-center text-xs font-medium text-[#3B176D] sm:text-sm">
      <Clock3 className="size-4 shrink-0 text-[#7C3AED]" aria-hidden="true" />
      <span>
        Oferta termina em <strong className="font-extrabold tracking-wide">{time}</strong>
      </span>
    </div>
  );
}

function CheckoutBenefits() {
  const benefits = [
    { title: "Compra protegida", text: "Seus dados ficam seguros." },
    { title: "Atendimento Flor Leve", text: "Estamos aqui para ajudar." },
    { title: "Privacidade e segurança", text: "Seus dados ficam protegidos." },
  ];

  return (
    <section className="grid gap-3 rounded-2xl border border-[#E8DDF4] bg-[#FBF8FF] p-4 sm:grid-cols-3 sm:p-5">
      {benefits.map(({ title, text }) => (
        <div key={title as string} className="flex items-start gap-3 sm:block">
          <span className="mt-0.5 shrink-0 text-[11px] tracking-[0.12em] text-[#C9A46C] sm:mb-2">
            ★★★★★
          </span>
          <div>
            <p className="text-sm font-semibold text-[#28232E]">{title}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">{text}</p>
          </div>
        </div>
      ))}
    </section>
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
        <h2 className="text-sm font-semibold tracking-[0.08em] text-[#F5EFFF]">
          Formas de pagamento
        </h2>

        <div className="relative mt-5 h-14 w-full max-w-[420px] overflow-hidden sm:h-16">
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
