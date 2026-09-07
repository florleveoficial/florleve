/**
 * Camada isolada entre o checkout visual da Flor Leve e o provedor de
 * pagamento (Mercado Pago).
 *
 * A integração real acontece via Supabase Edge Functions:
 * - mercado-pago-create-payment: cria pagamento PIX ou cartão
 * - mercado-pago-create-boleto: cria pagamento por boleto
 * - mercado-pago-webhook: recebe notificações e atualiza status
 *
 * O frontend NÃO chama Mercado Pago diretamente para criar pagamentos.
 * Apenas renderiza o Payment Brick (cartão) e exibe QR Code PIX.
 */

export type PaymentMethod = "pix" | "card" | "boleto";

export type PreparePaymentInput = {
  items: Array<{ productId: string; variantId?: string | null; quantity: number }>;
  subtotal: number;
  discount: number;
  shipping: number;
  total: number;
  customer: {
    email: string;
    cpf: string;
    name: string;
    phone: string;
  };
  shippingAddress: {
    zipCode: string;
    street: string;
    number: string;
    complement: string;
    district: string;
    city: string;
    state: string;
  };
  paymentMethod: PaymentMethod;
  cardToken?: string;
  installments?: number;
};

export type PreparePaymentResult =
  | {
      ok: true;
      orderId: string;
      orderNumber: string;
      pix?: {
        qrCode: string;
        qrCodeBase64: string;
        ticketUrl: string;
      };
    }
  | {
      ok: false;
      reason: "validation_error" | "insufficient_stock" | "payment_failed" | "network_error";
      message: string;
    };

/**
 * Verificação mínima de estoque no provider layer (recalculado sempre no DB).
 */
export function hasSufficientStock(items: Array<{ qty: number }>, available: number): boolean {
  return items.every((i) => i.qty <= available);
}
