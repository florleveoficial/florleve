/**
 * AliExpress integration layer (FASE 3A — discovery).
 *
 * No credentials are configured, so every network capability is declared
 * NOT AVAILABLE and the client refuses to call. This module establishes:
 * - the capability matrix (documented API names only, no invented endpoints);
 * - the normalized internal product model (frontend consumes this, never raw API);
 * - the centralized client all future calls must go through;
 * - error taxonomy and feature flags.
 *
 * Official sources: openservice.aliexpress.com / open.aliexpress.com
 * (Open Platform), ds.aliexpress.com/dropshipping-api (DS APIs).
 */

export type CapabilityStatus =
  "AVAILABLE" | "UNAVAILABLE" | "REQUIRES_APPROVAL" | "REQUIRES_CREDENTIALS" | "UNKNOWN";

export type CapabilityInfo = {
  key: string;
  label: string;
  /** Officially documented API operation name, when one is known. */
  apiName: string | null;
  credential: string;
  status: CapabilityStatus;
  note: string;
};

/**
 * Documented Dropshipping (DS) operations. Names come from the official
 * DS API listing. None are callable until an approved developer app exists.
 */
export const ALIEXPRESS_CAPABILITIES: CapabilityInfo[] = [
  {
    key: "auth",
    label: "Autenticação (OAuth appKey/appSecret)",
    apiName: "/auth/token/create, /auth/token/refresh",
    credential: "ALIEXPRESS_APP_KEY + ALIEXPRESS_APP_SECRET (Supabase Secrets)",
    status: "REQUIRES_CREDENTIALS",
    note: "Exige conta de desenvolvedor + app aprovado (1-2 dias úteis).",
  },
  {
    key: "getProduct",
    label: "Consultar produto (título, imagens, descrição, specs)",
    apiName: "aliexpress.ds.product.get",
    credential: "Access token OAuth do app aprovado",
    status: "REQUIRES_CREDENTIALS",
    note: "Descrição completa pode não vir na API; confirmar na documentação da operação.",
  },
  {
    key: "getVariants",
    label: "Variantes / SKUs",
    apiName: "aliexpress.ds.product.get",
    credential: "Access token OAuth do app aprovado",
    status: "REQUIRES_CREDENTIALS",
    note: "Mapear sempre pelo identificador externo, nunca só pelo nome visual.",
  },
  {
    key: "getPrice",
    label: "Preço do fornecedor",
    apiName: "aliexpress.ds.product.get",
    credential: "Access token OAuth do app aprovado",
    status: "REQUIRES_CREDENTIALS",
    note: "Guardar moeda + valor original; não inventar câmbio.",
  },
  {
    key: "getInventory",
    label: "Estoque do fornecedor",
    apiName: "aliexpress.ds.product.get",
    credential: "Access token OAuth do app aprovado",
    status: "REQUIRES_CREDENTIALS",
    note: "Sem dado confiável, manter fluxo manual e marcar OUT_OF_STOCK pelo catálogo.",
  },
  {
    key: "getShipping",
    label: "Opções de frete",
    apiName: "aliexpress.logistics.buyer.freight.get",
    credential: "Access token OAuth do app aprovado",
    status: "REQUIRES_CREDENTIALS",
    note: "Sem resposta, exibir “Não informado pelo fornecedor”.",
  },
  {
    key: "searchImage",
    label: "Buscar produto por imagem",
    apiName: "aliexpress.ds.image.search",
    credential: "Access token OAuth do app aprovado",
    status: "REQUIRES_CREDENTIALS",
    note: "Opcional; importação por URL/ID é o fluxo principal.",
  },
  {
    key: "createOrder",
    label: "Criar pedido no fornecedor",
    apiName: "aliexpress.trade.buy.placeorder",
    credential: "Access token OAuth do app aprovado + permissões de trade",
    status: "REQUIRES_CREDENTIALS",
    note: "Só habilitar após permissão comprovada. Manual continua como fallback.",
  },
  {
    key: "getOrder",
    label: "Consultar pedido no fornecedor",
    apiName: "aliexpress.trade.ds.order.get",
    credential: "Access token OAuth do app aprovado",
    status: "REQUIRES_CREDENTIALS",
    note: "Usado para reconciliar status sem duplicar pedidos.",
  },
  {
    key: "getTracking",
    label: "Rastreamento logístico",
    apiName: "logistics.ds.trackinginfo.query",
    credential: "Access token OAuth do app aprovado",
    status: "REQUIRES_CREDENTIALS",
    note: "Salvar somente eventos reais retornados.",
  },
  {
    key: "supplierPayment",
    label: "Pagamento automático ao fornecedor",
    apiName: null,
    credential: "Serviço financeiro oficial do AliExpress (a confirmar)",
    status: "REQUIRES_APPROVAL",
    note: "Nenhuma API pública de pagamento DS confirmada. Manter fluxo manual; nunca marcar PAID sem confirmação real.",
  },
  {
    key: "cancelOrder",
    label: "Cancelamento de pedido",
    apiName: null,
    credential: "A confirmar na documentação da operação",
    status: "UNKNOWN",
    note: "Não implementar até confirmar endpoint oficial.",
  },
];

