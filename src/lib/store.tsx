import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { getProductsBySlugs } from "@/lib/catalog-db";

export type CartLine = {
  slug: string;
  qty: number;
  variantId?: string | null;
  variantTitle?: string | null;
  variantSku?: string | null;
  variantPrice?: number | null;
  orderBumpId?: string | null;
  orderBumpPrice?: number | null;
};

export type AddToCartVariant = {
  id: string;
  title: string;
  sku: string | null;
  price: number | null;
};

type StoreValue = {
  cart: CartLine[];
  favorites: string[];
  addToCart: (
    slug: string,
    qty?: number,
    variant?: AddToCartVariant,
    orderBump?: { id: string; price: number },
  ) => void;
  removeFromCart: (slug: string, variantId?: string | null, orderBumpId?: string | null) => void;
  // Remove SOMENTE a linha do order bump (nunca a linha normal do mesmo produto).
  removeOrderBump: (slug: string, orderBumpId: string) => void;
  setQty: (slug: string, qty: number, variantId?: string | null, orderBumpId?: string | null) => void;
  clearCart: () => void;
  toggleFavorite: (slug: string) => void;
  isFavorite: (slug: string) => boolean;
  cartCount: number;
  hydrated: boolean;
};

const StoreContext = createContext<StoreValue | null>(null);

const CART_KEY = "florleve.cart";
const FAV_KEY = "florleve.favorites";

function read<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [cart, setCart] = useState<CartLine[]>([]);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function hydrate() {
      const rawCart = read<CartLine[]>(CART_KEY, []);
      const rawFavs = read<string[]>(FAV_KEY, []);
      let cart = rawCart;
      let favorites = rawFavs;

      try {
        const allSlugs = [...new Set([...rawCart.map((l) => l.slug), ...rawFavs])];
        if (allSlugs.length > 0) {
          const products = await getProductsBySlugs(allSlugs);
          const valid = new Set(products.map((p) => p.slug));
          cart = rawCart.filter((line) => valid.has(line.slug));
          favorites = rawFavs.filter((slug) => valid.has(slug));
        }
      } catch {
        // Mantém os dados como estão se não for possível validar o catálogo.
      }

      if (cancelled) return;
      setCart(cart);
      setFavorites(favorites);
      setHydrated(true);
    }

    void hydrate();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (hydrated) window.localStorage.setItem(CART_KEY, JSON.stringify(cart));
  }, [cart, hydrated]);

  useEffect(() => {
    if (hydrated) window.localStorage.setItem(FAV_KEY, JSON.stringify(favorites));
  }, [favorites, hydrated]);

  const value = useMemo<StoreValue>(() => {
    return {
      cart,
      favorites,
      cartCount: cart.reduce((sum, l) => sum + l.qty, 0),
      hydrated,
      addToCart: (slug, qty = 1, variant, orderBump) =>
        setCart((prev) => {
          const found = prev.find(
            (l) =>
              l.slug === slug &&
              (l.variantId ?? null) === (variant?.id ?? null) &&
              (l.orderBumpId ?? null) === (orderBump?.id ?? null),
          );
          if (found)
            return prev.map((l) =>
              l.slug === slug &&
              (l.variantId ?? null) === (variant?.id ?? null) &&
              (l.orderBumpId ?? null) === (orderBump?.id ?? null)
                ? { ...l, qty: l.qty + qty }
                : l,
            );
          return [
            ...prev,
            variant
              ? {
                  slug,
                  qty,
                  variantId: variant.id,
                  variantTitle: variant.title,
                  variantSku: variant.sku,
                  variantPrice: variant.price,
                  orderBumpId: orderBump?.id ?? null,
                  orderBumpPrice: orderBump?.price ?? null,
                }
              : {
                  slug,
                  qty,
                  orderBumpId: orderBump?.id ?? null,
                  orderBumpPrice: orderBump?.price ?? null,
                },
          ];
        }),
      removeFromCart: (slug, variantId, orderBumpId) =>
        setCart((prev) =>
          prev.filter((l) => {
            if (l.slug !== slug) return true;
            if ((l.variantId ?? null) !== (variantId ?? null)) return true;
            // Se orderBumpId foi informado, remove APENAS a linha com esse bumpId.
            // Se não foi informado, remove APENAS linhas normais (sem bump).
            if (orderBumpId != null) return (l.orderBumpId ?? null) !== orderBumpId;
            return l.orderBumpId != null;
          }),
        ),
      removeOrderBump: (slug, orderBumpId) =>
        setCart((prev) =>
          prev.filter((l) => l.slug !== slug || (l.orderBumpId ?? null) !== orderBumpId),
        ),
      setQty: (slug, qty, variantId, orderBumpId) =>
        setCart((prev) =>
          qty <= 0
            ? prev.filter((l) => {
                if (l.slug !== slug) return true;
                if ((l.variantId ?? null) !== (variantId ?? null)) return true;
                if (orderBumpId != null) return (l.orderBumpId ?? null) !== orderBumpId;
                return l.orderBumpId != null;
              })
            : prev.map((l) =>
                l.slug === slug &&
                (l.variantId ?? null) === (variantId ?? null) &&
                (orderBumpId != null
                  ? (l.orderBumpId ?? null) === orderBumpId
                  : l.orderBumpId == null)
                  ? { ...l, qty }
                  : l,
              ),
        ),
      clearCart: () => setCart([]),
      toggleFavorite: (slug) =>
        setFavorites((prev) =>
          prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug],
        ),
      isFavorite: (slug) => favorites.includes(slug),
    };
  }, [cart, favorites, hydrated]);

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore must be used inside StoreProvider");
  return ctx;
}
