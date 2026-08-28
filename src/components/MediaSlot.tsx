import { cn } from "@/lib/utils";

type MediaSlotProps = {
  /** Aspect ratio as width / height, e.g. 1 for square, 3/4 for portrait. */
  ratio?: number;
  className?: string;
  rounded?: "none" | "md" | "lg" | "xl" | "2xl" | "full";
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
 * Empty reserved space for an image the owner will add manually later.
 * Deliberately renders no icon, no text and no placeholder graphic.
 */
export function MediaSlot({ ratio = 1, className, rounded = "xl" }: MediaSlotProps) {
  return (
    <div
      aria-hidden="true"
      className={cn("media-slot w-full", roundedMap[rounded], className)}
      style={{ aspectRatio: String(ratio) }}
    >
      
    </div>
  );
}
