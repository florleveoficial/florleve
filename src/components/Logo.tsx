import { Link } from "@tanstack/react-router";
import { cn } from "@/lib/utils";

/**
 * Reserved space for the real Flor Leve logo (to be added manually).
 * Renders no invented mark — only the empty slot at the right proportions.
 */
export function Logo({ className, light = false }: { className?: string; light?: boolean }) {
  return (
    <Link
      to="/"
      aria-label="Flor Leve — página inicial"
      className={cn("flex items-center gap-3 transition-opacity hover:opacity-90", className)}
    >
      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[linear-gradient(135deg,#7C3AED,#A78BFA)] text-[0.62rem] font-bold tracking-[0.18em] text-white shadow-sm sm:h-11 sm:w-11">
        FL
      </span>
      <span className="flex flex-col leading-none">
        <span
          className={cn(
            "font-['Playfair_Display'] text-lg font-semibold tracking-[0.12em] uppercase sm:text-xl",
            light ? "text-white" : "text-[#28232E]",
          )}
        >
          Flor
        </span>
        <span
          className={cn(
            "mt-1 text-[0.58rem] font-semibold tracking-[0.38em] uppercase",
            light ? "text-[#EDE9FE]" : "text-[#746C7C]",
          )}
        >
          Leve
        </span>
      </span>
    </Link>
  );
}
