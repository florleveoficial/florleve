import { useState } from "react";
import { ChevronDown, Pencil, RefreshCcw, Search } from "lucide-react";

import { Input } from "@florleve/shared/components/ui/input";
import { Label } from "@florleve/shared/components/ui/label";
import { cn } from "@florleve/shared/lib/utils";
import {
  DESCRIPTION_LIMIT,
  SITE_URL,
  TITLE_LIMIT,
  generateSeoDescription,
  generateSeoTitle,
} from "@florleve/shared/lib/seo";

type SeoSectionProps = {
  name: string;
  description: string;
  slug: string;
  seoTitle: string;
  seoDescription: string;
  titleTouched: boolean;
  descriptionTouched: boolean;
  onTitleChange: (value: string) => void;
  onDescriptionChange: (value: string) => void;
  onRestoreTitle: () => void;
  onRestoreDescription: () => void;
  onSlugChange?: (value: string) => void;
};

function AutoBadge({ touched }: { touched: boolean }) {
  return touched ? (
    <span className="inline-flex items-center rounded-full bg-[#F3E8FF] px-2 py-0.5 text-[10px] font-medium text-[#6D28D9]">
      Personalizado
    </span>
  ) : (
    <span className="inline-flex items-center rounded-full bg-[#EEF2F7] px-2 py-0.5 text-[10px] font-medium text-[#5B6472]">
      Gerado automaticamente
    </span>
  );
}

function RestoreButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1 text-xs font-medium text-[#6D28D9] transition-colors hover:text-[#5B21B6] hover:underline"
    >
      <RefreshCcw className="size-3" />
      Restaurar sugestão
    </button>
  );
}

