import type { Product, ProductVariant } from "@florleve/shared/lib/catalog";
import type { CartLine } from "@florleve/shared/lib/store";

/**
 * Ferramentas do checkout Flor Leve: máscaras, validação, cálculo de preço e
 * arquitetura de consulta de CEP. Nenhum dado fictício ou flag inventado aqui.
 */

export const FREE_SHIPPING_LABEL = "GRÁTIS";
export const PIX_DISCOUNT_PERCENT = 5;

export function formatCurrency(value: number): string {
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function roundCurrency(value: number): number {
  return Math.round(value * 100) / 100;
}

export function getProductDiscountValue(compareAtPrice: number, price: number): number {
  return compareAtPrice > price ? roundCurrency(compareAtPrice - price) : 0;
}

export function getProductDiscountPercent(compareAtPrice: number, price: number): number {
  return compareAtPrice > price ? Math.round(((compareAtPrice - price) / compareAtPrice) * 100) : 0;
}

export function getPixPrice(price: number, pixDiscountPercent = PIX_DISCOUNT_PERCENT): number {
  return roundCurrency(price - (price * pixDiscountPercent) / 100);
}

export function getPixDiscountValue(
  price: number,
  pixDiscountPercent = PIX_DISCOUNT_PERCENT,
): number {
  return roundCurrency(price - getPixPrice(price, pixDiscountPercent));
}

export function getPixSavings(price: number, pixPrice = getPixPrice(price)): number {
  return roundCurrency(price - pixPrice);
}

export function getInstallments(price: number, maxInstallments = 12) {
  return Array.from({ length: maxInstallments }, (_, index) => {
    const number = index + 1;
    return { number, value: roundCurrency(price / number) };
  });
}

export function getTotalPixSavingsValue(
  compareAtPrice: number,
  price: number,
  pixDiscountPercent = PIX_DISCOUNT_PERCENT,
): number {
  const pixPrice = getPixPrice(price, pixDiscountPercent);
  return roundCurrency(
    compareAtPrice > price
      ? compareAtPrice - pixPrice
      : getPixDiscountValue(price, pixDiscountPercent),
  );
}

export function getTotalPixDiscountPercent(
  compareAtPrice: number,
  price: number,
  pixDiscountPercent = PIX_DISCOUNT_PERCENT,
): number {
  const pixPrice = getPixPrice(price, pixDiscountPercent);
  return compareAtPrice > price
    ? Math.round(((compareAtPrice - pixPrice) / compareAtPrice) * 100)
    : pixDiscountPercent;
}

export function getShippingCost(): number {
  return 0;
}

export type ResolvedItem = {
  line: CartLine;
  product: Product;
  variant: ProductVariant | null;
};

export function resolveVariant(product: Product, line: CartLine): ProductVariant | null {
  if (!line.variantId || !product.variants?.variants) return null;
  return product.variants.variants.find((v) => v.id === line.variantId) ?? null;
}

export function resolveUnitPrice(item: ResolvedItem): number {
  if (item.line.orderBumpPrice != null && item.line.orderBumpPrice >= 0) {
    return item.line.orderBumpPrice;
  }
  const variantPrice = item.variant?.price;
  if (item.variant && variantPrice != null && variantPrice > 0) return variantPrice;
  if (item.line.variantPrice != null && item.line.variantPrice > 0) return item.line.variantPrice;
  return Number(item.product.price ?? 0);
}

export type PriceSummary = {
  subtotal: number;
  discount: number;
  shipping: number;
  total: number;
};

export function computeSummary(
  items: ResolvedItem[],
  selectedShippingCost?: number,
  couponDiscount = 0,
): PriceSummary {
  const subtotal = items.reduce((sum, i) => sum + resolveUnitPrice(i) * i.line.qty, 0);
  // Desconto de cupom validado no backend (coupons-validate). O frontend apenas
  // exibe o valor retornado pelo servidor — nunca calcula nem define desconto.
  const discount = Math.min(Math.max(0, roundCurrency(couponDiscount)), subtotal);
  const shipping = selectedShippingCost ?? getShippingCost();
  const total = Math.max(0, subtotal - discount + shipping);
  return { subtotal, discount, shipping, total };
}

export function computeShipping(subtotal: number): number {
  void subtotal;
  return getShippingCost();
}

/* -------------------------------------------------------------------------- */
/* Máscaras brasileiras                                                        */
/* -------------------------------------------------------------------------- */

export function maskCpf(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 11);
  const parts: string[] = [];
  if (digits.length > 0) parts.push(digits.slice(0, 3));
  if (digits.length > 3) parts.push(digits.slice(3, 6));
  if (digits.length > 6) parts.push(digits.slice(6, 9));
  if (digits.length > 9) parts.push(digits.slice(9, 11));
  return parts.join(".");
}

