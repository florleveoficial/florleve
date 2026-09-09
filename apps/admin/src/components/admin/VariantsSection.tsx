import { resolveProductImageUrl } from '@florleve/shared/lib/catalog-db';
import { useEffect, useRef, useState } from "react";
import { Boxes, ChevronDown, ChevronRight, ImagePlus, Pencil, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import type {
  VariantInput,
  VariantOptionInput,
  VariantSectionData,
} from "@florleve/shared/lib/product-variants-db";
import { formatCurrency } from "@florleve/shared/lib/utils";
import { Button } from "@florleve/shared/components/ui/button";
import { Checkbox } from "@florleve/shared/components/ui/checkbox";
import { Dialog, DialogContent, DialogTitle } from "@florleve/shared/components/ui/dialog";
import { Input } from "@florleve/shared/components/ui/input";
import { Label } from "@florleve/shared/components/ui/label";
import { cn } from "@florleve/shared/lib/utils";

type VariantsSectionProps = {
  initialEnabled: boolean;
  initialOptions: VariantOptionInput[];
  initialVariants: VariantInput[];
  gallery: string[];
  productName: string;
  productPrice: number;
  onData: (data: VariantSectionData) => void;
};

function cartesianProduct(lists: string[][]): string[][] {
  return lists.reduce<string[][]>(
    (acc, list) => acc.flatMap((row) => list.map((value) => [...row, value])),
    [[]],
  );
}

function comboTitle(values: string[]): string {
  return values.join(" / ");
}

function regenerateVariants(
  previous: VariantInput[],
  options: VariantOptionInput[],
): VariantInput[] {
  const lists = options.map((option) => option.values).filter((list) => list.length);
  if (!options.length || !lists.length) return [];

  const combos = cartesianProduct(lists).filter((combo) =>
    combo.every((value) => value.trim().length > 0),
  );

  return combos.map((combo, index) => {
    const title = comboTitle(combo);
    const existing = previous.find((variant) => variant.title === title);
    return (
      existing ?? {
        id: null,
        title,
        optionValues: combo,
        sku: "",
        barcode: "",
        price: null,
        compareAtPrice: null,
        cost: null,
        stock: 0,
        imageUrl: "",
        weight: null,
        length: null,
        width: null,
        height: null,
        isActive: true,
        position: index,
      }
    );
  });
}

function isPlausibleImageUrl(url: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    const extensionMatch = parsed.pathname.match(/\.([a-z0-9]+)$/i);
    if (!extensionMatch) return parsed.search.length > 0;
    const extension = extensionMatch[1]?.toLowerCase() ?? "";
    return extension
      ? ["jpg", "jpeg", "png", "webp", "gif", "avif", "svg"].includes(extension)
      : false;
  } catch {
    return false;
  }
}

