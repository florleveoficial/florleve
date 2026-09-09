import { supabase } from "@florleve/shared/integrations/supabase/client";
import { logUnknownError } from "@florleve/shared/lib/utils";
import type { ImportResult, ParsedTextReview } from "./review-text-parse";

export type { ImportResult, ParsedTextReview };
export { TEXT_IMPORT_MAX_BATCH } from "./review-text-parse";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

/**
 * Importa avaliações por texto via Edge Function `import-text-reviews`
 * (1 única requisição de lote, projeto principal, tabela reviews).
 *
 * Por que via backend: a sessão do Admin é validada no servidor
 * (verifyAdmin) e o upsert usa service_role — nunca no navegador.
 * A sessão do usuário vai no Authorization automaticamente pelo client.
 */
export async function importTextReviews(
  productId: string,
  items: ParsedTextReview[],
): Promise<ImportResult> {
  const found = items.length;
  const selected = items.filter((i) => i.selected);
  if (!productId) throw new Error("Selecione um produto.");
  if (!selected.length) {
    return { found, selected: 0, imported: 0, duplicates: found, errors: 0 };
  }

  const { data, error } = await db.functions.invoke("import-text-reviews", {
    body: {
      product_id: productId,
      items: selected.map((i) => ({
        name: i.name,
        title: i.title,
        rating: i.rating,
        comment: i.comment,
      })),
    },
  });

  if (error) {
    logUnknownError("text-import-invoke", error);
    const message = String(
      (error as { message?: string }).message ?? "",
    );
    if (message.includes("Failed to fetch") || message.includes("NetworkError")) {
      throw new Error("Não foi possível alcançar o backend. Verifique sua conexão.");
    }
    throw new Error("Não foi possível importar. Tente novamente.");
  }

  const res = (data ?? {}) as Partial<ImportResult>;
  return {
    found: typeof res.found === "number" ? res.found : found,
    selected: typeof res.selected === "number" ? res.selected : selected.length,
    imported: typeof res.imported === "number" ? res.imported : 0,
    duplicates: typeof res.duplicates === "number" ? res.duplicates : 0,
    errors: typeof res.errors === "number" ? res.errors : 0,
  };
}
