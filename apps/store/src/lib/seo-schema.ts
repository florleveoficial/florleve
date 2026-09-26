import type { Product } from "@florleve/shared/lib/catalog";
import { SITE_NAME, SITE_URL_PRODUCTION } from "./seo";

export type BreadcrumbItem = {
  name: string;
  path: string;
};

export function breadcrumbJsonLd(items: BreadcrumbItem[]) {
  const itemListElement = items
    .filter((item) => Boolean(item.name && item.path))
    .map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: `${SITE_URL_PRODUCTION}${item.path}`,
    }));
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement,
  };
}

export function organizationWebSiteJsonLd() {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${SITE_URL_PRODUCTION}/#organization`,
        name: SITE_NAME,
        url: SITE_URL_PRODUCTION,
        logo: {
          "@type": "ImageObject",
          url: `${SITE_URL_PRODUCTION}/florleve.png`,
        },
      },
      {
        "@type": "WebSite",
        "@id": `${SITE_URL_PRODUCTION}/#website`,
        url: SITE_URL_PRODUCTION,
        name: SITE_NAME,
        publisher: {
          "@id": `${SITE_URL_PRODUCTION}/#organization`,
        },
        inLanguage: "pt-BR",
      },
    ],
  };
}

export function productJsonLd(params: {
  product: Product;
  canonicalUrl: string;
  description: string;
  offers: {
    price: number;
    availability: "InStock" | "OutOfStock";
    url: string;
  };
  rating: { value: number; count: number } | null;
}) {
  const { product, canonicalUrl, description, offers, rating } = params;
  const images = [product.image, ...(product.galleryImages ?? [])].filter(
    (image): image is string => Boolean(image && /^https?:\/\//.test(image.trim())),
  );
  const uniqueImages = [...new Set(images)].slice(0, 5);

  const name = product.name;
  const schema: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Product",
    name,
    description,
    url: canonicalUrl,
    brand: {
      "@type": "Brand",
      name: SITE_NAME,
    },
  };
  if (uniqueImages.length) schema["image"] = uniqueImages;
  const sku = product.sku?.trim();
  if (sku && !/\s/u.test(sku)) schema["sku"] = sku;
  if (product.category) {
    schema["category"] = product.category;
  }

  const offer: Record<string, unknown> = {
    "@type": "Offer",
    url: offers.url,
    priceCurrency: "BRL",
    price: offers.price,
    availability: `https://schema.org/${offers.availability}`,
    itemCondition: "https://schema.org/NewCondition",
  };
  // Devolução grátis em até 7 dias a partir do recebimento, conforme publicado na PDP.
  offer["hasMerchantReturnPolicy"] = {
    "@type": "MerchantReturnPolicy",
    applicableCountry: "BR",
    returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow",
    merchantReturnDays: 7,
    returnFees: "https://schema.org/FreeReturn",
  };
  schema["offers"] = offer;

  if (rating && rating.count > 0 && rating.value >= 1 && rating.value <= 5) {
    schema["aggregateRating"] = {
      "@type": "AggregateRating",
      ratingValue: rating.value,
      reviewCount: rating.count,
      bestRating: 5,
    };
  }

  return schema;
}
