import type { Product, ProductVariant } from "@/lib/catalog";
import type { CartLine } from "@/lib/store";

/**
 * Ferramentas do checkout Flor Leve: máscaras, validação, cálculo de preço e
 * arquitetura de consulta de CEP. Nenhum dado fictício ou flag inventado aqui.
 */

export const FREE_SHIPPING_THRESHOLD = 199;
export const FLAT_SHIPPING = 24.9;
export const FREE_SHIPPING_LABEL = "Frete grátis";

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

export function computeSummary(items: ResolvedItem[], shippingOverride?: number): PriceSummary {
  const subtotal = items.reduce((sum, i) => sum + resolveUnitPrice(i) * i.line.qty, 0);
  // Nenhum cupom/desconto real existe ainda no projeto. discount fica 0 até
  // existir backend de cupons conectado — nunca simulamos desconto aqui.
  const discount = 0;
  const shipping =
    shippingOverride ?? (subtotal >= FREE_SHIPPING_THRESHOLD || subtotal === 0 ? 0 : FLAT_SHIPPING);
  const total = Math.max(0, subtotal - discount + shipping);
  return { subtotal, discount, shipping, total };
}

export function computeShipping(subtotal: number): number {
  return subtotal >= FREE_SHIPPING_THRESHOLD || subtotal === 0 ? 0 : FLAT_SHIPPING;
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
  const digits = value.replace(/\D/g, "").slice(0, 11);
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
  return digits.length >= 10 && digits.length <= 11;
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

export async function fetchCep(cep: string): Promise<CepResult | null> {
  const digits = onlyDigits(cep);
  if (digits.length !== 8) return null;
  try {
    const res = await fetch(`https://viacep.com.br/ws/${digits}/json/`);
    if (!res.ok) return null;
    const data = (await res.json()) as {
      logradouro?: string;
      bairro?: string;
      localidade?: string;
      uf?: string;
      erro?: boolean;
    };
    if (data.erro) return null;
    return {
      street: data.logradouro ?? "",
      district: data.bairro ?? "",
      city: data.localidade ?? "",
      state: data.uf ?? "",
    };
  } catch {
    return null;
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
  newsletter: boolean;
  zip: string;
  street: string;
  number: string;
  complement: string;
  district: string;
  city: string;
  state: string;
};

export const EMPTY_FORM: CheckoutFormData = {
  email: "",
  cpf: "",
  name: "",
  phone: "",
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
    const raw = window.localStorage.getItem(FORM_KEY);
    return raw ? { ...EMPTY_FORM, ...(JSON.parse(raw) as Partial<CheckoutFormData>) } : EMPTY_FORM;
  } catch {
    return EMPTY_FORM;
  }
}

export function saveCheckoutForm(data: CheckoutFormData): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(FORM_KEY, JSON.stringify(data));
  } catch {
    // Ignora falha de escrita (ex.: armazenamento cheio).
  }
}

export function clearCheckoutForm(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(FORM_KEY);
  } catch {
    // Ignora.
  }
}
