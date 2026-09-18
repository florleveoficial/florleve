import { useEffect, useRef, useState } from "react";
import {
  GripVertical,
  ImagePlus,
  MoreHorizontal,
  Eye,
  Star,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Link,
  Upload,
  Loader2,
  ImageOff,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@florleve/shared/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@florleve/shared/components/ui/dialog";
import { Input } from "@florleve/shared/components/ui/input";
import {
  fileToDataUrl,
  resolveProductImageUrl,
} from "@florleve/shared/lib/catalog-db";
import { cn } from "@florleve/shared/lib/utils";

export type MediaItem = {
  id: string | null;
  uid: string;
  /** Caminho ou data URL que será salvo no banco (nunca é URL pública resolvida). */
  url: string;
  file?: File;
  isPrimary: boolean;
  sortOrder: number;
  loading?: boolean;
  /** Caminho original no banco (para detectar substituição ao salvar). */
  storagePath?: string | null;
};

function makeUid(): string {
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
  let id = "";
  for (let i = 0; i < 10; i++) {
    id += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return `${Date.now().toString(36)}-${id}`;
}

export function makeMediaUid(): string {
  return makeUid();
}

type MediaGalleryProps = {
  items: MediaItem[];
  onChange: (items: MediaItem[]) => void;
  /**
   * "featured" (padrão): primeira foto em destaque 2x2.
   * "uniform": todos os cards com o mesmo tamanho (usado no Editar produto).
   */
  layout?: "featured" | "uniform";
};

const ACCEPTED_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
  "image/svg+xml",
];
const ACCEPTED_EXTENSIONS = ["jpg", "jpeg", "png", "webp", "gif", "avif", "svg"];

function isPlausibleImageUrl(url: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    const extensionMatch = parsed.pathname.match(/\.([a-z0-9]+)$/i);
    if (!extensionMatch) return parsed.search.length > 0;
    const ext = extensionMatch[1]?.toLowerCase() ?? "";
    return ext ? ACCEPTED_EXTENSIONS.includes(ext) : false;
  } catch {
    return false;
  }
}

function fileToObjectUrl(file: File): string {
  return URL.createObjectURL(file);
}

/**
 * Resolve a URL de renderização de um item da galeria sem alterar o valor
 * armazenado em `item.url` (que pode ser um path do Supabase Storage).
 * Blobs locais (placeholder de upload) são mantidos para visualização até a
 * conversão para data URL finalizar.
 */
function mediaDisplaySrc(url: string): string {
  if (url.startsWith("blob:") || url.startsWith("data:")) return url;
  return resolveProductImageUrl(url);
}

