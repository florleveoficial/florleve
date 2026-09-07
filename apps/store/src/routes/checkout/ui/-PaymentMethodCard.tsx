import { ChevronDown, ChevronUp } from "lucide-react";
import { cn } from "@florleve/shared/lib/utils";

export function PaymentMethodCard({
  active,
  onClick,
  icon,
  title,
  subtitle,
  badge,
  trailing,
  children,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  badge?: string | false;
  trailing?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "border-b border-[#E9E1F1] bg-transparent transition-colors duration-200",
        active ? "bg-[#FCFBFD]" : "bg-transparent",
      )}
    >
      <button
        type="button"
        role="radio"
        aria-checked={active}
        onClick={onClick}
        className={cn(
          "flex w-full min-w-0 items-center gap-2.5 px-1 py-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-inset sm:px-5 lg:gap-3 lg:py-4",
        )}
      >
        <span
          className={cn(
            "grid size-5 shrink-0 place-items-center rounded-full border-2 lg:size-6",
            active ? "border-primary" : "border-[#CFC6DD]",
          )}
          aria-hidden="true"
        >
          {active ? <span className="size-2.5 rounded-full bg-primary lg:size-3" /> : null}
        </span>
        <span
          className={cn(
            "grid size-8 shrink-0 place-items-center rounded-md lg:size-10 [&_svg]:lg:size-6",
            active ? "bg-primary/10 text-primary" : "bg-[#F4EFFA] text-[#7D728A]",
          )}
        >
          {icon}
        </span>
        <div className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-2 text-sm font-semibold text-[#1D1921] lg:text-base">
            <span className="min-w-0 truncate">{title}</span>
            {trailing ? <span className="ml-auto shrink-0">{trailing}</span> : null}
            {badge ? (
              <span className="ml-2 inline-block rounded-full bg-primary px-2 py-0.5 align-middle text-[10px] font-bold text-white lg:px-2.5 lg:text-xs">
                {badge}
              </span>
            ) : null}
          </span>
          <span
            className={cn(
              "block text-xs text-muted-foreground lg:text-sm",
              trailing ? "mt-0" : "mt-0.5",
            )}
          >
            {subtitle}
          </span>
        </div>
        <span className="shrink-0 text-[#7D728A]" aria-hidden="true">
          {active ? (
            <ChevronUp className="size-4 lg:size-5" />
          ) : (
            <ChevronDown className="size-4 lg:size-5" />
          )}
        </span>
      </button>
      {active ? children : null}
    </div>
  );
}
