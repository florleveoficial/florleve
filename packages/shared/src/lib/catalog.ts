export type Category = {
  slug: string;
  name: string;
  description: string;
  image?: string | null;
};

export type ProductVariantOptionValue = {
  id: string;
  value: string;
};

export type ProductVariantOption = {
  id: string;
  name: string;
  values: ProductVariantOptionValue[];
};

export type ProductVariant = {
  id: string;
  title: string;
  optionValueIds: string[];
  optionValues: string[];
  sku: string | null;
  barcode: string | null;
  price: number | null;
  compareAtPrice: number | null;
  cost: number | null;
  stock: number;
  imageUrl: string | null;
  weight: number | null;
  length: number | null;
  width: number | null;
  height: number | null;
  isActive: boolean;
  position: number;
};

export type ProductVariantsData = {
  options: ProductVariantOption[];
  variants: ProductVariant[];
};

export type Product = {
  id: string;
  slug: string;
  name: string;
  category: string;
  sku?: string | null;
  image?: string | null;
  galleryImages?: string[];
  price: number;
  oldPrice?: number | null;
  rating: number;
  reviews: number;
  bestSeller?: boolean | null;
  novelty?: boolean | null;
  featured?: boolean | null;
  shortDescription: string;
  description: string;
  seoTitle?: string | null;
  seoDescription?: string | null;
  descriptionImages?: string[];
  details: string[];
  howToUse: string;
  galleryCount: number;
  isAvailable?: boolean | null;
  soldCount?: number | null;
  hasVariants?: boolean | null;
  variants?: ProductVariantsData | null;
};

export const categories: Category[] = [
  {
    slug: "cabelo",
    name: "Cabelo",
    description: "Cuidado diário, hidratação e finalização para todos os tipos de fio.",
    image: "/cat-cabelo.jpg",
  },
  {
    slug: "beleza",
    name: "Beleza",
    description: "Rosto, corpo e maquiagem leve para realçar o que já é seu.",
    image: "/cat-beleza.jpg",
  },
  {
    slug: "autocuidado",
    name: "Autocuidado",
    description: "Rituais calmos para transformar a rotina em um momento seu.",
    image: "/cat-autocuidado.jpg",
  },
  {
    slug: "acessorios",
    name: "Acessórios",
    description: "Peças práticas e bonitas que acompanham o seu dia.",
    image: "/cat-acessorios.jpg",
  },
  {
    slug: "organizacao",
    name: "Organização",
    description: "Necessaires, potes e apoios para deixar tudo no lugar.",
    image: "/cat-organizacao1.jpg",
  },
  {
    slug: "maisvendidos",
    name: "Mais Vendidos",
    description: "Os queridinhos que saem da nossa prateleira toda semana.",
    image: "/cat-maisvendidos.png",
  },
];

export const categoryImageMap: Record<string, string> = {
  cabelo: "/cat-cabelo.jpg",
  beleza: "/cat-beleza.jpg",
  autocuidado: "/cat-autocuidado.jpg",
  acessorios: "/cat-acessorios.jpg",
  organizacao: "/cat-organizacao1.jpg",
  maisvendidos: "/cat-maisvendidos.png",
};

