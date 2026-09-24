import { supabase } from "@florleve/shared/integrations/supabase/client";
import {
  CANONICAL_BASE,
  SITE_NAME,
  categoryCanonicalUrl,
  pageCanonicalUrl,
  productCanonicalUrl,
} from "./seo";

const STATIC_PAGES: Array<{ path: string; changefreq: string; priority: string }> = [
  { path: "/", changefreq: "daily", priority: "1.0" },
  { path: "/produtos", changefreq: "daily", priority: "0.9" },
  { path: "/sobre", changefreq: "monthly", priority: "0.5" },
  { path: "/contato", changefreq: "monthly", priority: "0.4" },
  { path: "/politica-de-entrega", changefreq: "monthly", priority: "0.3" },
  { path: "/politica-de-pagamento", changefreq: "monthly", priority: "0.3" },
  { path: "/politica-de-privacidade", changefreq: "monthly", priority: "0.3" },
  { path: "/trocas-e-devolucoes", changefreq: "monthly", priority: "0.3" },
  { path: "/termos-de-uso", changefreq: "monthly", priority: "0.3" },
];

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function isoDate(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return undefined;
  return date.toISOString().split("T")[0];
}

async function fetchActiveCategories(): Promise<
  Array<{ slug: string; updated_at?: string | null }>
> {
  try {
    const { data, error } = await supabase
      .from("categories")
      .select("slug, updated_at")
      .eq("active", true);
    if (error) return [];
    return (data ?? []).map((row) => ({
      slug: String(row.slug),
      updated_at: row.updated_at ?? null,
    }));
  } catch {
    return [];
  }
}

async function fetchActiveProducts(): Promise<Array<{ slug: string; updated_at?: string | null }>> {
  try {
    // Mantém produtos visíveis/publicados fora do sitemap (is_available=false é
    // indisponibilidade de estoque, mas ainda é uma página pública indexável).
    const { data, error } = await supabase
      .from("products")
      .select("slug, updated_at")
      .eq("status", "active");
    if (error) return [];
    return (data ?? []).map((row) => ({
      slug: String(row.slug),
      updated_at: row.updated_at ?? null,
    }));
  } catch {
    return [];
  }
}

function urlEntry(
  loc: string,
  opts?: { lastmod?: string; changefreq?: string; priority?: string },
): string {
  const lines: string[] = [`    <loc>${escapeXml(loc)}</loc>`];
  if (opts?.lastmod) lines.push(`    <lastmod>${escapeXml(opts.lastmod)}</lastmod>`);
  if (opts?.changefreq) lines.push(`    <changefreq>${escapeXml(opts.changefreq)}</changefreq>`);
  if (opts?.priority) lines.push(`    <priority>${escapeXml(opts.priority)}</priority>`);
  return `  <url>\n${lines.join("\n")}\n  </url>`;
}

function entryOpts(
  base: { changefreq: string; priority: string },
  lastmod: string | undefined,
): { lastmod?: string; changefreq: string; priority: string } {
  return lastmod ? { lastmod, changefreq: base.changefreq, priority: base.priority } : base;
}

export async function buildSitemapXml(): Promise<string> {
  const [categories, products] = await Promise.all([
    fetchActiveCategories(),
    fetchActiveProducts(),
  ]);

  const entries: string[] = [];
  for (const page of STATIC_PAGES) {
    entries.push(
      urlEntry(pageCanonicalUrl(page.path), {
        changefreq: page.changefreq,
        priority: page.priority,
      }),
    );
  }
  for (const category of categories) {
    entries.push(
      urlEntry(
        categoryCanonicalUrl(category.slug),
        entryOpts({ changefreq: "weekly", priority: "0.7" }, isoDate(category.updated_at)),
      ),
    );
  }
  for (const product of products) {
    entries.push(
      urlEntry(
        productCanonicalUrl(product.slug),
        entryOpts({ changefreq: "weekly", priority: "0.8" }, isoDate(product.updated_at)),
      ),
    );
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries.join("\n")}
</urlset>`;
}

export function buildMinimalSitemapXml(): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urlEntry(pageCanonicalUrl("/"), { changefreq: "daily", priority: "1.0" })}
</urlset>`;
}

export { CANONICAL_BASE, SITE_NAME };
