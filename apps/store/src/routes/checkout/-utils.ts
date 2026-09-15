import type { CheckoutFormData, ShippingAddressData } from "@florleve/shared/lib/checkout";

export type CheckoutStep = "identification" | "delivery" | "payment";
export type FieldErrors = Partial<Record<keyof CheckoutFormData, string>>;
export type SavedAddress = Pick<
  CheckoutFormData,
  "recipient" | "zip" | "street" | "number" | "complement" | "district" | "city" | "state"
> & { id: string; cepData: ShippingAddressData };
export type ShippingMethod = "economic" | "fast";

export type AppliedCoupon = {
  code: string;
  discountAmount: number;
};

export type PixPaymentData = {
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

export type BoletoPaymentData = {
  orderId: string;
  orderNumber: string;
  paymentId: string;
  total: number;
  expirationDate: string | null;
  barcode: string | null;
  boletoUrl: string | null;
  status: string;
};

export const FAST_SHIPPING_COST = 15.32;
export const PIX_PAYMENT_STORAGE_KEY = "florleve.checkout.pix-payment";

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

export function formatReviewName(name: string): string {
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

export function cardPaymentMessage(detail: string): string {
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

export function safeBrickErrorValue(value: unknown, depth = 0): unknown {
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
