import { Link, useNavigate } from "@tanstack/react-router";
import { Heart, ShoppingBag } from "lucide-react";
import { toast } from "sonner";
import { MediaSlot } from "@/components/MediaSlot";
import { ProductRating } from "@florleve/shared/components/ProductRating";
import { ProductTitle } from "@florleve/shared/components/ProductTitle";
import { Button } from "@florleve/shared/components/ui/button";
import { formatPrice, installment, type Product, type ProductVariant } from "@florleve/shared/lib/catalog";
import { getPixPrice, getProductDiscountPercent } from "@/lib/checkout";
import { useStore } from "@florleve/shared/lib/store";
import { cn } from "@florleve/shared/lib/utils";

export function ProductCard({
  product,
  priority = false,
  selectedVariant = null,
  recommended = false,
}: {
  product: Product;
  priority?: boolean;
  selectedVariant?: ProductVariant | null;
  recommended?: boolean;
}) {
  const { addToCart, toggleFavorite, isFavorite } = useStore();
  const navigate = useNavigate();
  const hasRequiredVariant =
    !!product.hasVariants &&
    (product.variants?.options?.length ?? 0) > 0 &&
    (product.variants?.variants?.length ?? 0) > 0;
  const price =
    selectedVariant?.price != null && selectedVariant.price > 0
      ? selectedVariant.price
      : product.price;
  const oldPrice =
    selectedVariant?.compareAtPrice != null && selectedVariant.compareAtPrice > 0
      ? selectedVariant.compareAtPrice
      : product.oldPrice;
  const discount = getProductDiscountPercent(oldPrice ?? 0, price);
  const favorite = isFavorite(product.slug);

  return (
    <article
      className={cn(
        "group relative flex flex-col overflow-hidden rounded-[1.125rem] !border-0 !bg-white !shadow-none transition-all duration-200 hover:-translate-y-1 hover:!shadow-none",
        recommended && "recommended-product-card",
      )}
    >
      <div className="relative">
        <Link
          to="/produtos/$slug"
          params={{ slug: product.slug }}
          aria-label={product.name}
          className="block"
        >
          <MediaSlot
            ratio={1}
            rounded="none"
            imageSrc={product.image ?? undefined}
            alt={product.name}
            fit="contain"
            loading={priority ? "eager" : "lazy"}
            fetchPriority={priority ? "high" : "auto"}
            className={cn(
              "!border-0 !bg-white !bg-none transition-transform duration-300 group-hover:scale-[1.02]",
              recommended && "recommended-product-image",
            )}
          />
        </Link>

        <div className="pointer-events-none absolute left-3 top-3 z-20 flex flex-col gap-2">
          {discount && !recommended ? (
            <span className="rounded-full bg-[#7C3AED] px-2 py-1 text-[11px] font-bold leading-none text-white sm:px-2.5 sm:py-1.5 sm:text-xs">
              {discount}% OFF
            </span>
          ) : null}
          {product.novelty ? (
            <span className="rounded-full bg-[#EDE9FE] px-2.5 py-1 text-[0.7rem] font-semibold text-[#7C3AED]">
              Novidade
            </span>
          ) : null}
        </div>

        {!recommended ? (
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
        ) : null}
      </div>

      <div className="flex flex-1 flex-col gap-2 p-4">
        <Link
          to="/produtos/$slug"
          params={{ slug: product.slug }}
          className="line-clamp-2 text-sm font-medium leading-snug text-[#28232E] transition-colors hover:text-[#7C3AED]"
        >
          <ProductTitle title={product.name} />
        </Link>
        <ProductRating rating={product.rating} reviews={product.reviews} />

        <div className="mt-auto space-y-0.5 pt-2">
          {oldPrice ? (
            <p className="text-xs text-red-600 line-through">{formatPrice(oldPrice)}</p>
          ) : (
            <p className="text-xs text-transparent select-none">.</p>
          )}
          <p className="text-lg font-semibold text-[#28232E]">{formatPrice(price)}</p>
          <p className="text-xs font-medium text-[#746C7C]">
            ou {formatPrice(getPixPrice(price))} no Pix
          </p>
          <p className="text-xs text-[#746C7C]">{installment(price)}</p>
        </div>

        <Button
          className="mt-3 w-full border-transparent bg-[#20C463] hover:bg-[#18A653]"
          disabled={product.isAvailable === false}
          onClick={() => {
            if (hasRequiredVariant && !selectedVariant) {
              void navigate({
                to: "/produtos/$slug",
                params: { slug: product.slug },
              });
              return;
            }
            addToCart(
              product.slug,
              1,
              selectedVariant
                ? {
                    id: selectedVariant.id,
                    title: selectedVariant.title,
                    sku: selectedVariant.sku,
                    price: selectedVariant.price,
                  }
                : undefined,
            );
            toast.success("Produto adicionado à sacola");
            void navigate({ to: "/carrinho" });
          }}
        >
          <ShoppingBag className="size-4" />
          {product.isAvailable === false ? "Indisponível" : "Comprar"}
        </Button>
      </div>
    </article>
  );
}
