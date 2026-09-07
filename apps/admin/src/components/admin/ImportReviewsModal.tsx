import { useEffect, useMemo, useState } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@florleve/shared/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@florleve/shared/components/ui/dialog";
import { Input } from "@florleve/shared/components/ui/input";
import { Label } from "@florleve/shared/components/ui/label";
import type { AdminProductOption } from "@/lib/reviews-db";
import {
  detectMarketplacePreview,
  startReviewImport,
  type Marketplace,
  type ReviewImportSummary,
} from "@/lib/review-import";
import { getErrorMessage, logUnknownError } from "@florleve/shared/lib/utils";
import { cn } from "@florleve/shared/lib/utils";

const QUANTITY_OPTIONS = [10, 20, 50, 100, 200, 500];
const RATING_OPTIONS = [
  { value: 1, label: "Todas" },
  { value: 5, label: "5 estrelas" },
  { value: 4, label: "4+ estrelas" },
  { value: 3, label: "3+ estrelas" },
];

const STAGES = [
  "Preparando importação...",
  "Identificando produto...",
  "Buscando avaliações...",
  "Processando avaliações...",
  "Salvando...",
];

export type ImportReviewsModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  products: AdminProductOption[];
  presetProductId?: string | null | undefined;
  lockProduct?: boolean;
  onImported?: (summary: ReviewImportSummary) => void;
  onViewReviews?: (productId: string) => void;
};