export default function VariantsSection({
  initialEnabled,
  initialOptions,
  initialVariants,
  gallery,
  productName,
  productPrice,
  onData,
}: VariantsSectionProps) {
  const [enabled, setEnabled] = useState(initialEnabled);
  const [options, setOptions] = useState<VariantOptionInput[]>(initialOptions);
  const [variants, setVariants] = useState<VariantInput[]>(
    initialVariants.length ? initialVariants : regenerateVariants(initialVariants, initialOptions),
  );
  const [collapsed, setCollapsed] = useState<boolean[]>(
    initialOptions.map((option) => option.values.length > 0),
  );
  const [selectedIndices, setSelectedIndices] = useState<Set<number>>(new Set());
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [bulkMode, setBulkMode] = useState<"price" | "stock" | null>(null);
  const [bulkValue, setBulkValue] = useState("");

  const onDataRef = useRef(onData);
  onDataRef.current = onData;

  useEffect(() => {
    onDataRef.current({ enabled, options, variants });
  }, [enabled, options, variants]);

  function applyOptions(nextOptions: VariantOptionInput[], previous: VariantInput[] = variants) {
    setOptions(nextOptions);
    setVariants(regenerateVariants(previous, nextOptions));
    setSelectedIndices(new Set());
    setEditingIndex(null);
  }

  function updateVariant(index: number, patch: Partial<VariantInput>) {
    setVariants((current) =>
      current.map((variant, i) => (i === index ? { ...variant, ...patch } : variant)),
    );
  }

  function addOption() {
    const nextOptions = [
      ...options,
      { id: null as string | null, name: "", position: options.length, values: [] as string[] },
    ];
    setOptions(nextOptions);
    setCollapsed((current) => [...current, false]);
    setSelectedIndices(new Set());
    setEditingIndex(null);
  }

  function removeOption(optionIndex: number) {
    const option = options[optionIndex];
    if (!option) return;
    const affected = variants.filter((variant) => variant.optionValues[optionIndex]).length;
    const message =
      affected > 0
        ? `Remover a opção "${option.name || "sem nome"}" também excluirá ${affected} variante(s). Deseja continuar?`
        : `Remover a opção "${option.name || "sem nome"}"?`;
    if (!window.confirm(message)) return;

    const nextOptions = options.filter((_, index) => index !== optionIndex);
    applyOptions(
      nextOptions.map((opt, index) => ({ ...opt, position: index })),
      [],
    );
    setCollapsed((current) => current.filter((_, index) => index !== optionIndex));
  }

  function renameOption(optionIndex: number, name: string) {
    const trimmed = name.trim();
    const duplicate = options.some(
      (option, index) =>
        index !== optionIndex && option.name.trim().toLowerCase() === trimmed.toLowerCase(),
    );
    if (duplicate && trimmed) {
      toast.error("Já existe uma opção com esse nome.");
      return;
    }
    const nextOptions = options.map((option, index) =>
      index === optionIndex ? { ...option, name } : option,
    );
    applyOptions(nextOptions);
  }

  function addValue(optionIndex: number, value: string) {
    const trimmed = value.trim();
    const option = options[optionIndex];
    if (!option) return;
    if (!option.name.trim()) {
      toast.error("Dê um nome à opção antes de adicionar valores.");
      return;
    }
    if (!trimmed) {
      toast.error("Digite um valor.");
      return;
    }
    if (option.values.some((item) => item.trim().toLowerCase() === trimmed.toLowerCase())) {
      toast.error(`O valor "${trimmed}" já existe nesta opção.`);
      return;
    }
    const nextOptions = options.map((opt, index) =>
      index === optionIndex ? { ...opt, values: [...opt.values, trimmed] } : opt,
    );
    applyOptions(nextOptions);
  }

  function renameValue(optionIndex: number, valueIndex: number, value: string) {
    const trimmed = value.trim();
    const option = options[optionIndex];
    if (!option) return;
    if (option.values.some((item, index) => index !== valueIndex && item === trimmed) && trimmed) {
      toast.error(`O valor "${trimmed}" já existe nesta opção.`);
      return;
    }
    const nextOptions = options.map((opt, index) =>
      index === optionIndex
        ? {
            ...opt,
            values: opt.values.map((item, i) => (i === valueIndex ? trimmed : item)),
          }
        : opt,
    );
    applyOptions(nextOptions);
  }

  function removeValue(optionIndex: number, valueIndex: number) {
    const option = options[optionIndex];
    if (!option) return;
    const removed = option.values[valueIndex];
    const affected = variants.filter(
      (variant) => variant.optionValues[optionIndex] === removed,
    ).length;
    const message =
      affected > 0
        ? `Remover o valor "${removed}" também excluirá ${affected} variante(s). Deseja continuar?`
        : `Remover o valor "${removed}"?`;
    if (!window.confirm(message)) return;

    const nextOptions = options.map((opt, index) =>
      index === optionIndex
        ? { ...opt, values: opt.values.filter((_, i) => i !== valueIndex) }
        : opt,
    );
    applyOptions(nextOptions);
  }

  function toggleOptionCollapse(optionIndex: number) {
    setCollapsed((current) =>
      current.map((collapsedValue, index) =>
        index === optionIndex ? !collapsedValue : collapsedValue,
      ),
    );
  }

  function newValueInput(optionIndex: number, optionName: string) {
    const newValue = window.prompt(`Novo valor para "${optionName}":`);
    if (newValue == null) return;
    addValue(optionIndex, newValue);
  }

  const allSelected = variants.length > 0 && selectedIndices.size === variants.length;

  function toggleAll() {
    setSelectedIndices(allSelected ? new Set() : new Set(variants.map((_, index) => index)));
  }

  function toggleSelected(index: number) {
    setSelectedIndices((current) => {
      const next = new Set(current);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }

  function applyBulk(fn: (variant: VariantInput) => Partial<VariantInput>) {
    setVariants((current) =>
      current.map((variant, index) =>
        selectedIndices.has(index) ? { ...variant, ...fn(variant) } : variant,
      ),
    );
  }

  function deleteSelected() {
    if (!window.confirm(`Excluir ${selectedIndices.size} variante(s) selecionada(s)?`)) return;
    setVariants((current) =>
      current
        .filter((_, index) => !selectedIndices.has(index))
        .map((v, i) => ({ ...v, position: i })),
    );
    setSelectedIndices(new Set());
  }

  const totalStock = variants
    .filter((variant) => variant.isActive)
    .reduce((sum, variant) => sum + variant.stock, 0);
  const lowStockCount = variants.filter(
    (variant) => variant.isActive && variant.stock > 0 && variant.stock <= 5,
  ).length;
  const editing = editingIndex != null ? variants[editingIndex] : null;
  const combinationCount = options.reduce(
    (total, option) =>
      total === 0 || option.values.length === 0 ? 0 : total * option.values.length,
    options.length ? 1 : 0,
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between rounded-xl border border-zinc-200 bg-white p-4">
        <div className="flex items-start gap-3">
          <Boxes className="mt-0.5 h-5 w-5 text-[#bd7d4e]" />
          <div>
            <p className="font-medium text-zinc-900">Variantes</p>
            <p className="text-sm text-zinc-500">
              Crie opções como COR, TAMANHO ou MODELO e configure cada combinação.
            </p>
          </div>
        </div>
        <Button
          type="button"
          variant={enabled ? "default" : "outline"}
          onClick={() => {
            if (
              !enabled &&
              !options.length &&
              !window.confirm("Ativar variantes para este produto?")
            ) {
              return;
            }
            setEnabled((current) => !current);
          }}
        >
          {enabled ? "Desativar variantes" : "Ativar variantes"}
        </Button>
      </div>

      {!enabled ? (
        <p className="text-sm text-zinc-500">
          Produto vendido sem variações. Desative esta opção para produtos com apenas um preço e
          estoque únicos.
        </p>
      ) : (
        <>
          <div className="grid gap-3 md:grid-cols-3">
            {options.map((option, optionIndex) => (
              <div
                key={`option-card-${optionIndex}`}
                className="rounded-xl border border-zinc-200 bg-white p-4"
              >
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => toggleOptionCollapse(optionIndex)}
                    className="rounded-md p-1 text-zinc-400 hover:text-zinc-700"
                  >
                    {collapsed[optionIndex] ? (
                      <ChevronRight className="h-4 w-4" />
                    ) : (
                      <ChevronDown className="h-4 w-4" />
                    )}
                  </button>
                  <Input
                    value={option.name}
                    onChange={(event) => renameOption(optionIndex, event.target.value)}
                    placeholder="Nome da opção (ex.: COR)"
                    className="h-8 flex-1 border-zinc-200"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-8 w-8 p-0 text-zinc-400 hover:text-red-600"
                    onClick={() => removeOption(optionIndex)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
                <p className="mt-2 px-2 text-xs text-zinc-400">
                  {option.values.length} valor(es) · {variants.length} variante(s) geradas
                </p>
                {!collapsed[optionIndex] && (
                  <div className="mt-3 space-y-2">
                    {option.values.length === 0 && (
                      <p className="rounded-lg border border-dashed border-zinc-200 p-3 text-center text-xs text-zinc-400">
                        {option.name.trim()
                          ? "Adicione os valores desta opção abaixo."
                          : "Dê um nome à opção para habilitar os valores."}
                      </p>
                    )}
                    {option.values.map((value, valueIndex) => (
                      <div
                        key={`value-${optionIndex}-${valueIndex}`}
                        className="flex items-center gap-1"
                      >
                        <Input
                          value={value}
                          onChange={(event) =>
                            renameValue(optionIndex, valueIndex, event.target.value)
                          }
                          className="h-8 flex-1 border-zinc-200"
                          disabled={!option.name.trim()}
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-8 w-8 p-0 text-zinc-400 hover:text-red-600"
                          disabled={!option.name.trim()}
                          onClick={() => removeValue(optionIndex, valueIndex)}
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                    ))}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="w-full border-dashed border-zinc-300 text-zinc-500"
                      disabled={!option.name.trim()}
                      onClick={() => newValueInput(optionIndex, option.name || "opção")}
                    >
                      <Plus className="h-4 w-4" /> Adicionar valor
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={addOption}>
              <Plus className="h-4 w-4" /> Adicionar opção
            </Button>
            {options.length === 0 && (
              <span className="self-center text-sm text-zinc-400">
                Comece adicionando uma opção, como COR ou TAMANHO.
              </span>
            )}
          </div>

          {combinationCount > 1000 && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              Esta configuração irá gerar {combinationCount.toLocaleString("pt-BR")} variantes.
            </p>
          )}

          {variants.length === 0 ? (
            <p className="rounded-xl border border-dashed border-zinc-300 bg-zinc-50 p-6 text-center text-sm text-zinc-500">
              As combinações geradas aparecerão aqui.
            </p>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-3 text-sm text-zinc-600">
                <span className="font-medium text-zinc-800">{variants.length} variante(s)</span>
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                  Estoque total: {totalStock} disponíveis
                </span>
                {lowStockCount > 0 && (
                  <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">
                    {lowStockCount} com estoque baixo
                  </span>
                )}
              </div>

              {selectedIndices.size > 0 && (
                <div className="flex flex-wrap items-center gap-2 rounded-xl bg-[#bd7d4e]/10 px-3 py-2">
                  <span className="text-sm font-medium text-[#bd7d4e]">
                    {selectedIndices.size} selecionada(s)
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 bg-white"
                    onClick={() => setBulkMode("price")}
                  >
                    <Pencil className="h-3.5 w-3.5" /> Editar preço
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 bg-white"
                    onClick={() => setBulkMode("stock")}
                  >
                    <Pencil className="h-3.5 w-3.5" /> Editar estoque
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 bg-white"
                    onClick={() => applyBulk(() => ({ isActive: true }))}
                  >
                    Ativar
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 bg-white"
                    onClick={() => applyBulk(() => ({ isActive: false }))}
                  >
                    Desativar
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    className="h-8"
                    onClick={deleteSelected}
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Excluir
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-8 text-zinc-500"
                    onClick={() => setSelectedIndices(new Set())}
                  >
                    Limpar
                  </Button>
                </div>
              )}

              <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white">
                <table className="min-w-full divide-y divide-zinc-200 text-sm">
                  <thead>
                    <tr className="bg-zinc-50 text-left text-xs uppercase tracking-wide text-zinc-400">
                      <th className="px-3 py-2.5">
                        <Checkbox
                          checked={allSelected}
                          onCheckedChange={toggleAll}
                          aria-label="Selecionar todas as variantes"
                        />
                      </th>
                      <th className="px-3 py-2.5 font-medium">Variante</th>
                      <th className="px-3 py-2.5 font-medium">Preço</th>
                      <th className="px-3 py-2.5 font-medium">Estoque</th>
                      <th className="px-3 py-2.5 font-medium">SKU</th>
                      <th className="px-3 py-2.5 font-medium">Status</th>
                      <th className="px-3 py-2.5 text-right font-medium">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {variants.map((variant, index) => (
                      <tr key={variant.title || index} className="hover:bg-zinc-50/60">
                        <td className="px-3 py-2.5">
                          <Checkbox
                            checked={selectedIndices.has(index)}
                            onCheckedChange={() => toggleSelected(index)}
                            aria-label={`Selecionar ${variant.title}`}
                          />
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2">
                            <div className="h-9 w-9 shrink-0 overflow-hidden rounded-lg bg-zinc-100">
                              {variant.imageUrl ? (
                                <img
                                  src={resolveProductImageUrl(variant.imageUrl)}
                                  alt={variant.title}
                                  className="h-full w-full bg-white object-contain"
                                  loading="lazy"
                                  decoding="async"
                                />
                              ) : null}
                            </div>
                            <div>
                              <p className="font-medium text-zinc-800">{variant.title}</p>
                              {variant.sku ? (
                                <p className="text-xs text-zinc-400">{variant.sku}</p>
                              ) : null}
                            </div>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5">
                          {variant.price != null ? (
                            <span className="font-medium text-zinc-800">
                              {formatCurrency(variant.price)}
                              {variant.compareAtPrice != null ? (
                                <span className="ml-1 text-xs text-zinc-400 line-through">
                                  {formatCurrency(variant.compareAtPrice)}
                                </span>
                              ) : null}
                            </span>
                          ) : (
                            <>
                              <span className="text-zinc-400">Padrão</span>
                              <span className="ml-1 text-xs text-zinc-400">
                                ({formatCurrency(productPrice)})
                              </span>
                            </>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5">
                          <span
                            className={cn(
                              "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium",
                              variant.stock <= 0
                                ? "bg-zinc-100 text-zinc-400"
                                : variant.stock <= 5
                                  ? "bg-amber-50 text-amber-700"
                                  : "bg-emerald-50 text-emerald-700",
                            )}
                          >
                            {variant.stock <= 0 ? "Esgotado" : variant.stock}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 font-mono text-xs text-zinc-500">
                          {variant.sku || "—"}
                        </td>
                        <td className="px-3 py-2.5">
                          <button
                            type="button"
                            onClick={() => updateVariant(index, { isActive: !variant.isActive })}
                            className={cn(
                              "rounded-full px-2 py-0.5 text-xs font-medium",
                              variant.isActive
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-zinc-100 text-zinc-400",
                            )}
                          >
                            {variant.isActive ? "Ativa" : "Inativa"}
                          </button>
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-8 w-8 p-0 text-zinc-400 hover:text-[#bd7d4e]"
                            onClick={() => setEditingIndex(index)}
                            aria-label={`Editar ${variant.title}`}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      <BulkValueDialog
        mode={bulkMode}
        value={bulkValue}
        setValue={setBulkValue}
        onCancel={() => {
          setBulkMode(null);
          setBulkValue("");
        }}
        onConfirm={(parsed) => {
          if (bulkMode === "price") {
            applyBulk(() => ({ price: parsed }));
            toast.success("Preço atualizado nas variantes selecionadas.");
          } else if (bulkMode === "stock") {
            applyBulk(() => ({ stock: parsed }));
            toast.success("Estoque atualizado nas variantes selecionadas.");
          }
          setBulkMode(null);
          setBulkValue("");
        }}
      />

      {editing ? (
        <VariantEditDialog
          variant={editing}
          gallery={gallery}
          productName={productName}
          onSave={(patch) => {
            updateVariant(editingIndex!, patch);
            setEditingIndex(null);
          }}
          onClose={() => setEditingIndex(null)}
        />
      ) : null}
    </div>
  );
}

function VariantEditDialog({
  variant,
  gallery,
  productName,
  onSave,
  onClose,
}: {
  variant: VariantInput;
  gallery: string[];
  productName: string;
  onSave: (patch: Partial<VariantInput>) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(variant);
  const [imageInput, setImageInput] = useState("");

  function setField(patch: Partial<VariantInput>) {
    setDraft((current) => ({ ...current, ...patch }));
  }

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-lg">
        <DialogTitle className="text-lg">{productName}</DialogTitle>
        <p className="text-xs text-zinc-400">{draft.title}</p>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Imagem da variante</Label>
            <div className="flex items-start justify-between gap-3">
              {draft.imageUrl ? (
                <div className="h-20 w-20 shrink-0 overflow-hidden rounded-lg border border-zinc-200">
                  <img
                    src={resolveProductImageUrl(draft.imageUrl)}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full bg-white object-contain"
                  />
                </div>
              ) : (
                <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-lg border border-dashed border-zinc-300 bg-zinc-50 text-zinc-300">
                  <ImagePlus className="h-6 w-6" />
                </div>
              )}
              <div className="flex-1 space-y-2">
                {gallery.length > 0 ? (
                  <div className="grid grid-cols-5 gap-2">
                    {gallery.map((image, index) => (
                      <button
                        type="button"
                        key={image || index}
                        onClick={() => {
                          setField({ imageUrl: image });
                          setImageInput("");
                        }}
                        className={cn(
                          "aspect-square overflow-hidden rounded-md border bg-zinc-100",
                          draft.imageUrl === image
                            ? "border-[#bd7d4e] ring-2 ring-[#bd7d4e]/30"
                            : "border-zinc-200",
                        )}
                      >
                        <img
                          src={resolveProductImageUrl(image)}
                          alt=""
                          className="h-full w-full bg-white object-contain"
                          loading="lazy"
                          decoding="async"
                        />
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-zinc-400">Nenhuma imagem na galeria do produto.</p>
                )}
                <div className="flex items-center gap-2">
                  <Input
                    value={imageInput}
                    onChange={(event) => setImageInput(event.target.value)}
                    placeholder="ou cole um link de imagem (URL)"
                    className="h-8 border-zinc-200"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8"
                    onClick={() => {
                      const url = imageInput.trim();
                      if (!isPlausibleImageUrl(url)) {
                        toast.error(
                          "URL inválida. Use um link https:// com extensão de imagem ou query string.",
                        );
                        return;
                      }
                      setField({ imageUrl: url });
                      setImageInput("");
                    }}
                  >
                    Adicionar
                  </Button>
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Preço (R$)</Label>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={draft.price ?? ""}
                placeholder="Usar preço do produto"
                onChange={(event) =>
                  setField({ price: event.target.value ? Number(event.target.value) : null })
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label>Preço anterior / De (R$)</Label>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={draft.compareAtPrice ?? ""}
                placeholder="Opcional"
                onChange={(event) =>
                  setField({
                    compareAtPrice: event.target.value ? Number(event.target.value) : null,
                  })
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label>Custo (R$)</Label>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={draft.cost ?? ""}
                placeholder="Opcional"
                onChange={(event) =>
                  setField({ cost: event.target.value ? Number(event.target.value) : null })
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label>Estoque</Label>
              <Input
                type="number"
                min="0"
                step="1"
                value={draft.stock}
                onChange={(event) =>
                  setField({ stock: Math.max(0, Math.floor(Number(event.target.value) || 0)) })
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label>SKU</Label>
              <Input
                value={draft.sku}
                placeholder="Ex.: FL-ROS-001"
                onChange={(event) => setField({ sku: event.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Código de barras</Label>
              <Input
                value={draft.barcode}
                placeholder="Opcional"
                onChange={(event) => setField({ barcode: event.target.value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label>Peso (kg)</Label>
                <Input
                  type="number"
                  min="0"
                  step="0.001"
                  value={draft.weight ?? ""}
                  placeholder="—"
                  onChange={(event) =>
                    setField({ weight: event.target.value ? Number(event.target.value) : null })
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label>Tamanho (cm)</Label>
                <Input
                  type="number"
                  min="0"
                  step="0.1"
                  value={draft.length ?? ""}
                  placeholder="Compr."
                  onChange={(event) =>
                    setField({ length: event.target.value ? Number(event.target.value) : null })
                  }
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label>Largura (cm)</Label>
                <Input
                  type="number"
                  min="0"
                  step="0.1"
                  value={draft.width ?? ""}
                  placeholder="—"
                  onChange={(event) =>
                    setField({ width: event.target.value ? Number(event.target.value) : null })
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label>Altura (cm)</Label>
                <Input
                  type="number"
                  min="0"
                  step="0.1"
                  value={draft.height ?? ""}
                  placeholder="—"
                  onChange={(event) =>
                    setField({ height: event.target.value ? Number(event.target.value) : null })
                  }
                />
              </div>
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm text-zinc-700">
            <Checkbox
              checked={draft.isActive}
              onCheckedChange={(checked) => setField({ isActive: !!checked })}
            />
            Variante ativa (disponível para venda)
          </label>

          <div className="flex justify-end gap-2 border-t border-zinc-100 pt-4">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={async () => {
                if (isNaN(draft.stock) || draft.stock < 0) {
                  toast.error("O estoque deve ser um número válido.");
                  return;
                }
                onSave(draft);
              }}
            >
              Salvar variante
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function BulkValueDialog({
  mode,
  value,
  setValue,
  onCancel,
  onConfirm,
}: {
  mode: "price" | "stock" | null;
  value: string;
  setValue: (value: string) => void;
  onCancel: () => void;
  onConfirm: (parsed: number) => void;
}) {
  if (!mode) return null;
  return (
    <Dialog open onOpenChange={onCancel}>
      <DialogContent className="max-w-sm">
        <DialogTitle className="text-lg">
          {mode === "price" ? "Editar preço" : "Editar estoque"}
        </DialogTitle>
        <p className="text-sm text-zinc-500">
          Defina um novo {mode === "price" ? "preço (R$)" : "estoque"} para as variantes
          selecionadas. As demais variáveis não são alteradas.
        </p>
        <div className="space-y-2">
          <Label>{mode === "price" ? "Novo preço (R$)" : "Novo estoque"}</Label>
          <Input
            type="number"
            min="0"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            placeholder={mode === "price" ? "Ex.: 39.90" : "Ex.: 15"}
            autoFocus
          />
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancelar
          </Button>
          <Button
            type="button"
            onClick={() => {
              const parsed =
                mode === "price" ? Number(value) : Math.max(0, Math.floor(Number(value)));
              if (!Number.isFinite(parsed) || parsed < 0) {
                toast.error("Digite um valor válido.");
                return;
              }
              onConfirm(parsed);
            }}
          >
            Aplicar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
