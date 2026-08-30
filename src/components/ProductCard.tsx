import { Link } from "@tanstack/react-router";
import { Heart, ShoppingBag } from "lucide-react";
import { toast } from "sonner";
import { MediaSlot } from "@/components/MediaSlot";
import { Button } from "@/components/ui/button";
import { discountPercent, formatPrice, installment, type Product } from "@/lib/catalog";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

export function ProductCard({ product }: { product: Product }) {
  const { addToCart, toggleFavorite, isFavorite } = useStore();
  const discount = discountPercent(product.price, product.oldPrice ?? undefined);
  const favorite = isFavorite(product.slug);

  return (
    <article className="group relative flex flex-col overflow-hidden rounded-[1.125rem] border border-[#EDE9FE] bg-white shadow-[0_4px_18px_rgba(40,35,46,0.04)] transition-all duration-200 hover:-translate-y-1 hover:shadow-[0_14px_28px_rgba(109,40,217,0.12),0_4px_12px_rgba(40,35,46,0.04)]">
      <div className="relative">
        <Link
          to="/produto/$slug"
          params={{ slug: product.slug }}
          aria-label={product.name}
          className="block"
        >
          <MediaSlot
            ratio={1}
            rounded="none"
            imageSrc={product.image ?? "/banner-01-home.png"}
            alt={product.name}
            className="border-0 border-b border-[#F1ECF8] transition-transform duration-300 group-hover:scale-[1.02]"
          />
        </Link>

        <div className="pointer-events-none absolute left-3 top-3 flex flex-col gap-2">
          {discount ? (
            <span className="rounded-full bg-[#F8C8DC] px-2.5 py-1 text-[0.7rem] font-semibold text-[#E83E8C]">
              -{discount}%
            </span>
          ) : null}
          {product.novelty ? (
            <span className="rounded-full bg-[#EDE9FE] px-2.5 py-1 text-[0.7rem] font-semibold text-[#7C3AED]">
              Novidade
            </span>
          ) : null}
        </div>

        <button
          type="button"
          onClick={() => {
            toggleFavorite(product.slug);
            toast(favorite ? "Removido dos favoritos" : "Adicionado aos favoritos");
          }}
          aria-pressed={favorite}
          aria-label={favorite ? "Remover dos favoritos" : "Favoritar produto"}
          className="absolute right-3 top-3 grid size-9 place-items-center rounded-full border border-[#E5E1E8] bg-white/90 backdrop-blur transition-all hover:border-[#7C3AED] hover:text-[#7C3AED]"
        >
          <Heart
            className={cn(
              "size-4 transition-colors",
              favorite ? "fill-[#7C3AED] text-[#7C3AED]" : "text-[#746C7C]",
            )}
          />
        </button>
      </div>

      <div className="flex flex-1 flex-col gap-2 p-4">
        <Link
          to="/produto/$slug"
          params={{ slug: product.slug }}
          className="line-clamp-2 text-sm font-medium leading-snug text-[#28232E] transition-colors hover:text-[#7C3AED]"
        >
          {product.name}
        </Link>

        <div className="mt-auto space-y-0.5 pt-2">
          {product.oldPrice ? (
            <p className="text-xs text-[#746C7C] line-through">{formatPrice(product.oldPrice)}</p>
          ) : (
            <p className="text-xs text-transparent select-none">.</p>
          )}
          <p className="text-lg font-semibold text-[#28232E]">{formatPrice(product.price)}</p>
          <p className="text-xs text-[#746C7C]">{installment(product.price)}</p>
        </div>

        <Button
          className="mt-3 w-full"
          disabled={product.isAvailable === false}
          onClick={
            product.checkoutUrl
              ? () => {
                  window.open(product.checkoutUrl as string, "_blank", "noopener,noreferrer");
                }
              : () => {
                  addToCart(product.slug);
                  toast.success("Produto adicionado à sacola");
                }
          }
        >
          <ShoppingBag className="size-4" />
          {product.isAvailable === false ? "Indisponível" : "Comprar"}
        </Button>
      </div>
    </article>
  );
}