export function SeoSection({
  name,
  description,
  slug,
  seoTitle,
  seoDescription,
  titleTouched,
  descriptionTouched,
  onTitleChange,
  onDescriptionChange,
  onRestoreTitle,
  onRestoreDescription,
  onSlugChange,
}: SeoSectionProps) {
  const [open, setOpen] = useState(false);

  const autoTitle = generateSeoTitle(name);
  const autoDescription = generateSeoDescription(name, description);

  const titleValue = titleTouched ? seoTitle : autoTitle;
  const descriptionValue = descriptionTouched ? seoDescription : autoDescription;

  const hasContent = Boolean(autoTitle || autoDescription);
  const displaySlug = slug || name.toLowerCase().replace(/\s+/g, "-").trim();

  return (
    <div className="rounded-3xl border border-[#E9E1F1] bg-white p-5 shadow-[0_10px_24px_rgba(34,24,46,0.03)]">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex w-full items-start justify-between gap-4 text-left"
      >
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-[#1D1921]">
            Listagem em mecanismos de pesquisa
          </h2>
          {open || !hasContent ? (
            <p className="mt-1 text-sm text-[#6D7280]">
              Preencha o nome e a descrição do produto para gerar uma listagem automática para
              mecanismos de pesquisa. Você pode personalizar depois se quiser.
            </p>
          ) : (
            <div className="mt-2 max-w-xl space-y-1 overflow-hidden">
              <p className="truncate text-sm text-[#202124]">{titleValue}</p>
              <p className="truncate text-xs text-[#6D7280]">
                {SITE_URL} › produtos › {displaySlug}
              </p>
              <p className="line-clamp-2 text-xs text-[#4D5156]">{descriptionValue}</p>
            </div>
          )}
        </div>
        <span
          className={cn(
            "mt-0.5 grid size-8 shrink-0 place-items-center rounded-full transition-colors",
            open ? "bg-[#F3E8FF] text-[#6D28D9]" : "text-[#6D7280] hover:bg-[#F6F3FA]",
          )}
        >
          {open ? <ChevronDown className="size-4" /> : <Pencil className="size-4" />}
        </span>
      </button>

      {open && (
        <div className="mt-5 space-y-5 border-t border-[#E9E1F1] pt-5">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Label htmlFor="seo-title">Título da página</Label>
                <AutoBadge touched={titleTouched} />
              </div>
              <div className="flex items-center gap-3">
                {titleTouched && <RestoreButton onClick={onRestoreTitle} />}
                <span
                  className={cn(
                    "text-xs tabular-nums",
                    titleValue.length > TITLE_LIMIT
                      ? "font-medium text-amber-600"
                      : "text-[#6D7280]",
                  )}
                >
                  {titleValue.length} / {TITLE_LIMIT} caracteres
                </span>
              </div>
            </div>
            <Input
              id="seo-title"
              value={titleValue}
              onChange={(e) => onTitleChange(e.target.value)}
              placeholder="Título para mecanismos de pesquisa"
              className="mt-2"
            />
            <p className="mt-1 text-xs text-[#6D7280]">
              Recomendado até aproximadamente {TITLE_LIMIT} caracteres.
            </p>
          </div>

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Label htmlFor="seo-description">Meta descrição</Label>
                <AutoBadge touched={descriptionTouched} />
              </div>
              <div className="flex items-center gap-3">
                {descriptionTouched && <RestoreButton onClick={onRestoreDescription} />}
                <span
                  className={cn(
                    "text-xs tabular-nums",
                    descriptionValue.length > DESCRIPTION_LIMIT
                      ? "font-medium text-amber-600"
                      : "text-[#6D7280]",
                  )}
                >
                  {descriptionValue.length} / {DESCRIPTION_LIMIT} caracteres
                </span>
              </div>
            </div>
            <textarea
              id="seo-description"
              value={descriptionValue}
              onChange={(e) => onDescriptionChange(e.target.value)}
              placeholder="Descrição para mecanismos de pesquisa"
              rows={3}
              className="mt-2 w-full resize-y rounded-xl border border-[#E5E1E8] bg-white px-3.5 py-2.5 text-base text-foreground placeholder:text-[#746C7C] transition-all duration-200 focus-visible:border-primary focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[rgba(124,58,237,0.12)] md:text-sm"
            />
            <p className="mt-1 text-xs text-[#6D7280]">
              Recomendado até aproximadamente {DESCRIPTION_LIMIT} caracteres.
            </p>
          </div>

          <div>
            <Label htmlFor="seo-slug">URL e identificador</Label>
            <div className="mt-2 flex items-center gap-2 rounded-xl border border-[#E5E1E8] bg-[#FAF8FD] px-3.5 text-sm text-[#4B4656]">
              <span className="shrink-0 truncate">{SITE_URL}/produtos/</span>
              <input
                id="seo-slug"
                type="text"
                value={slug}
                readOnly={!onSlugChange}
                onChange={(e) => onSlugChange?.(e.target.value)}
                className="h-11 w-full min-w-0 border-0 bg-transparent px-0 py-2 text-sm text-[#1D1921] outline-none placeholder:text-[#746C7C]"
                placeholder="identificador-do-produto"
              />
            </div>
            <p className="mt-1 text-xs text-[#6D7280]">
              Identificador (slug) usado na URL pública do produto.
            </p>
          </div>

          <div className="rounded-2xl border border-[#E9E1F1] bg-white p-4 shadow-sm">
            <div className="flex items-center gap-2 text-xs font-medium text-[#6D7280]">
              <Search className="size-3.5" />
              Prévia da listagem
            </div>
            <p className="mt-3 text-xs text-[#202124]">
              {SITE_URL} › produtos › <span className="text-[#6D28D9]">{displaySlug}</span>
            </p>
            <p className="mt-1 break-words text-xl leading-6 text-[#1A0DAB] hover:underline">
              {titleValue}
            </p>
            <p className="mt-1 text-sm leading-5 text-[#4D5156]">{descriptionValue}</p>
          </div>
        </div>
      )}
    </div>
  );
}
