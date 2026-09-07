import { cn } from "../lib/utils";

type ProductTitleProps = {
  title: string;
  className?: string;
};

export function ProductTitle({ title, className }: ProductTitleProps) {
  return (
    <span className={cn("inline", className)}>
      {title}
      <img
        src="/selo.png"
        alt=""
        className="relative top-[-4px] ml-1 inline-block size-4 object-contain align-middle sm:size-[17px]"
        aria-hidden="true"
        draggable="false"
      />
    </span>
  );
}
