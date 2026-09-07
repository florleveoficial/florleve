import { Check } from "lucide-react";
import { cn } from "@florleve/shared/lib/utils";

export function StepTitle({ n, title, isComplete }: { n: number; title: string; isComplete: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <span
        className={cn(
          "grid size-8 place-items-center rounded-full text-sm font-bold transition-colors",
          n === 1 || isComplete ? "bg-primary text-white" : "bg-[#F0E8FA] text-primary",
        )}
        data-complete={isComplete}
      >
        {isComplete ? <Check className="size-4 text-white" /> : <>{n}</>}
      </span>
      <h2 className="font-sans text-lg font-semibold text-[#1D1921]">{title}</h2>
    </div>
  );
}
