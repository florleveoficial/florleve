import { supabase } from "@/integrations/supabase/client";
import { assertPersistableImageUrl } from "@/lib/utils";
import type { ProductVariant, ProductVariantOption } from "@/lib/catalog";

function logSupabaseError(context: string, error: unknown, extra?: Record<string, unknown>) {
  const err = error as Record<string, unknown> | null;
  console.error(`[product-variants] ${context}`, {
    code: err?.["code"],
    message: err?.["message"],
    details: err?.["details"],
    hint: err?.["hint"],
    error,
    ...extra,
  });
}

function getSupabaseErrorMessage(error: unknown): string {
  if (!error || typeof error !== "object") return String(error);
  const err = error as Record<string, unknown>;
  const parts: string[] = [];
  if (err["code"]) parts.push(`code: ${err["code"]}`);
  if (err["message"]) parts.push(String(err["message"]));
  if (err["details"]) parts.push(`details: ${err["details"]}`);
  if (err["hint"]) parts.push(`hint: ${err["hint"]}`);
  return parts.length ? parts.join(" | ") : JSON.stringify(error);
}

type LoosableResult = {
  data: unknown;
  error: unknown;
};

type LooseBuilder = PromiseLike<LoosableResult> & {
  select: (columns?: string) => LooseBuilder;
  eq: (column: string, value: unknown) => LooseBuilder;
  in: (column: string, values: unknown[]) => LooseBuilder;
  order: (column: string, options?: { ascending?: boolean }) => LooseBuilder;
  limit: (count: number) => LooseBuilder;
  maybeSingle: () => LooseBuilder;
  single: () => LooseBuilder;
  insert: (values: unknown) => LooseBuilder;
  update: (values: unknown) => LooseBuilder;
  delete: () => LooseBuilder;
};

type SupabaseClientLike = {
  from: (table: string) => LooseBuilder;
};
const db = supabase as unknown as SupabaseClientLike;

function asArray<T>(data: unknown): T[] {
  if (!Array.isArray(data)) return [];
  return data as T[];
}

function toNumber(value: unknown): number | null {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * A product_variants row as it really exists in the schema (base columns).
 * Rows are returned with whatever columns the DB exposes; only the columns
 * that exist are used when reading. Extra/undefined columns are ignored.
 */
type VariantRow = {
  id: string;
  product_id: string;
  sku: string | null;
  price: number | null;
  compare_at_price: number | null;
  stock: number | null;
  option_values: unknown;
  [key: string]: unknown;
};

function parseOptionValues(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== "object") return {};
  const record = raw as Record<string, unknown>;
  const result: Record<string, string> = {};
  for (const key of Object.keys(record)) {
    const value = record[key];
    if (typeof value === "string") {
      result[key] = value;
    }
  }
  return result;
}

function buildOptionValuesKey(optionValues: Record<string, string>): string {
  return Object.keys(optionValues)
    .sort()
    .map((name) => `${name}::${optionValues[name]}`)
    .join("|");
}

export type VariantOptionInput = {
  id: string | null;
  name: string;
  position: number;
  values: string[];
};

export type VariantInput = {
  id: string | null;
  title: string;
  optionValues: string[];
  sku: string;
  barcode: string;
  price: number | null;
  compareAtPrice: number | null;
  cost: number | null;
  stock: number;
  imageUrl: string;
  weight: number | null;
  length: number | null;
  width: number | null;
  height: number | null;
  isActive: boolean;
  position: number;
};

export type VariantSectionData = {
  enabled: boolean;
  options: VariantOptionInput[];
  variants: VariantInput[];
};

export function validateVariants(data: VariantSectionData): string | null {
  if (!data.enabled) return null;
  if (!data.options.length) return "Adicione ao menos uma opção (ex.: COR, TAMANHO).";
  const seenNames = new Set<string>();
  for (const option of data.options) {
    const name = option.name.trim();
    if (!name) return "Dê um nome para todas as opções (ex.: COR, TAMANHO).";
    const lowerName = name.toLowerCase();
    if (seenNames.has(lowerName)) return `Já existe uma opção chamada "${name}".`;
    seenNames.add(lowerName);
    if (!option.values.length) return `A opção "${name}" precisa de pelo menos um valor.`;
    const seenValues = new Set<string>();
    for (const value of option.values) {
      if (!value.trim()) return `A opção "${name}" tem um valor vazio.`;
      const lowerValue = value.trim().toLowerCase();
      if (seenValues.has(lowerValue))
        return `O valor "${value}" está duplicado na opção "${name}".`;
      seenValues.add(lowerValue);
    }
  }
  if (!data.variants.length) return "As opções informadas não geraram variações.";
  return null;
}

