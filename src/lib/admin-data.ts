export type AdminStatus = "Ativo" | "Rascunho" | "Inativo" | "Esgotado";

export type AdminProduct = {
  id: string;
  name: string;
  slug: string;
  sku: string;
  category: string;
  price: number;
  compareAtPrice?: number;
  stock: number;
  lowStockThreshold: number;
  status: AdminStatus;
  image: string;
  featured: boolean;
  offer: boolean;
  newArrival: boolean;
  bestSeller: boolean;
  createdAt: string;
};

export type AdminCategory = {
  id: string;
  name: string;
  slug: string;
  description: string;
  image: string;
  status: "Ativa" | "Inativa";
  products: number;
};

export type AdminCoupon = {
  id: string;
  code: string;
  type: "Porcentagem" | "Valor fixo" | "Frete grátis";
  value: number;
  status: "Ativo" | "Inativo" | "Agendado" | "Expirado";
  uses: number;
  maxUses: number;
  validUntil: string;
};

export type AdminOrder = {
  id: string;
  customer: string;
  email: string;
  total: number;
  date: string;
  payment: string;
  status: "Aguardando pagamento" | "Pago" | "Em preparação" | "Enviado" | "Entregue" | "Cancelado";
};

export type AdminClient = {
  id: string;
  name: string;
  email: string;
  phone: string;
  orders: number;
  spend: number;
  joinedAt: string;
  status: "Ativo" | "Inativo";
};

export type AdminReview = {
  id: string;
  customer: string;
  product: string;
  rating: number;
  comment: string;
  status: "Pendente" | "Aprovada" | "Rejeitada";
  date: string;
};

export type AdminBanner = {
  id: string;
  name: string;
  image: string;
  location: "Hero" | "Home" | "Categoria";
  status: "Ativo" | "Inativo";
  order: number;
};

export type AdminStoreSettings = {
  name: string;
  storeName: string;
  email: string;
  phone: string;
  whatsapp: string;
  instagram: string;
  facebook: string;
  tiktok: string;
  youtube: string;
  currency: string;
  freeShippingAbove: number;
  tax: number;
};

export type AdminData = {
  products: AdminProduct[];
  categories: AdminCategory[];
  coupons: AdminCoupon[];
  orders: AdminOrder[];
  clients: AdminClient[];
  reviews: AdminReview[];
  banners: AdminBanner[];
  settings: AdminStoreSettings;
};

const storageKey = "florleve-admin-data";

export const defaultProducts: AdminProduct[] = [
  {
    id: "prod-001",
    name: "Máscara de Hidratação Intensa",
    slug: "mascara-hidratacao-flor-leve",
    sku: "FL-HT-001",
    category: "Cabelo",
    price: 89.9,
    compareAtPrice: 119.9,
    stock: 32,
    lowStockThreshold: 10,
    status: "Ativo",
    image: "/banner-01-home.png",
    featured: true,
    offer: true,
    newArrival: false,
    bestSeller: true,
    createdAt: "2026-08-01",
  },
  {
    id: "prod-002",
    name: "Óleo Finalizador Brilho Suave",
    slug: "oleo-finalizador-brilho",
    sku: "FL-OL-002",
    category: "Cabelo",
    price: 64.9,
    compareAtPrice: 79.9,
    stock: 18,
    lowStockThreshold: 8,
    status: "Ativo",
    image: "/banner-01-home.png",
    featured: false,
    offer: true,
    newArrival: false,
    bestSeller: true,
    createdAt: "2026-08-03",
  },
  {
    id: "prod-003",
    name: "Kit Escova de Madeira",
    slug: "kit-escova-madeira",
    sku: "FL-AC-003",
    category: "Acessórios",
    price: 74.9,
    stock: 7,
    lowStockThreshold: 5,
    status: "Esgotado",
    image: "/banner-01-home.png",
    featured: false,
    offer: false,
    newArrival: true,
    bestSeller: false,
    createdAt: "2026-08-12",
  },
  {
    id: "prod-004",
    name: "Sérum Facial Vitamina C",
    slug: "serum-facial-vitamina-c",
    sku: "FL-BZ-004",
    category: "Beleza",
    price: 119.9,
    compareAtPrice: 149.9,
    stock: 41,
    lowStockThreshold: 12,
    status: "Ativo",
    image: "/banner-01-home.png",
    featured: true,
    offer: true,
    newArrival: false,
    bestSeller: true,
    createdAt: "2026-08-14",
  },
];

export const defaultCategories: AdminCategory[] = [
  {
    id: "cat-1",
    name: "Cabelo",
    slug: "cabelo",
    description: "Produtos para cuidado e finalização",
    image: "/cat-cabelo.jpg",
    status: "Ativa",
    products: 12,
  },
  {
    id: "cat-2",
    name: "Beleza",
    slug: "beleza",
    description: "Skincare, corpo e ritual",
    image: "/cat-beleza.jpg",
    status: "Ativa",
    products: 7,
  },
  {
    id: "cat-3",
    name: "Autocuidado",
    slug: "autocuidado",
    description: "Ritual de bem-estar",
    image: "/cat-autocuidado.jpg",
    status: "Ativa",
    products: 9,
  },
  {
    id: "cat-4",
    name: "Acessórios",
    slug: "acessorios",
    description: "Itens práticos e elegantes",
    image: "/cat-acessorios.jpg",
    status: "Ativa",
    products: 6,
  },
  {
    id: "cat-5",
    name: "Organização",
    slug: "organizacao",
    description: "Organize sua rotina",
    image: "/cat-organizacao1.jpg",
    status: "Ativa",
    products: 5,
  },
];