export function maskPhone(value: string): string {
  const rawDigits = value.replace(/\D/g, "");
  const nationalDigits =
    rawDigits.length > 11 && rawDigits.startsWith("55") ? rawDigits.slice(2) : rawDigits;
  const digits = nationalDigits.slice(0, 11);
  if (digits.length === 0) return "";
  if (digits.length <= 2) return `(${digits})`;
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10)
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}

export function maskCep(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 8);
  return digits.length > 5 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : digits;
}

export function onlyDigits(value: string): string {
  return value.replace(/\D/g, "");
}

export function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());
}

export function isValidCpf(value: string): boolean {
  const digits = onlyDigits(value);
  if (digits.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(digits[i]) * (10 - i);
  let check = (sum * 10) % 11;
  if (check === 10 || check === 11) check = 0;
  if (check !== Number(digits[9])) return false;
  sum = 0;
  for (let i = 0; i < 10; i++) sum += Number(digits[i]) * (11 - i);
  check = (sum * 10) % 11;
  if (check === 10 || check === 11) check = 0;
  return check === Number(digits[10]);
}

export function isValidPhone(value: string): boolean {
  const digits = onlyDigits(value);
  if (digits.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(digits)) return false;
  if (Number(digits.slice(0, 2)) < 10) return false;
  return digits[2] === "9";
}

export function isValidCep(value: string): boolean {
  return onlyDigits(value).length === 8;
}

export function isValidUf(value: string): boolean {
  const ufs = [
    "AC",
    "AL",
    "AP",
    "AM",
    "BA",
    "CE",
    "DF",
    "ES",
    "GO",
    "MA",
    "MT",
    "MS",
    "MG",
    "PA",
    "PB",
    "PR",
    "PE",
    "PI",
    "RJ",
    "RN",
    "RS",
    "RO",
    "RR",
    "SC",
    "SP",
    "SE",
    "TO",
  ];
  return ufs.includes(value.toUpperCase());
}

/* -------------------------------------------------------------------------- */
/* Arquitetura de consulta de CEP.                                             */
/* Sem serviço próprio no projeto, usamos o ViaCEP público (sem chave).        */
/* Nunca quebra o checkout: em caso de falha, apenas não autopreenche.         */
/* -------------------------------------------------------------------------- */

export type CepResult = {
  street: string;
  district: string;
  city: string;
  state: string;
};

export type ShippingAddressData = {
  cep: string;
  street: string;
  district: string;
  city: string;
  state: string;
  source: "cep" | "manual";
};

export type ShippingAddressFields = {
  zip: string;
  street: string;
  number: string;
  district: string;
  city: string;
  state: string;
};

export type ShippingAddressErrors = Partial<Record<keyof ShippingAddressFields, string>>;

export type ShippingAddressValidation = {
  valid: boolean;
  errors: ShippingAddressErrors;
};

export function normalizeStreet(value: string): string {
  const normalized = value.trim().replace(/\s+/g, " ");
  return normalized.replace(/^(\S+)(?:\s+\1)+\b/i, "$1");
}

export function validateShippingAddress(
  address: ShippingAddressFields,
  options: {
    cepData?: ShippingAddressData | null;
    cepStatus?: "idle" | "loading" | "found" | "not_found" | "unavailable" | "manual";
  } = {},
): ShippingAddressValidation {
  const errors: ShippingAddressErrors = {};
  const cepDigits = onlyDigits(address.zip);
  const cepData = options.cepData;

  if (cepDigits.length !== 8) errors.zip = "Informe um CEP válido.";
  else if (options.cepStatus === "loading") errors.zip = "Aguarde a consulta do CEP.";
  else if (options.cepStatus === "not_found") errors.zip = "CEP não encontrado.";
  else if (options.cepStatus === "unavailable") errors.zip = "Não foi possível validar este CEP.";
  else if (cepData?.source === "cep" && cepData.cep !== cepDigits) {
    errors.zip = "Consulte novamente o CEP informado.";
  } else if (cepData?.source !== "cep" && options.cepStatus !== "manual") {
    errors.zip = "Aguarde a validação do CEP.";
  }

  if (normalizeStreet(address.street).length < 2) errors.street = "Informe o endereço.";
  if (!address.number.trim()) errors.number = "Informe o número.";
  if (!address.district.trim()) errors.district = "Informe o bairro.";
  if (!address.city.trim()) errors.city = "Informe a cidade.";
  if (!isValidUf(address.state)) errors.state = "Informe um estado válido.";

  if (cepData?.source === "cep" && cepData.cep === cepDigits) {
    if (
      cepData.street &&
      normalizeStreet(address.street).toLocaleLowerCase("pt-BR") !==
        normalizeStreet(cepData.street).toLocaleLowerCase("pt-BR")
    ) {
      errors.street = "Endereço incompatível com o CEP informado.";
    }
    if (
      cepData.district &&
      address.district.trim().toLocaleLowerCase("pt-BR") !==
        cepData.district.trim().toLocaleLowerCase("pt-BR")
    ) {
      errors.district = "Revise o bairro informado.";
    }
    if (
      address.city.trim().toLocaleLowerCase("pt-BR") !==
      cepData.city.trim().toLocaleLowerCase("pt-BR")
    ) {
      errors.city = "Cidade incompatível com o CEP informado.";
    }
    if (address.state.toUpperCase() !== cepData.state.toUpperCase()) {
      errors.state = "Estado incompatível com o CEP informado.";
    }
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

export type CepLookupResult =
  { status: "found"; data: CepResult } | { status: "not_found" } | { status: "unavailable" };

export async function fetchCep(
  cep: string,
  options?: { signal?: AbortSignal },
): Promise<CepLookupResult> {
  const digits = onlyDigits(cep);
  if (digits.length !== 8) return { status: "not_found" };
  try {
    const res = await fetch(`https://viacep.com.br/ws/${digits}/json/`, options);
    if (!res.ok) return { status: "unavailable" };
    const data = (await res.json()) as {
      logradouro?: string;
      bairro?: string;
      localidade?: string;
      uf?: string;
      erro?: boolean;
    };
    if (data.erro) return { status: "not_found" };
    return {
      status: "found",
      data: {
        street: data.logradouro ?? "",
        district: data.bairro ?? "",
        city: data.localidade ?? "",
        state: data.uf ?? "",
      },
    };
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    return { status: "unavailable" };
  }
}

/* -------------------------------------------------------------------------- */
/* Persistência temporária do formulário (identificação + endereço).           */
/* NUNCA persistimos CVV/cartão aqui.                                          */
/* -------------------------------------------------------------------------- */

const FORM_KEY = "florleve.checkout.form.v1";

export type CheckoutFormData = {
  email: string;
  cpf: string;
  name: string;
  phone: string;
  recipient: string;
  newsletter: boolean;
  zip: string;
  street: string;
  number: string;
  complement: string;
  district: string;
  city: string;
  state: string;
};

export type CheckoutDraft = {
  version: 1;
  currentStep: "identification" | "delivery" | "payment";
  form: CheckoutFormData;
  addresses: Array<{
    id: string;
    recipient: string;
    zip: string;
    street: string;
    number: string;
    complement: string;
    district: string;
    city: string;
    state: string;
    cepData: ShippingAddressData;
  }>;
  selectedAddressId: string | null;
  shippingMethod: "economic" | "fast" | null;
  coupon: string;
  // Cupom validado no backend (coupons-validate). discountAmount exibido vem do
  // servidor e é revalidado quando carrinho/frete mudam ou a página recarrega.
  appliedCoupon: { code: string; discountAmount: number } | null;
  cepStatus: "idle" | "loading" | "found" | "not_found" | "unavailable" | "manual";
  cepData: ShippingAddressData | null;
  paymentMethod: "pix" | "card" | "boleto" | null;
  cart: CartLine[];
};

export const EMPTY_FORM: CheckoutFormData = {
  email: "",
  cpf: "",
  name: "",
  phone: "",
  recipient: "",
  newsletter: false,
  zip: "",
  street: "",
  number: "",
  complement: "",
  district: "",
  city: "",
  state: "",
};

export function readCheckoutForm(): CheckoutFormData {
  if (typeof window === "undefined") return EMPTY_FORM;
  try {
    const raw = window.sessionStorage.getItem(FORM_KEY);
    return raw ? { ...EMPTY_FORM, ...(JSON.parse(raw) as Partial<CheckoutFormData>) } : EMPTY_FORM;
  } catch {
    return EMPTY_FORM;
  }
}

export function saveCheckoutForm(data: CheckoutFormData): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(FORM_KEY, JSON.stringify(data));
  } catch {
    // Ignora falha de escrita (ex.: armazenamento cheio).
  }
}

export function clearCheckoutForm(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(FORM_KEY);
  } catch {
    // Ignora.
  }
}

