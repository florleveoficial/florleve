import { cn } from "@/lib/utils";

type MediaSlotProps = {
  /** Aspect ratio as width / height, e.g. 1 for square, 3/4 for portrait. */
  ratio?: number;
  className?: string;
  rounded?: "none" | "md" | "lg" | "xl" | "2xl" | "full";
  imageSrc?: string;
  alt?: string;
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
  imageSrc = "loja-banner.png",
  alt = "Imagem de destaque",
}: MediaSlotProps) {
  return (
    <div
      aria-hidden={imageSrc ? undefined : true}
      className={cn("media-slot relative w-full overflow-hidden", roundedMap[rounded], className)}
      style={{ aspectRatio: String(ratio) }}
    >
      {imageSrc ? (
        <img
          src={imageSrc}
          alt={alt}
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover transition-transform duration-300"
        />
      ) : null}
    </div>
  );
}