export const products: Product[] = [
  {
    id: "11111111-1111-1111-1111-111111111111",
    slug: "mascara-hidratacao-flor-leve",
    name: "Máscara de Hidratação Intensa",
    category: "cabelo",
    price: 89.9,
    oldPrice: 119.9,
    rating: 4.9,
    reviews: 212,
    bestSeller: true,
    shortDescription: "Nutrição profunda para fios ressecados, com toque leve.",
    description:
      "Uma máscara de tratamento semanal que devolve maciez e brilho sem pesar. A textura cremosa se dissolve rapidamente no fio e finaliza com um perfume floral discreto.",
    details: ["Pote com 300g", "Livre de sulfatos e parabenos", "Não testado em animais"],
    howToUse:
      "Aplique nos cabelos úmidos, do comprimento às pontas. Deixe agir por 5 a 10 minutos e enxágue bem.",
    galleryCount: 4,
  },
  {
    id: "22222222-2222-2222-2222-222222222222",
    slug: "oleo-finalizador-brilho",
    name: "Óleo Finalizador Brilho Suave",
    category: "cabelo",
    price: 64.9,
    oldPrice: 79.9,
    rating: 4.8,
    reviews: 148,
    bestSeller: true,
    shortDescription: "Duas gotas para pontas alinhadas e brilho natural.",
    description:
      "Blend de óleos vegetais leves que sela as pontas, controla o frizz e não deixa aspecto oleoso. Ideal para finalizar penteados no dia a dia.",
    details: ["Frasco 60ml com dosador", "Textura seca", "Proteção térmica leve"],
    howToUse: "Aqueça 2 a 3 gotas nas mãos e distribua nos comprimentos e pontas.",
    galleryCount: 4,
  },
  {
    id: "33333333-3333-3333-3333-333333333333",
    slug: "kit-escova-madeira",
    name: "Kit Escova de Madeira",
    category: "acessorios",
    price: 74.9,
    rating: 4.7,
    reviews: 96,
    novelty: true,
    shortDescription: "Escova e pente de madeira para desembaraçar sem quebrar.",
    description:
      "Cabo ergonômico de madeira natural e cerdas flexíveis que deslizam pelos fios. Um kit durável para a rotina de cuidado.",
    details: ["Escova + pente", "Madeira de reflorestamento", "Cerdas antiestáticas"],
    howToUse: "Desembarace das pontas para a raiz, em mechas separadas.",
    galleryCount: 3,
  },
  {
    id: "44444444-4444-4444-4444-444444444444",
    slug: "serum-facial-vitamina-c",
    name: "Sérum Facial Vitamina C",
    category: "beleza",
    price: 119.9,
    oldPrice: 149.9,
    rating: 4.9,
    reviews: 331,
    bestSeller: true,
    shortDescription: "Viço e uniformidade em uma fórmula leve de absorção rápida.",
    description:
      "Concentrado antioxidante que ilumina a pele e ajuda a suavizar marcas de sol ao longo do uso contínuo.",
    details: ["30ml", "Vegano", "Dermatologicamente testado"],
    howToUse: "Pela manhã, aplique 3 gotas no rosto limpo antes do hidratante e do protetor solar.",
    galleryCount: 5,
  },
  {
    id: "55555555-5555-5555-5555-555555555555",
    slug: "hidratante-corporal-flor",
    name: "Hidratante Corporal Flor",
    category: "beleza",
    price: 69.9,
    rating: 4.8,
    reviews: 187,
    shortDescription: "Pele macia por 24h com perfume floral suave.",
    description:
      "Creme de rápida absorção com manteigas vegetais. Hidrata sem grude e pode ser usado depois do banho em todo o corpo.",
    details: ["400ml", "Fórmula vegana", "Perfume floral leve"],
    howToUse: "Aplique sobre a pele limpa e seca, massageando em movimentos circulares.",
    galleryCount: 4,
  },
  {
    id: "66666666-6666-6666-6666-666666666666",
    slug: "kit-banho-relaxante",
    name: "Kit Banho Relaxante",
    category: "autocuidado",
    price: 139.9,
    oldPrice: 179.9,
    rating: 5,
    reviews: 74,
    bestSeller: true,
    shortDescription: "Sais, esponja e sabonete para um ritual de fim de dia.",
    description:
      "Tudo o que você precisa para transformar o banho em uma pausa. Aromas suaves de lavanda e camomila.",
    details: ["3 itens", "Embalagem presenteável", "Aroma lavanda e camomila"],
    howToUse: "Dissolva os sais na água morna e use o sabonete com a esponja em movimentos leves.",
    galleryCount: 4,
  },
  {
    id: "77777777-7777-7777-7777-777777777777",
    slug: "vela-aromatica-calma",
    name: "Vela Aromática Calma",
    category: "autocuidado",
    price: 79.9,
    rating: 4.7,
    reviews: 63,
    novelty: true,
    shortDescription: "Cera vegetal com queima limpa e 40 horas de duração.",
    description:
      "Uma vela de cera de soja em pote reutilizável, com notas amadeiradas e florais para acalmar o ambiente.",
    details: ["180g", "Cera de soja", "Cerca de 40h de queima"],
    howToUse: "Na primeira vez, deixe queimar até derreter toda a superfície da cera.",
    galleryCount: 3,
  },
  {
    id: "88888888-8888-8888-8888-888888888888",
    slug: "necessaire-compacta",
    name: "Necessaire Compacta",
    category: "organizacao",
    price: 59.9,
    oldPrice: 74.9,
    rating: 4.6,
    reviews: 118,
    shortDescription: "Tamanho de bolsa, com divisórias internas e forro impermeável.",
    description:
      "Feita em tecido resistente com forro que facilita a limpeza. Cabe o essencial para o dia ou uma viagem curta.",
    details: ["22 x 14 x 8 cm", "Forro impermeável", "Zíper reforçado"],
    howToUse: "Limpe com pano úmido. Evite máquina de lavar.",
    galleryCount: 3,
  },
  {
    id: "99999999-9999-9999-9999-999999999999",
    slug: "organizador-bancada",
    name: "Organizador de Bancada",
    category: "organizacao",
    price: 94.9,
    rating: 4.8,
    reviews: 52,
    shortDescription: "Três níveis para pincéis, potes e escovas.",
    description:
      "Estrutura estável com repartições pensadas para produtos altos e baixos. Deixa a bancada respirando.",
    details: ["24 x 18 x 20 cm", "Base antiderrapante", "Fácil de higienizar"],
    howToUse: "Posicione em superfície plana e distribua os itens por altura.",
    galleryCount: 3,
  },
  {
    id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
    slug: "presilhas-suaves",
    name: "Presilhas Suaves (par)",
    category: "acessorios",
    price: 39.9,
    oldPrice: 49.9,
    rating: 4.5,
    reviews: 205,
    shortDescription: "Presilhas que seguram firme sem marcar o cabelo.",
    description:
      "Par de presilhas com acabamento acetinado e mola resistente, pensadas para uso diário sem machucar os fios.",
    details: ["2 unidades", "Acabamento acetinado", "Não marca os fios"],
    howToUse: "Prenda mechas úmidas ou secas sem torcer o cabelo.",
    galleryCount: 3,
  },
  {
    id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
    slug: "shampoo-suave-diario",
    name: "Shampoo Suave Diário",
    category: "cabelo",
    price: 72.9,
    rating: 4.7,
    reviews: 164,
    shortDescription: "Limpeza leve, indicada para uso frequente.",
    description:
      "Fórmula sem sulfatos agressivos que limpa mantendo a hidratação natural do couro cabeludo.",
    details: ["300ml", "Sem sulfatos", "pH balanceado"],
    howToUse: "Massageie no couro cabeludo úmido e enxágue. Repita se necessário.",
    galleryCount: 4,
  },
  {
    id: "cccccccc-cccc-cccc-cccc-cccccccccccc",
    slug: "lenco-de-seda",
    name: "Lenço de Seda para Cabelo",
    category: "acessorios",
    price: 84.9,
    rating: 4.9,
    reviews: 88,
    novelty: true,
    shortDescription: "Protege os fios durante a noite e vale como acessório.",
    description:
      "Lenço em toque seda que reduz o atrito e ajuda a preservar penteados e hidratação por mais tempo.",
    details: ["90 x 90 cm", "Toque seda", "Bordas acabadas à mão"],
    howToUse: "Amarre antes de dormir ou use como acessório no cabelo e na bolsa.",
    galleryCount: 3,
  },
];

export const bestSellers = products.filter((p) => p.bestSeller);

export function getProduct(slug: string) {
  return products.find((p) => p.slug === slug);
}

export function getCategory(slug: string) {
  return categories.find((c) => c.slug === slug);
}

export function productsByCategory(slug: string) {
  if (slug === "mais-vendidos") return products.filter((p) => p.bestSeller);
  return products.filter((p) => p.category === slug);
}

export function searchProducts(term: string) {
  const q = term.trim().toLowerCase();
  if (!q) return [];
  return products.filter(
    (p) =>
      p.name.toLowerCase().includes(q) ||
      p.shortDescription.toLowerCase().includes(q) ||
      p.category.includes(q),
  );
}

export function formatPrice(value: number) {
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function installment(value: number) {
  const parts = 12;
  return `Em até ${parts}x de ${formatPrice(value / parts)}`;
}

export function discountPercent(price: number, oldPrice?: number) {
  if (!oldPrice || oldPrice <= price) return null;
  return Math.round((1 - price / oldPrice) * 100);
}