export const CHECKOUT_DRAFT_KEY = "checkout-draft";

function isShippingAddressData(value: unknown): value is ShippingAddressData {
  if (!value || typeof value !== "object") return false;
  const data = value as Partial<ShippingAddressData>;
  return (
    typeof data.cep === "string" &&
    typeof data.street === "string" &&
    typeof data.district === "string" &&
    typeof data.city === "string" &&
    typeof data.state === "string" &&
    (data.source === "cep" || data.source === "manual")
  );
}

function isCartLine(value: unknown): value is CartLine {
  if (!value || typeof value !== "object") return false;
  const line = value as Partial<CartLine>;
  return typeof line.slug === "string" && typeof line.qty === "number" && line.qty > 0;
}

export function readCheckoutDraft(): CheckoutDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(CHECKOUT_DRAFT_KEY);
    if (!raw) return null;
    const draft = JSON.parse(raw) as Partial<CheckoutDraft>;
    const steps = ["identification", "delivery", "payment"] as const;
    const stringFields = [
      "email",
      "cpf",
      "name",
      "phone",
      "recipient",
      "zip",
      "street",
      "number",
      "complement",
      "district",
      "city",
      "state",
    ] as const;
    if (
      draft.version !== 1 ||
      !draft.form ||
      typeof draft.form !== "object" ||
      !steps.includes(draft.currentStep as (typeof steps)[number]) ||
      !Array.isArray(draft.addresses) ||
      !Array.isArray(draft.cart) ||
      !draft.cart.every(isCartLine)
    ) {
      return null;
    }
    const form = { ...EMPTY_FORM, ...draft.form };
    if (
      typeof form.newsletter !== "boolean" ||
      stringFields.some((field) => typeof form[field] !== "string")
    ) {
      return null;
    }
    const addresses = draft.addresses.filter(
      (address) =>
        address &&
        typeof address.id === "string" &&
        typeof address.zip === "string" &&
        typeof address.street === "string" &&
        typeof address.number === "string" &&
        typeof address.complement === "string" &&
        typeof address.district === "string" &&
        typeof address.city === "string" &&
        typeof address.state === "string" &&
        isShippingAddressData(address.cepData),
    );
    const cepStatuses = ["idle", "loading", "found", "not_found", "unavailable", "manual"] as const;
    const cepStatus: CheckoutDraft["cepStatus"] = cepStatuses.includes(
      draft.cepStatus as (typeof cepStatuses)[number],
    )
      ? (draft.cepStatus as CheckoutDraft["cepStatus"])
      : "idle";
    const rawApplied = draft.appliedCoupon as
      { code?: unknown; discountAmount?: unknown } | null | undefined;
    const appliedCoupon =
      rawApplied &&
      typeof rawApplied.code === "string" &&
      rawApplied.code.trim() &&
      typeof rawApplied.discountAmount === "number" &&
      Number.isFinite(rawApplied.discountAmount) &&
      rawApplied.discountAmount >= 0
        ? { code: rawApplied.code.trim().toUpperCase(), discountAmount: rawApplied.discountAmount }
        : null;
    return {
      ...(draft as CheckoutDraft),
      form,
      addresses,
      currentStep: draft.currentStep as CheckoutDraft["currentStep"],
      selectedAddressId:
        typeof draft.selectedAddressId === "string" ? draft.selectedAddressId : null,
      shippingMethod:
        draft.shippingMethod === "economic" || draft.shippingMethod === "fast"
          ? draft.shippingMethod
          : "economic",
      coupon: typeof draft.coupon === "string" ? draft.coupon : "",
      appliedCoupon,
      cepStatus,
      cepData: isShippingAddressData(draft.cepData) ? draft.cepData : null,
      paymentMethod:
        draft.paymentMethod === "card"
          ? "card"
          : draft.paymentMethod === "boleto"
            ? "boleto"
            : draft.paymentMethod === "pix"
              ? "pix"
              : null,
      cart: draft.cart,
    };
  } catch {
    return null;
  }
}

export function saveCheckoutDraft(draft: CheckoutDraft): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(CHECKOUT_DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // Ignora falha de escrita (ex.: armazenamento cheio).
  }
}

export function clearCheckoutDraft(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(CHECKOUT_DRAFT_KEY);
    clearCheckoutForm();
  } catch {
    // Ignora.
  }
}
