import { useCallback, useEffect, useState } from "react";
import { Download, Link2, Trash2, Unlink } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@florleve/shared/components/ui/button";
import { ImportReviewsModal } from "@/components/admin/ImportReviewsModal";
import type { AdminProductOption } from "@/lib/reviews-db";
import { updateProductReviewStats } from "@/lib/reviews-db";
import {
  deleteImportedReviews,
  deleteReviewSource,
  getProductReviewSources,
  sourceLabel,
  type ProductReviewSource as SourceRow,
} from "@/lib/review-import";
import { getErrorMessage, logUnknownError } from "@florleve/shared/lib/utils";

export function ProductReviewSource({
  productId,
  products,
}: {
  productId: string;
  products: AdminProductOption[];
}) {
  const [sources, setSources] = useState<SourceRow[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [replaceSourceId, setReplaceSourceId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    setSources(await getProductReviewSources(productId));
  }, [productId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function handleDisconnect(source: SourceRow) {
    if (!window.confirm(`Desconectar a fonte ${sourceLabel(source.marketplace)} deste produto?`)) {
      return;
    }
    try {
      await deleteReviewSource(source.id);
      await refresh();
      toast.success("Fonte desconectada.");
    } catch (error) {
      logUnknownError("review-source-disconnect", error);
      toast.error(getErrorMessage(error));
    }
  }

  async function handleRemoveImported() {
    if (
      !window.confirm(
        "Tem certeza que deseja remover as avaliações importadas deste produto? As avaliações reais de clientes serão mantidas.",
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      const removed = await deleteImportedReviews(productId);
      await updateProductReviewStats(productId);
      await refresh();
      toast.success(
        removed
          ? `${removed} avaliação(ões) importada(s) removida(s).`
          : "Nenhuma avaliação importada.",
      );
    } catch (error) {
      logUnknownError("review-imported-remove", error);
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-xl border border-[#ECE7F2] bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[#1D1921]">Fonte de avaliações</h2>
          <p className="mt-1 text-sm text-[#6D7280]">
            Vincule AliExpress ou Shopee para importar avaliações para este produto.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          className="rounded-full"
          onClick={() => {
            setReplaceSourceId(null);
            setModalOpen(true);
          }}
        >
          <Download className="size-4" />
          Importar avaliações
        </Button>
      </div>

      {sources.length ? (
        <ul className="mt-4 space-y-3">
          {sources.map((source) => (
            <li key={source.id} className="rounded-xl border border-[#F0EAF7] p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F4EFFA] px-3 py-1 font-semibold capitalize text-primary">
                  <Link2 className="size-3.5" />
                  {sourceLabel(source.marketplace)}
                </span>
                <span className="text-xs text-[#8A8299]">
                  {source.importedCount ?? 0} avaliações importadas
                  {source.last_import_at
                    ? ` · Última importação: ${new Date(source.last_import_at).toLocaleDateString("pt-BR")}`
                    : ""}
                </span>
              </div>
              <p className="mt-2 break-all text-xs text-[#6D7280]">{source.source_url}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="rounded-full"
                  onClick={() => {
                    setReplaceSourceId(null);
                    setModalOpen(true);
                  }}
                >
                  Importar novas avaliações
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="rounded-full"
                  onClick={() => {
                    setReplaceSourceId(source.id);
                    setModalOpen(true);
                  }}
                >
                  Alterar URL
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="rounded-full"
                  onClick={() => void handleDisconnect(source)}
                >
                  <Unlink className="size-3.5" />
                  Desconectar
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="rounded-full text-red-600 hover:text-red-700"
                  disabled={busy}
                  onClick={() => void handleRemoveImported()}
                >
                  <Trash2 className="size-3.5" />
                  Remover avaliações importadas
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-sm text-[#8A8299]">
          Nenhuma fonte vinculada. As avaliações importadas entram como aprovadas e aparecem na
          página pública do produto.
        </p>
      )}

      <ImportReviewsModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        products={products}
        presetProductId={productId}
        lockProduct
        onImported={async (summary) => {
          // "Alterar URL": a importação criou o vínculo novo; remove o antigo.
          if (replaceSourceId) {
            const current = await getProductReviewSources(productId);
            const fresh = current.find(
              (s) => s.id !== replaceSourceId && s.marketplace === summary.marketplace,
            );
            if (fresh) {
              try {
                await deleteReviewSource(replaceSourceId);
              } catch (error) {
                logUnknownError("review-source-replace", error);
              }
            }
            setReplaceSourceId(null);
          }
          await updateProductReviewStats(productId);
          await refresh();
        }}
      />
    </section>
  );
}
