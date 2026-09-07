import { Link } from "@tanstack/react-router";
import { cn } from "../lib/utils";

export function Logo({
  className,
  light = false,
  loading = "eager",
  ariaLabel = "Flor Leve — página inicial",
}: {
  className?: string;
  light?: boolean;
  loading?: "eager" | "lazy";
  ariaLabel?: string;
}) {
  return (
    <Link
      to="/"
      aria-label={ariaLabel}
      className={cn("flex items-center gap-3 transition-opacity hover:opacity-90", className)}
    >
      <img
        src="/florleve.png"
        alt="Flor Leve"
        width={130}
        height={48}
        loading={loading}
        decoding="async"
        className={cn("h-12 w-[130px] object-contain", light && "brightness-0 invert")}
      />
    </Link>
  );
}