export const defaultCoupons: AdminCoupon[] = [
  {
    id: "cup-1",
    code: "FLOR10",
    type: "Porcentagem",
    value: 10,
    status: "Ativo",
    uses: 39,
    maxUses: 200,
    validUntil: "2026-09-30",
  },
  {
    id: "cup-2",
    code: "BEMVINDA15",
    type: "Porcentagem",
    value: 15,
    status: "Ativo",
    uses: 18,
    maxUses: 100,
    validUntil: "2026-10-15",
  },
  {
    id: "cup-3",
    code: "FRETEFLOR",
    type: "Frete grátis",
    value: 0,
    status: "Agendado",
    uses: 0,
    maxUses: 50,
    validUntil: "2026-11-01",
  },
];

export const defaultOrders: AdminOrder[] = [
  {
    id: "#1001",
    customer: "Maria Souza",
    email: "maria@gmail.com",
    total: 189.9,
    date: "2026-08-28",
    payment: "Cartão",
    status: "Pago",
  },
  {
    id: "#1002",
    customer: "Juliana Silva",
    email: "juliana@gmail.com",
    total: 214.5,
    date: "2026-08-27",
    payment: "Pix",
    status: "Em preparação",
  },
  {
    id: "#1003",
    customer: "Ana Beatriz",
    email: "ana@gmail.com",
    total: 94.5,
    date: "2026-08-25",
    payment: "Boleto",
    status: "Enviado",
  },
  {
    id: "#1004",
    customer: "Carla Lima",
    email: "carla@gmail.com",
    total: 129.9,
    date: "2026-08-24",
    payment: "Cartão",
    status: "Aguardando pagamento",
  },
  {
    id: "#1005",
    customer: "Patrícia Costa",
    email: "patricia@gmail.com",
    total: 149.9,
    date: "2026-08-22",
    payment: "Pix",
    status: "Entregue",
  },
];

export const defaultClients: AdminClient[] = [
  {
    id: "cli-1",
    name: "Maria Souza",
    email: "maria@gmail.com",
    phone: "(11) 99812-3456",
    orders: 3,
    spend: 642.3,
    joinedAt: "2026-01-15",
    status: "Ativo",
  },
  {
    id: "cli-2",
    name: "Juliana Silva",
    email: "juliana@gmail.com",
    phone: "(21) 99456-4098",
    orders: 2,
    spend: 420.9,
    joinedAt: "2026-03-10",
    status: "Ativo",
  },
  {
    id: "cli-3",
    name: "Ana Beatriz",
    email: "ana@gmail.com",
    phone: "(31) 98765-4321",
    orders: 4,
    spend: 880.1,
    joinedAt: "2025-11-05",
    status: "Ativo",
  },
];

export const defaultReviews: AdminReview[] = [
  {
    id: "rev-1",
    customer: "Aline M.",
    product: "Máscara de Hidratação Intensa",
    rating: 5,
    comment: "Produto incrível, adorei a textura e o brilho no cabelo.",
    status: "Aprovada",
    date: "2026-08-20",
  },
  {
    id: "rev-2",
    customer: "Beatriz R.",
    product: "Sérum Facial Vitamina C",
    rating: 4,
    comment: "Deixou a pele mais iluminada e confortável.",
    status: "Pendente",
    date: "2026-08-19",
  },
  {
    id: "rev-3",
    customer: "Clara T.",
    product: "Óleo Finalizador Brilho Suave",
    rating: 5,
    comment: "Muito bom para controlar o frizz.",
    status: "Aprovada",
    date: "2026-08-18",
  },
];

export const defaultBanners: AdminBanner[] = [
  {
    id: "banner-1",
    name: "Banner principal",
    image: "/banner-01-home.png",
    location: "Hero",
    status: "Ativo",
    order: 1,
  },
  {
    id: "banner-2",
    name: "Sessão de ofertas",
    image: "/banner-01-home.png",
    location: "Home",
    status: "Ativo",
    order: 2,
  },
  {
    id: "banner-3",
    name: "Categoria beleza",
    image: "/banner-01-home.png",
    location: "Categoria",
    status: "Inativo",
    order: 3,
  },
];

export const defaultSettings: AdminStoreSettings = {
  name: "Flor Leve",
  storeName: "Flor Leve",
  email: "florleveoficial@gmail.com",
  phone: "+55 (11) 4000-0000",
  whatsapp: "+55 (11) 99999-0000",
  instagram: "@florleve",
  facebook: "FlorLeveOficial",
  tiktok: "@florleve",
  youtube: "@florleve",
  currency: "BRL",
  freeShippingAbove: 249,
  tax: 0,
};

export const defaultData: AdminData = {
  products: defaultProducts,
  categories: defaultCategories,
  coupons: defaultCoupons,
  orders: defaultOrders,
  clients: defaultClients,
  reviews: defaultReviews,
  banners: defaultBanners,
  settings: defaultSettings,
};

export function getAdminData(): AdminData {
  if (typeof window === "undefined") return defaultData;
  const raw = window.localStorage.getItem(storageKey);
  if (!raw) {
    window.localStorage.setItem(storageKey, JSON.stringify(defaultData));
    return defaultData;
  }

  try {
    return { ...defaultData, ...JSON.parse(raw) } as AdminData;
  } catch {
    window.localStorage.setItem(storageKey, JSON.stringify(defaultData));
    return defaultData;
  }
}

export function saveAdminData(data: AdminData) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(storageKey, JSON.stringify(data));
}

export function formatCurrency(value: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
}

export function formatDate(value: string) {
  return new Intl.DateTimeFormat("pt-BR").format(new Date(value));
}

export function createId(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}