export function getCapability(key: string): CapabilityInfo | undefined {
  return ALIEXPRESS_CAPABILITIES.find((item) => item.key === key);
}

/** Internal normalized product — the only shape the app consumes. */
export type SupplierMoney = {
  currency: string;
  amount: number;
};

export type NormalizedSupplierVariant = {
  externalId: string;
  name: string;
  sku: string | null;
  price: SupplierMoney | null;
  inventory: number | null;
  image: string | null;
  attributes: Record<string, string>;
};

export type NormalizedSupplierProduct = {
  externalId: string;
  provider: "aliexpress";
  title: string | null;
  description: string | null;
  images: string[];
  variants: NormalizedSupplierVariant[];
  price: SupplierMoney | null;
  inventory: number | null;
  supplierUrl: string;
  rawMetadata: Record<string, unknown> | null;
};

/** Internal provider error taxonomy (mapped from real responses when live). */
export type ProviderErrorCode =
  | "NOT_CONFIGURED"
  | "AUTH_EXPIRED"
  | "AUTH_INVALID"
  | "RATE_LIMIT"
  | "PRODUCT_NOT_FOUND"
  | "VARIANT_NOT_FOUND"
  | "OUT_OF_STOCK"
  | "PRICE_CHANGED"
  | "ORDER_REJECTED"
  | "NETWORK_ERROR"
  | "PROVIDER_ERROR"
  | "UNKNOWN_PROVIDER_ERROR";

export class ProviderError extends Error {
  readonly code: ProviderErrorCode;
  constructor(code: ProviderErrorCode, message: string) {
    super(message);
    this.name = "ProviderError";
    this.code = code;
  }
}

export function providerErrorMessage(code: ProviderErrorCode): string {
  const messages: Record<ProviderErrorCode, string> = {
    NOT_CONFIGURED: "Integração com o fornecedor não configurada. Use o fluxo manual.",
    AUTH_EXPIRED: "Autorização do fornecedor expirada. Reconecte a integração.",
    AUTH_INVALID: "Credenciais do fornecedor inválidas.",
    RATE_LIMIT: "Limite de consultas ao fornecedor atingido. Tente novamente em instantes.",
    PRODUCT_NOT_FOUND: "Produto não encontrado no fornecedor ou removido.",
    VARIANT_NOT_FOUND: "A variante selecionada não existe mais no fornecedor.",
    OUT_OF_STOCK: "Produto sem estoque no fornecedor.",
    PRICE_CHANGED: "O preço do fornecedor mudou. Confirme antes de processar.",
    ORDER_REJECTED: "O fornecedor recusou o pedido.",
    NETWORK_ERROR: "Falha de rede ao consultar o fornecedor.",
    PROVIDER_ERROR: "O fornecedor retornou um erro.",
    UNKNOWN_PROVIDER_ERROR: "Erro inesperado do fornecedor.",
  };
  return messages[code];
}

/**
 * Centralized AliExpress client. Single place for all future calls.
 * Throws NOT_CONFIGURED until official credentials exist — never fakes data.
 */
export class AliExpressApiClient {
  private constructor() {}

  static create(): AliExpressApiClient {
    return new AliExpressApiClient();
  }

  isConfigured(): boolean {
    return false;
  }

  private refuse(operation: string): never {
    throw new ProviderError(
      "NOT_CONFIGURED",
      `AliExpress não conectado: ${operation}. Complete a conexão em Admin → Integrações.`,
    );
  }

  async getProduct(): Promise<NormalizedSupplierProduct> {
    this.refuse("consulta de produto");
  }

  async createOrder(): Promise<never> {
    this.refuse("criação de pedido");
  }

  async getTracking(): Promise<never> {
    this.refuse("consulta de rastreio");
  }
}

/** Feature flags (experimental capabilities). All default to false. */
function readFlag(name: string): boolean {
  try {
    const value =
      (import.meta as unknown as { env?: Record<string, string> }).env?.[name] ??
      (typeof process !== "undefined" ? process.env?.[name] : undefined);
    return value === "1" || value === "true";
  } catch {
    return false;
  }
}

export const ALIEXPRESS_FLAGS = {
  productImport: readFlag("VITE_ALIEXPRESS_PRODUCT_IMPORT_ENABLED"),
  autoSync: readFlag("VITE_ALIEXPRESS_AUTO_SYNC_ENABLED"),
  orderCreation: readFlag("VITE_ALIEXPRESS_ORDER_CREATION_ENABLED"),
  trackingSync: readFlag("VITE_ALIEXPRESS_TRACKING_SYNC_ENABLED"),
};

export type IntegrationStatus =
  "disconnected" | "connecting" | "connected" | "token_expired" | "error" | "awaiting_approval";

export const INTEGRATION_STATUS: {
  status: IntegrationStatus;
  checkedAt: string;
} = {
  status: "disconnected",
  checkedAt: new Date().toISOString(),
};