/**
 * Reconstroi as opções do admin a partir das variantes persistidas.
 * Cada variante guarda option_values como { "Cor": "Rosa", "Tamanho": "P" }.
 * O nome das opções e os valores são derivados com valores únicos.
 */
function reconstructOptions(rows: VariantRow[]): {
  options: ProductVariantOption[];
  optionValuesByRow: Record<string, Record<string, string>>;
} {
  const optionOrder: string[] = [];
  const valuesByOption = new Map<string, Set<string>>();
  const optionValuesByRow: Record<string, Record<string, string>> = {};

  for (const row of rows) {
    const optionValues = parseOptionValues(row.option_values);
    optionValuesByRow[row.id] = optionValues;
    for (const name of Object.keys(optionValues)) {
      if (!optionOrder.includes(name)) optionOrder.push(name);
      if (!valuesByOption.has(name)) valuesByOption.set(name, new Set());
      const value = optionValues[name];
      if (value) valuesByOption.get(name)?.add(value);
    }
  }

  const options: ProductVariantOption[] = optionOrder.map((name, index) => ({
    id: `opt-${index}`,
    name,
    values: Array.from(valuesByOption.get(name) ?? [])
      .sort()
      .map((value, valueIndex) => ({ id: `opt-${index}-val-${valueIndex}`, value })),
  }));

  return { options, optionValuesByRow };
}

/**
 * Carrega as variantes de um produto a partir do product_variants (option_values JSONB).
 */
export async function loadProductVariants(productId: string): Promise<{
  options: ProductVariantOption[];
  variants: ProductVariant[];
}> {
  try {
    const result = await db
      .from("product_variants")
      .select("*")
      .eq("product_id", productId)
      .order("created_at", { ascending: true });

    if (result.error) {
      logSupabaseError("Erro ao carregar variantes", result.error, {
        productId,
        table: "product_variants",
        operation: "SELECT",
      });
      return { options: [], variants: [] };
    }

    const rows = asArray<VariantRow>(result.data);
    if (!rows.length) return { options: [], variants: [] };

    const { options, optionValuesByRow } = reconstructOptions(rows);

    const variants: ProductVariant[] = rows.map((row, index) => {
      const optionValues = optionValuesByRow[row.id] ?? {};
      const orderedValues = options.map((option) => optionValues[option.name] ?? "");
      return {
        id: row.id,
        title: orderedValues.filter(Boolean).join(" / "),
        optionValueIds: Object.keys(optionValues),
        optionValues: orderedValues,
        sku: row.sku,
        barcode: null,
        price: toNumber(row.price),
        compareAtPrice: toNumber(row.compare_at_price),
        cost: null,
        stock: toNumber(row.stock) ?? 0,
        imageUrl:
          typeof row["image_url"] === "string" && row["image_url"].trim()
            ? row["image_url"].trim()
            : null,
        weight: null,
        length: null,
        width: null,
        height: null,
        isActive: true,
        position: index,
      };
    });

    return { options, variants };
  } catch (error) {
    console.warn("Variants could not be loaded:", error);
    return { options: [], variants: [] };
  }
}

function buildIncomingOptionValues(
  options: VariantOptionInput[],
  variant: VariantInput,
): Record<string, string> {
  const optionValues: Record<string, string> = {};
  for (const option of options) {
    const selected = variant.optionValues[option.position];
    if (selected) {
      optionValues[option.name.trim()] = selected.trim();
    }
  }
  return optionValues;
}

/**
 * Salva as variantes de um produto em product_variants, usando option_values (JSONB).
 * Concilia com o banco pela combinação de option_values para não duplicar.
 * Payload usa SOMENTE colunas reais: product_id, sku, price, compare_at_price,
 * stock, option_values.
 */
