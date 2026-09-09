import { useEffect, useState } from "react";
import { Star, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@florleve/shared/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@florleve/shared/components/ui/dialog";
import { Input } from "@florleve/shared/components/ui/input";
import { Label } from "@florleve/shared/components/ui/label";
import { Textarea } from "@florleve/shared/components/ui/textarea";
import {
  TEXT_IMPORT_MAX_BATCH,
  importTextReviews,
  type ImportResult,
  type ParsedTextReview,
} from "@/lib/review-text-import";
import { parseReviewText } from "@/lib/review-text-parse";
import { getErrorMessage, logUnknownError } from "@florleve/shared/lib/utils";
import { cn } from "@florleve/shared/lib/utils";

type Step = "input" | "preview" | "confirm" | "result";

function clampRating(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.max(1, Math.min(5, Math.round(value)));
}

function MiniStars({ rating, onPick }: { rating: number; onPick?: (v: number) => void }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${rating} de 5`}>
      {Array.from({ length: 5 }, (_, i) => (
        <button
          key={i}
          type="button"
          disabled={!onPick}
          onClick={() => onPick?.(i + 1)}
          aria-label={`${i + 1} estrelas`}
          className={cn(!onPick && "cursor-default")}
        >
          <Star
            className={cn(
              "size-4",
              i < rating ? "fill-[#F59E0B] text-[#F59E0B]" : "text-[#D9D1E3]",
            )}
          />
        </button>
      ))}
    </span>
  );
}

export function TextImportReviewsModal({
  productId,
  productName,
  open,
  onOpenChange,
  onImported,
}: {
  productId: string | null;
  productName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImported: () => void;
}) {
  const [step, setStep] = useState<Step>("input");
  const [raw, setRaw] = useState("");
  const [items, setItems] = useState<ParsedTextReview[]>([]);
  const [invalid, setInvalid] = useState(0);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);

  useEffect(() => {
    if (open) {
      setStep("input");
      setRaw("");
      setItems([]);
      setInvalid(0);
      setBusy(false);
      setResult(null);
    }
  }, [open ]);

  function handleAnalyze() {
    if (!productId) {
      toast.error("Selecione um produto antes de importar.");
      return;
    }
    const outcome = parseReviewText(raw);
    if (!outcome.items.length) {
      toast.error(
        "Nenhuma avaliação reconhecida. Use o formato: número, nome, Título:, estrelas e comentário.",
      );
      return;
    }
    if (outcome.items.length > TEXT_IMPORT_MAX_BATCH) {
      toast.error(`Máximo de ${TEXT_IMPORT_MAX_BATCH} avaliações por lote.`);
      return;
    }
    setItems(outcome.items);
    setInvalid(outcome.invalid);
    setStep("preview");
  }

  function patchItem(key: string, patch: Partial<ParsedTextReview>) {
    setItems((current) => current.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  }

  function removeItem(key: string) {
    setItems((current) => current.filter((item) => item.key !== key));
  }

  function setAll(selected: boolean) {
    setItems((current) => current.map((item) => ({ ...item, selected })));
  }

  const selectedCount = items.filter((i) => i.selected).length;

  async function handleConfirm() {
    if (!productId) return;
    const chosen = items.filter((i) => i.selected);
    if (!chosen.length) {
      toast.error("Selecione ao menos uma avaliação.");
      return;
    }
    setBusy(true);
    try {
      const res = await importTextReviews(productId, chosen);
      setResult(res);
      setStep("result");
      onImported();
    } catch (error) {
      logUnknownError("text-import-confirm", error);
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={busy ? () => undefined : onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[640px]">
        <DialogTitle>Importar avaliações por texto</DialogTitle>
        <DialogDescription>
          Cole o bloco, revise a prévia e confirme. Tudo será vinculado a este produto:{" "}
          <strong className="text-[#1D1921]">{productName}</strong>
        </DialogDescription>

        {step === "input" && (
          <div className="mt-4 space-y-4">
            <div>
              <Label htmlFor="text-import-area">Cole as avaliações aqui</Label>
              <Textarea
                id="text-import-area"
                value={raw}
                onChange={(e) => setRaw(e.target.value)}
                rows={12}
                placeholder={"1. Maria Silva\nTítulo: Gostei\n⭐⭐⭐⭐⭐\nProduto muito bom."}
                className="mt-2 min-h-[240px] font-mono text-xs"
              />
              <p className="mt-1 text-xs text-[#6D7280]">
                Formato: número + nome, linha "Título:", linha de ⭐ e comentário. Máximo{" "}
                {TEXT_IMPORT_MAX_BATCH} por lote.
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancelar
              </Button>
              <Button type="button" onClick={handleAnalyze} disabled={!raw.trim()}>
                Analisar avaliações
              </Button>
            </div>
          </div>
        )}

        {step === "preview" && (
          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-[#1D1921]">
                Prévia da importação — {items.length} encontradas
                {invalid > 0 ? ` (${invalid} bloco(s) ignorado(s) por formato inválido)` : ""}
              </p>
              <div className="flex gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setAll(true)}>
                  Selecionar todas
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={() => setAll(false)}>
                  Desmarcar todas
                </Button>
              </div>
            </div>
            <div className="max-h-[46vh] space-y-3 overflow-y-auto pr-1">
              {items.map((item) => (
                <article
                  key={item.key}
                  className={cn(
                    "rounded-2xl border p-3",
                    item.selected ? "border-[#E9E1F1] bg-white" : "border-dashed opacity-60",
                  )}
                >
                  <div className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      checked={item.selected}
                      onChange={(e) => patchItem(item.key, { selected: e.target.checked })}
                      aria-label={`Selecionar avaliação de ${item.name}`}
                      className="mt-1 size-4 accent-[#6D28D9]"
                    />
                    <div className="min-w-0 flex-1 space-y-2">
                      <Input
                        value={item.name}
                        onChange={(e) => patchItem(item.key, { name: e.target.value.slice(0, 60) })}
                        aria-label="Nome"
                        placeholder="Nome"
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <MiniStars
                          rating={item.rating}
                          onPick={(v) => patchItem(item.key, { rating: clampRating(v) })}
                        />
                        <Input
                          value={item.title}
                          onChange={(e) =>
                            patchItem(item.key, { title: e.target.value.slice(0, 150) })
                          }
                          aria-label="Título"
                          placeholder="Título"
                          className="min-w-0 flex-1"
                        />
                      </div>
                      <Textarea
                        value={item.comment}
                        onChange={(e) =>
                          patchItem(item.key, { comment: e.target.value.slice(0, 600) })
                        }
                        aria-label="Comentário"
                        rows={3}
                        className="text-sm"
                      />
                    </div>
                    <button
                      type="button"
                      aria-label="Excluir desta importação"
                      onClick={() => removeItem(item.key)}
                      className="grid size-7 shrink-0 place-items-center rounded-full text-[#6D7280] hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                </article>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setStep("input")}>
                Voltar
              </Button>
              <Button type="button" onClick={() => setStep("confirm")} disabled={!selectedCount}>
                Continuar ({selectedCount} selecionadas)
              </Button>
            </div>
          </div>
        )}

        {step === "confirm" && (
          <div className="mt-4 space-y-4">
            <dl className="space-y-2 rounded-2xl bg-[#F7F4FA] p-4 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-[#6D7280]">Produto</dt>
                <dd className="text-right font-semibold text-[#1D1921]">{productName}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-[#6D7280]">Avaliações selecionadas</dt>
                <dd className="font-semibold text-[#1D1921]">{selectedCount}</dd>
              </div>
            </dl>
            <p className="text-xs text-[#6D7280]">
              Textos idênticos aos já cadastrados neste produto serão ignorados como duplicadas.
            </p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setStep("preview")} disabled={busy}>
                Voltar
              </Button>
              <Button type="button" onClick={() => void handleConfirm()} disabled={busy || !selectedCount}>
                {busy ? "Importando..." : `Confirmar importação (${selectedCount})`}
              </Button>
            </div>
          </div>
        )}

        {step === "result" && result && (
          <div className="mt-4 space-y-3">
            <p className="text-base font-semibold text-[#1D1921]">Importação concluída</p>
            <dl className="space-y-2 rounded-2xl bg-[#F7F4FA] p-4 text-sm">
              <div className="flex justify-between">
                <dt className="text-[#6D7280]">Encontradas</dt>
                <dd className="font-semibold">{result.found}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#6D7280]">Selecionadas</dt>
                <dd className="font-semibold">{result.selected}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#6D7280]">Importadas</dt>
                <dd className="font-semibold text-emerald-700">{result.imported}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#6D7280]">Duplicadas ignoradas</dt>
                <dd className="font-semibold">{result.duplicates}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#6D7280]">Erros</dt>
                <dd className="font-semibold">{result.errors}</dd>
              </div>
            </dl>
            <div className="flex justify-end">
              <Button type="button" onClick={() => onOpenChange(false)}>
                Fechar
                <X className="ml-1 size-4" />
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
