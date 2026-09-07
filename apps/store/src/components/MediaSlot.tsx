import { useState } from "react";
import { cn } from "@florleve/shared/lib/utils";

type MediaSlotProps = {
  /** Aspect ratio as width / height, e.g. 1 for square, 3/4 for portrait. */
  ratio?: number;
  className?: string;
  rounded?: "none" | "md" | "lg" | "xl" | "2xl" | "full";
  imageSrc?: string | undefined;
  alt?: string;
  fit?: "cover" | "contain";
  objectPosition?: string;
  loading?: "eager" | "lazy";
  fetchPriority?: "high" | "low" | "auto";
  imageClassName?: string;
};

const roundedMap = {
  none: "",
  md: "rounded-md",
  lg: "rounded-lg",
  xl: "rounded-xl",
  "2xl": "rounded-2xl",
  full: "rounded-full",
} as const;

/**
 * Reusable media box for catalog and product cards. If `imageSrc` is provided,
 * it renders the real image; otherwise it keeps the soft visual placeholder.
 */
export function MediaSlot({
  ratio = 1,
  className,
  rounded = "xl",
  imageSrc,
  alt = "Imagem de destaque",
  fit = "cover",
  objectPosition = "center",
  loading = "lazy",
  fetchPriority = "auto",
  imageClassName,
}: MediaSlotProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const failed = Boolean(imageSrc && failedSrc === imageSrc);

  return (
    <div
      aria-hidden={imageSrc ? undefined : true}
      className={cn("media-slot relative w-full overflow-hidden", roundedMap[rounded], className)}
      style={{ aspectRatio: String(ratio) }}
    >
      <span
        aria-hidden="true"
        hidden={Boolean(imageSrc) && !failed}
        className="absolute inset-0 grid place-items-center px-4 text-center text-xs text-[#8A8299]"
      >
        Imagem indisponível
      </span>
      {imageSrc ? (
        <img
          key={imageSrc}
          src={imageSrc}
          alt={alt}
          loading={loading}
          decoding="async"
          fetchPriority={fetchPriority}
          className={cn(
            "relative z-10 h-full w-full transition-transform duration-300",
            fit === "contain" ? "object-contain" : "object-cover",
            imageClassName,
          )}
          style={{ objectPosition }}
          hidden={failed}
          onLoad={() => setFailedSrc(null)}
          onError={(event) => {
            console.error("Falha ao carregar imagem (MediaSlot):", {
              src: event.currentTarget.src,
              alt,
            });
            setFailedSrc(imageSrc);
          }}
        />
      ) : null}
    </div>
  );
}
