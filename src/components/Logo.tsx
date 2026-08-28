import { Link } from "@tanstack/react-router";
import { cn } from "@/lib/utils";

export function Logo({ className, light = false }: { className?: string; light?: boolean }) {
  return (
    <Link
      to="/"
      aria-label="Flor Leve — página inicial"
      className={cn("flex items-center gap-3 transition-opacity hover:opacity-90", className)}
    >
      <img
        src="/florleve.png"
        alt="Flor Leve"
        className={cn("h-12 w-[130px] object-contain", light && "brightness-0 invert")}
      />
    </Link>
  );
}