export async function saveProductVariants(
  productId: string,
  options: VariantOptionInput[],
  variants: VariantInput[],
): Promise<void> {
  if (!options.length || !variants.length) {
    await clearProductVariants(productId);
    return;
  }

  console.log("[product-variants] saveProductVariants", {
    productId,
    optionsCount: options.length,
    variantsCount: variants.length,
    optionNames: options.map((o) => o.name),
  });

  const existingResult = await db
    .from("product_variants")
    .select("id, sku, price, compare_at_price, stock, option_values")
    .eq("product_id", productId);

  if (existingResult.error) {
    logSupabaseError("Erro ao ler variantes existentes", existingResult.error, {
      productId,
      table: "product_variants",
      operation: "SELECT",
    });
    throw new Error(`Erro ao salvar variantes: ${getSupabaseErrorMessage(existingResult.error)}`);
  }

  const existingRows = asArray<VariantRow>(existingResult.data);
  const existingByKey = new Map<string, VariantRow>();
  for (const row of existingRows) {
    const key = buildOptionValuesKey(parseOptionValues(row.option_values));
    existingByKey.set(key, row);
  }

  const incomingKeys = new Set<string>();
  let position = 0;

  for (const variant of variants) {
    const optionValues = buildIncomingOptionValues(options, variant);
    const key = buildOptionValuesKey(optionValues);
    incomingKeys.add(key);

    const existingRow = variant.id ? existingRows.find((r) => r.id === variant.id) : undefined;
    const matchedRow = existingRow ?? existingByKey.get(key);

    const payload = {
      product_id: productId,
      sku: variant.sku || null,
      price: variant.price,
      compare_at_price: variant.compareAtPrice,
      stock: variant.stock,
      option_values: optionValues,
      image_url: variant.imageUrl ? assertPersistableImageUrl(variant.imageUrl) : null,
    };

    if (matchedRow) {
      const updateResult = await db
        .from("product_variants")
        .update(payload)
        .eq("id", matchedRow.id);

      if (updateResult.error) {
        logSupabaseError("Erro ao atualizar variante", updateResult.error, {
          variantTitle: variant.title,
          variantId: matchedRow.id,
          table: "product_variants",
          operation: "UPDATE",
        });
        throw new Error(
          `Erro ao salvar variante "${variant.title}": ${getSupabaseErrorMessage(updateResult.error)}`,
        );
      }

      existingByKey.delete(key);
    } else {
      const insertResult = await db.from("product_variants").insert(payload);

      if (insertResult.error) {
        logSupabaseError("Erro ao salvar variante", insertResult.error, {
          variantTitle: variant.title,
          productId,
          optionValues,
          table: "product_variants",
          operation: "INSERT",
        });
        throw new Error(
          `Erro ao salvar variante "${variant.title}": ${getSupabaseErrorMessage(insertResult.error)}`,
        );
      }
    }

    position++;
  }

  for (const [key, row] of existingByKey) {
    if (incomingKeys.has(key)) continue;
    const deleteResult = await db.from("product_variants").delete().eq("id", row.id);
    if (deleteResult.error) {
      logSupabaseError("Erro ao remover variante", deleteResult.error, {
        variantId: row.id,
        productId,
        table: "product_variants",
        operation: "DELETE",
      });
      throw new Error(`Erro ao salvar variantes: ${getSupabaseErrorMessage(deleteResult.error)}`);
    }
  }

  const updateProductResult = await db
    .from("products")
    .update({ has_variants: true })
    .eq("id", productId);
  if (updateProductResult.error) {
    logSupabaseError("Erro ao marcar has_variants", updateProductResult.error, {
      productId,
      table: "products",
      operation: "UPDATE",
    });
  }
}

export async function updateVariantStock(variantId: string, stock: number): Promise<void> {
  const result = await db.from("product_variants").update({ stock }).eq("id", variantId);
  if (result.error) {
    logSupabaseError("Erro ao atualizar estoque da variante", result.error, {
      variantId,
      operation: "UPDATE",
    });
    throw new Error(`Erro ao atualizar estoque: ${getSupabaseErrorMessage(result.error)}`);
  }
}

export async function clearProductVariants(productId: string): Promise<void> {
  const result = await db.from("product_variants").delete().eq("product_id", productId);
  if (result.error) {
    logSupabaseError("Erro ao limpar variantes", result.error, {
      productId,
      table: "product_variants",
      operation: "DELETE",
    });
  }

  const updateProductResult = await db
    .from("products")
    .update({ has_variants: false })
    .eq("id", productId);
  if (updateProductResult.error) {
    logSupabaseError("Erro ao marcar has_variants", updateProductResult.error, {
      productId,
      table: "products",
      operation: "UPDATE",
    });
  }
}