export function ImportReviewsModal({
  open,
  onOpenChange,
  products,
  presetProductId,
  lockProduct = false,
  onImported,
  onViewReviews,
}: ImportReviewsModalProps) {
  const [productId, setProductId] = useState(presetProductId ?? "");
  const [sourceUrl, setSourceUrl] = useState("");
  const [limit, setLimit] = useState(50);
  const [minRating, setMinRating] = useState(1);
  const [onlyWithText, setOnlyWithText] = useState(false);
  const [onlyWithImages, setOnlyWithImages] = useState(false);
  const [importImages, setImportImages] = useState(true);
  const [running, setRunning] = useState(false);
  const [stage, setStage] = useState(0);
  const [summary, setSummary] = useState<ReviewImportSummary | null>(null);

  useEffect(() => {
    if (open) {
      setProductId(presetProductId ?? "");
      setSummary(null);
      setStage(0);
    }
  }, [open, presetProductId]);

  const detected: Marketplace | null = useMemo(
    () => detectMarketplacePreview(sourceUrl),
    [sourceUrl],
  );
  const selectedProduct = products.find((p) => p.id === productId);

  async function handleImport() {
    if (!productId) {
      toast.error("Selecione o produto da loja.");
      return;
    }
    if (!sourceUrl.trim()) {
      toast.error("Cole a URL do produto no AliExpress ou Shopee.");
      return;
    }
    if (!detected) {
      toast.error("Informe uma URL válida do AliExpress ou Shopee.");
      return;
    }
    setRunning(true);
    setSummary(null);
    setStage(0);
    // Texto de etapa durante a requisição real (o resultado final com os
    // números vem do servidor — nada aqui é simulado).
    const stageTimer = window.setInterval(() => {
      setStage((current) => Math.min(current + 1, STAGES.length - 1));
    }, 4000);
    try {
      const started = await startReviewImport({
        productId,
        sourceUrl: sourceUrl.trim(),
        limit,
        minRating,
        onlyWithText,
        onlyWithImages,
        importImages,
      });
      setSummary(started);
      onImported?.(started);
    } catch (error) {
      logUnknownError("review-import", error);
      toast.error(getErrorMessage(error));
    } finally {
      window.clearInterval(stageTimer);
      setRunning(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={running ? () => undefined : onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[560px]">
        <DialogTitle>Importar avaliações</DialogTitle>
        <DialogDescription>
          Cole a URL do AliExpress ou Shopee. O servidor identifica o produto, busca e salva as
          avaliações vinculadas ao produto da loja.
        </DialogDescription>

        {summary ? (
          <div className="mt-4 space-y-4">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
              <p className="font-semibold text-emerald-800">✓ Importação concluída</p>
              <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
                <div>
                  <dt className="text-[#6D7280]">Produto</dt>
                  <dd className="font-medium text-[#1D1921]">{selectedProduct?.name ?? "—"}</dd>
                </div>
                <div>
                  <dt className="text-[#6D7280]">Marketplace</dt>
                  <dd className="font-medium capitalize text-[#1D1921]">{summary.marketplace}</dd>
                </div>
                <div>
                  <dt className="text-[#6D7280]">Encontradas</dt>
                  <dd className="font-medium text-[#1D1921]">{summary.found}</dd>
                </div>
                <div>
                  <dt className="text-[#6D7280]">Importadas</dt>
                  <dd className="font-medium text-emerald-700">{summary.imported}</dd>
                </div>
                <div>
                  <dt className="text-[#6D7280]">Duplicadas</dt>
                  <dd className="font-medium text-[#1D1921]">{summary.duplicates}</dd>
                </div>
                <div>
                  <dt className="text-[#6D7280]">Ignoradas</dt>
                  <dd className="font-medium text-[#1D1921]">{summary.ignored}</dd>
                </div>
              </dl>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Fechar
              </Button>
              {onViewReviews && selectedProduct ? (
                <Button
                  type="button"
                  onClick={() => {
                    onOpenChange(false);
                    onViewReviews(selectedProduct.id);
                  }}
                >
                  Ver avaliações
                </Button>
              ) : null}
            </div>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            <div>
              <Label htmlFor="import-product">Produto da loja</Label>
              {lockProduct && selectedProduct ? (
                <p className="mt-2 rounded-full bg-[#F4EFFA] px-4 py-2.5 text-sm font-medium text-[#1D1921]">
                  {selectedProduct.name}
                </p>
              ) : (
                <select
                  id="import-product"
                  value={productId}
                  onChange={(e) => setProductId(e.target.value)}
                  disabled={running}
                  className="mt-2 h-11 w-full rounded-full border border-[#E9E1F1] bg-white px-4 text-sm text-[#1D1921] disabled:opacity-50"
                >
                  <option value="">Pesquisar ou selecionar produto</option>
                  {products.map((product) => (
                    <option key={product.id} value={product.id}>
                      {product.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div>
              <Label htmlFor="import-url">URL do produto</Label>
              <Input
                id="import-url"
                value={sourceUrl}
                onChange={(e) => setSourceUrl(e.target.value)}
                disabled={running}
                placeholder="https://..."
                className="mt-2"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Marketplace</Label>
                <p
                  className={cn(
                    "mt-2 rounded-full px-4 py-2.5 text-sm",
                    detected
                      ? "bg-[#F4EFFA] font-semibold capitalize text-primary"
                      : "bg-[#F7F4FA] text-[#8A8299]",
                  )}
                >
                  {detected ?? "Detectado automaticamente"}
                </p>
              </div>
              <div>
                <Label htmlFor="import-limit">Quantidade</Label>
                <select
                  id="import-limit"
                  value={limit}
                  onChange={(e) => setLimit(Number(e.target.value))}
                  disabled={running}
                  className="mt-2 h-11 w-full rounded-full border border-[#E9E1F1] bg-white px-4 text-sm disabled:opacity-50"
                >
                  {QUANTITY_OPTIONS.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <Label htmlFor="import-min-rating">Nota mínima</Label>
              <select
                id="import-min-rating"
                value={minRating}
                onChange={(e) => setMinRating(Number(e.target.value))}
                disabled={running}
                className="mt-2 h-11 w-full rounded-full border border-[#E9E1F1] bg-white px-4 text-sm disabled:opacity-50"
              >
                {RATING_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2 text-sm text-[#4B4656]">
              {[
                {
                  key: "text",
                  label: "Somente avaliações com comentário",
                  value: onlyWithText,
                  set: setOnlyWithText,
                },
                {
                  key: "images",
                  label: "Somente avaliações com foto",
                  value: onlyWithImages,
                  set: setOnlyWithImages,
                },
                {
                  key: "import",
                  label: "Importar imagens dos clientes",
                  value: importImages,
                  set: setImportImages,
                },
              ].map((item) => (
                <label key={item.key} className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={item.value}
                    onChange={(e) => item.set(e.target.checked)}
                    disabled={running}
                    className="size-4 accent-primary"
                  />
                  {item.label}
                </label>
              ))}
            </div>

            {running ? (
              <p
                className="rounded-xl bg-[#F7F4FA] px-4 py-3 text-sm font-medium text-primary"
                role="status"
              >
                {STAGES[stage]}
              </p>
            ) : null}

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={running}
              >
                Cancelar
              </Button>
              <Button type="button" onClick={() => void handleImport()} disabled={running}>
                <Download className="size-4" />
                {running ? "Importando..." : "Importar avaliações"}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