export default function MediaGallery({ items, onChange, layout = "featured" }: MediaGalleryProps) {
  const uniform = layout === "uniform";
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const [menuIndex, setMenuIndex] = useState<number | null>(null);
  const [addMode, setAddMode] = useState<"upload" | "url" | null>(null);
  const [urlInput, setUrlInput] = useState("");
  const [replaceIndex, setReplaceIndex] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const dragIndexRef = useRef<number | null>(null);
  const itemsRef = useRef(items);
  const objectUrlsRef = useRef(new Set<string>());
  itemsRef.current = items;

  useEffect(
    () => () => {
      objectUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      objectUrlsRef.current.clear();
    },
    [],
  );

  function closeMenu() {
    setMenuIndex(null);
  }

  function emit(next: MediaItem[]) {
    const normalized = next.map((item, i) => ({ ...item, sortOrder: i, isPrimary: i === 0 }));
    itemsRef.current = normalized;
    onChange(normalized);
  }

  function handleUploadFiles(files: FileList | null) {
    const selected = Array.from(files ?? []).filter((f) => {
      if (!ACCEPTED_TYPES.includes(f.type)) {
        toast.error(`Formato não suportado: ${f.name}`);
        return false;
      }
      return true;
    });
    if (!selected.length) return;

    const placeholders: MediaItem[] = selected.map((file) => {
      const url = fileToObjectUrl(file);
      objectUrlsRef.current.add(url);
      return {
        id: null,
        uid: makeUid(),
        url,
        file,
        isPrimary: false,
        sortOrder: items.length,
        loading: true,
      };
    });

    emit([...items, ...placeholders]);

    toast.success(`${selected.length} imagem(ns) adicionada(s).`);

    void (async () => {
      const converted = await Promise.all(
        placeholders.map(async (item): Promise<MediaItem | null> => {
          try {
            if (!item.file) return null;
            const dataUrl = await fileToDataUrl(item.file);
            if (!dataUrl || dataUrl.startsWith("blob:")) return null;
            const result: MediaItem = { ...item, url: dataUrl, loading: false };
            delete result.file;
            return result;
          } catch {
            return null;
          }
        }),
      );
      const convertedByUid = new Map(
        converted.filter((item): item is MediaItem => item != null).map((item) => [item.uid, item]),
      );
      const placeholderUids = new Set(placeholders.map((item) => item.uid));
      emit(
        itemsRef.current.flatMap((item) => {
          if (!placeholderUids.has(item.uid)) return [item];
          const replacement = convertedByUid.get(item.uid);
          return replacement ? [replacement] : [];
        }),
      );
      placeholders.forEach((item) => {
        URL.revokeObjectURL(item.url);
        objectUrlsRef.current.delete(item.url);
      });
      if (convertedByUid.size !== placeholders.length) {
        toast.error("Uma ou mais imagens não puderam ser processadas.");
      }
    })();
  }

  function handleAddUrl() {
    const url = urlInput.trim();
    if (!isPlausibleImageUrl(url)) {
      toast.error("URL inválida. Use um link https:// com extensão de imagem ou query string.");
      return;
    }
    const newItem: MediaItem = {
      id: null,
      uid: makeUid(),
      url,
      isPrimary: false,
      sortOrder: items.length,
      loading: false,
    };
    emit([...items, newItem]);
    setUrlInput("");
    setAddMode(null);
  }

  function removeItem(index: number) {
    const removed = items[index];
    if (removed?.url.startsWith("blob:")) {
      URL.revokeObjectURL(removed.url);
      objectUrlsRef.current.delete(removed.url);
    }
    const next = items.filter((_, i) => i !== index);
    emit(next);
    closeMenu();
    if (previewIndex === index) setPreviewIndex(null);
    else if (previewIndex != null && previewIndex > index) setPreviewIndex(previewIndex - 1);
  }

  function setAsPrimary(index: number) {
    if (index === 0) return;
    const next = [...items];
    const [moved] = next.splice(index, 1);
    if (!moved) return;
    next.unshift(moved);
    emit(next);
    closeMenu();
  }

  function moveItem(from: number, direction: -1 | 1) {
    const to = from + direction;
    if (to < 0 || to >= items.length) return;
    const next = [...items];
    const [moved] = next.splice(from, 1);
    if (!moved) return;
    next.splice(to, 0, moved);
    emit(next);
    closeMenu();
  }

  async function replaceItemAt(index: number, file: File) {
    if (!ACCEPTED_TYPES.includes(file.type)) {
      toast.error(`Formato não suportado: ${file.name}`);
      return;
    }
    const current = items[index];
    if (!current) return;
    try {
      const dataUrl = await fileToDataUrl(file);
      if (!dataUrl || dataUrl.startsWith("blob:")) {
        toast.error("Não foi possível processar a imagem.");
        return;
      }
      const next = items.map((item, i) => {
        if (i !== index) return item;
        const { file: _file, ...rest } = item;
        return { ...rest, url: dataUrl, loading: false, storagePath: item.url };
      });
      emit(next);
      toast.success("Imagem substituída.");
    } catch {
      toast.error("Não foi possível processar a nova imagem.");
    }
    closeMenu();
  }

  function handleDragStart(index: number, e: React.DragEvent) {
    dragIndexRef.current = index;
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", String(index));
  }

  function handleDragOver(index: number, e: React.DragEvent) {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
  }

  function handleDrop(toIndex: number, e: React.DragEvent) {
    e.preventDefault();
    const fromIndex = dragIndexRef.current;
    dragIndexRef.current = null;
    if (fromIndex == null || fromIndex === toIndex) return;
    const next = [...items];
    const [moved] = next.splice(fromIndex, 1);
    if (!moved) return;
    next.splice(toIndex, 0, moved);
    emit(next);
  }

  const previewSrc = previewIndex != null ? mediaDisplaySrc(items[previewIndex]?.url ?? "") : null;

  return (
    <div className="space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          handleUploadFiles(e.target.files);
          if (fileInputRef.current) fileInputRef.current.value = "";
        }}
      />
      <input
        ref={replaceInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0] ?? null;
          if (file && replaceIndex != null) {
            void replaceItemAt(replaceIndex, file);
          }
          if (replaceInputRef.current) replaceInputRef.current.value = "";
          setReplaceIndex(null);
        }}
      />

      {items.length === 0 ? (
        <div
          className="rounded-2xl border-2 border-dashed border-[#D1C2E6] bg-[#FAF8FC] p-8 text-center"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            handleUploadFiles(e.dataTransfer.files);
          }}
        >
          <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-[#F3E8FF] text-[#6D28D9]">
            <ImagePlus className="size-6" />
          </div>
          <p className="mt-4 text-sm font-medium text-[#1D1921]">Nenhuma mídia adicionada</p>
          <p className="mt-1 text-xs text-[#6D7280]">
            Arraste imagens aqui ou clique em um botão abaixo.
          </p>
          <div className="mt-4 flex justify-center gap-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="rounded-full"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="mr-1.5 size-3.5" /> Upload do computador
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="rounded-full"
              onClick={() => setAddMode("url")}
            >
              <Link className="mr-1.5 size-3.5" /> Adicionar por URL
            </Button>
          </div>
        </div>
      ) : (
        <>
          <div
            className={
              uniform
                ? "grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3"
                : "grid grid-cols-3 gap-3 sm:grid-cols-4"
            }
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => e.preventDefault()}
          >
            {items.map((item, index) => {
              const isPrimary = index === 0;
              return (
                <div
                  key={item.uid}
                  className={cn(
                    "group relative min-w-0 overflow-hidden rounded-xl border border-[#E9E1F1] bg-[#FAF8FC] transition-shadow hover:shadow-md",
                    uniform
                      ? "aspect-square w-full"
                      : isPrimary
                        ? "col-span-2 row-span-2 sm:col-span-2 sm:row-span-2"
                        : "",
                  )}
                  draggable
                  onDragStart={(e) => handleDragStart(index, e)}
                  onDragOver={(e) => handleDragOver(index, e)}
                  onDrop={(e) => handleDrop(index, e)}
                >
                  <MediaThumbnail
                    src={mediaDisplaySrc(item.url)}
                    alt={`Mídia ${index + 1}`}
                    isPrimary={isPrimary}
                    uniform={uniform}
                  />

                  {isPrimary && (
                    <span className="absolute left-2 top-2 rounded-full bg-[#6D28D9] px-2 py-0.5 text-[10px] font-semibold text-white">
                      Principal
                    </span>
                  )}

                  <div className="absolute inset-0 flex items-start justify-between bg-gradient-to-b from-black/30 via-transparent to-transparent opacity-0 transition-opacity group-hover:opacity-100">
                    <div className="cursor-grab p-1.5 text-white/80 active:cursor-grabbing">
                      <GripVertical className="size-4" />
                    </div>
                    <div className="relative p-1.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setMenuIndex(menuIndex === index ? null : index);
                        }}
                        className="grid size-7 place-items-center rounded-full bg-black/50 text-white transition-colors hover:bg-black/70"
                      >
                        <MoreHorizontal className="size-4" />
                      </button>
                      {menuIndex === index && (
                        <div className="absolute right-0 top-8 z-20 w-52 rounded-xl border border-[#E9E1F1] bg-white p-1 shadow-lg">
                          <button
                            type="button"
                            onClick={() => {
                              setPreviewIndex(index);
                              closeMenu();
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-[#1D1921] hover:bg-[#FAF8FC]"
                          >
                            <Eye className="size-4 text-[#6D7280]" /> Visualizar
                          </button>
                          {!isPrimary && (
                            <button
                              type="button"
                              onClick={() => setAsPrimary(index)}
                              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-[#1D1921] hover:bg-[#FAF8FC]"
                            >
                              <Star className="size-4 text-[#6D7280]" /> Definir como principal
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setReplaceIndex(index);
                              replaceInputRef.current?.click();
                              closeMenu();
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-[#1D1921] hover:bg-[#FAF8FC]"
                          >
                            <RefreshCw className="size-4 text-[#6D7280]" /> Substituir
                          </button>
                          {index > 0 && (
                            <button
                              type="button"
                              onClick={() => moveItem(index, -1)}
                              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-[#1D1921] hover:bg-[#FAF8FC]"
                            >
                              <ChevronLeft className="size-4 text-[#6D7280]" /> Mover para esquerda
                            </button>
                          )}
                          {index < items.length - 1 && (
                            <button
                              type="button"
                              onClick={() => moveItem(index, 1)}
                              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-[#1D1921] hover:bg-[#FAF8FC]"
                            >
                              <ChevronRight className="size-4 text-[#6D7280]" /> Mover para direita
                            </button>
                          )}
                          <div className="my-1 border-t border-[#E9E1F1]" />
                          <button
                            type="button"
                            onClick={() => removeItem(index)}
                            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="size-4" /> Excluir
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}

            <button
              type="button"
              onClick={() => setAddMode("upload")}
              className="flex aspect-square w-full min-w-0 flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-[#D1C2E6] bg-[#FAF8FC] p-2 text-center text-[#6D28D9] transition-colors hover:border-[#6D28D9] hover:bg-[#F3E8FF]"
            >
              <ImagePlus className="size-6 shrink-0" />
              {uniform && (
                <>
                  <span className="text-xs font-semibold leading-tight">Adicionar foto</span>
                  <span className="text-[10px] leading-tight text-[#6D7280]">
                    JPG, PNG, WebP, GIF, AVIF, SVG
                  </span>
                </>
              )}
            </button>
          </div>

          <p className="text-xs text-[#6D7280]">
            A primeira foto será a imagem principal da vitrine. Arraste para reordenar.
          </p>
        </>
      )}

      {addMode === "upload" && (
        <Dialog open onOpenChange={() => setAddMode(null)}>
          <DialogContent className="max-w-md">
            <DialogTitle>Adicionar mídia</DialogTitle>
            <div className="space-y-4">
              <div
                className="rounded-xl border-2 border-dashed border-[#D1C2E6] bg-[#FAF8FC] p-8 text-center"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  handleUploadFiles(e.dataTransfer.files);
                  setAddMode(null);
                }}
              >
                <Upload className="mx-auto size-8 text-[#6D28D9]" />
                <p className="mt-3 text-sm text-[#4B4656]">
                  Arraste imagens aqui ou clique no botão abaixo.
                </p>
                <p className="mt-1 text-xs text-[#6D7280]">JPG, PNG, WebP, GIF, AVIF, SVG</p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-4 rounded-full"
                  onClick={() => {
                    fileInputRef.current?.click();
                    setAddMode(null);
                  }}
                >
                  <Upload className="mr-1.5 size-3.5" /> Selecionar arquivos
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {addMode === "url" && (
        <Dialog open onOpenChange={() => setAddMode(null)}>
          <DialogContent className="max-w-md">
            <DialogTitle>Adicionar por URL</DialogTitle>
            <div className="space-y-3">
              <Input
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://exemplo.com/imagem.jpg"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleAddUrl();
                }}
              />
              <p className="text-xs text-[#6D7280]">
                Cole o link direto de uma imagem. Aceita JPG, PNG, WebP, GIF, AVIF, SVG.
              </p>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setAddMode(null)}>
                  Cancelar
                </Button>
                <Button type="button" onClick={handleAddUrl}>
                  Adicionar
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {previewSrc && (
        <Dialog open onOpenChange={() => setPreviewIndex(null)}>
          <DialogContent className="max-w-3xl p-0">
            <DialogTitle className="sr-only">Pré-visualização</DialogTitle>
            <div className="relative">
              <img
                src={previewSrc}
                alt="Pré-visualização"
                decoding="async"
                className="w-full rounded-lg object-contain"
                style={{ maxHeight: "70vh" }}
              />
              {previewIndex != null && previewIndex > 0 && (
                <button
                  type="button"
                  onClick={() => setPreviewIndex(previewIndex - 1)}
                  className="absolute left-2 top-1/2 -translate-y-1/2 grid size-9 place-items-center rounded-full bg-black/50 text-white transition-colors hover:bg-black/70"
                >
                  <ChevronLeft className="size-5" />
                </button>
              )}
              {previewIndex != null && previewIndex < items.length - 1 && (
                <button
                  type="button"
                  onClick={() => setPreviewIndex(previewIndex + 1)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 grid size-9 place-items-center rounded-full bg-black/50 text-white transition-colors hover:bg-black/70"
                >
                  <ChevronRight className="size-5" />
                </button>
              )}
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

function MediaThumbnail({
  src,
  alt,
  isPrimary,
  uniform = false,
}: {
  src: string;
  alt: string;
  isPrimary: boolean;
  uniform?: boolean;
}) {
  const [status, setStatus] = useState<"loading" | "loaded" | "error">("loading");
  const imgRef = useRef<HTMLImageElement>(null);
  // No modo uniform todos os cards (incl. principal) usam a mesma proporção.
  const featured = isPrimary && !uniform;

  return (
    <div className="relative h-full w-full">
      {status === "loading" && (
        <div
          className={cn(
            "absolute inset-0 z-10 grid place-items-center bg-black/30",
            featured ? "min-h-full" : "aspect-square",
          )}
        >
          <Loader2 className="size-6 animate-spin text-white" />
        </div>
      )}

      {status === "error" && (
        <div
          className={cn(
            "absolute inset-0 z-10 grid place-items-center bg-[#FAF8FC]",
            featured ? "min-h-full" : "aspect-square",
          )}
        >
          <ImageOff className="size-5 text-[#6D7280]" />
        </div>
      )}

      <img
        ref={(node) => {
          if (node && node.complete && status === "loading") {
            setStatus(node.naturalWidth > 0 ? "loaded" : "error");
          }
          imgRef.current = node;
        }}
        src={src}
        alt={alt}
        className={cn(
          "h-full w-full bg-white object-contain",
          featured ? "sm:aspect-auto" : "aspect-square",
        )}
        loading="lazy"
        decoding="async"
        onLoad={() => setStatus("loaded")}
        onError={() => setStatus("error")}
      />
    </div>
  );
}