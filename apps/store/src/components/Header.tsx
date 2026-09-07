import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { Clock3, Heart, Menu, Search, ShoppingBag, Truck, User, X } from "lucide-react";

import { Logo } from "@florleve/shared/components/Logo";
import { MobileHeaderDivider } from "@florleve/shared/components/MobileHeaderDivider";
import { ProductTitle } from "@florleve/shared/components/ProductTitle";
import { Input } from "@florleve/shared/components/ui/input";
import { formatPrice, type Category, type Product } from "@florleve/shared/lib/catalog";
import { getPublicCategories, searchCatalogProducts } from "@florleve/shared/lib/catalog-db";
import { useStore } from "@florleve/shared/lib/store";
import { useAuth } from "@florleve/shared/lib/auth";

const benefitItems = [
  {
    icon: Truck,
    label: "Frete grátis para todo o Brasil",
  },
];

const SEARCH_HISTORY_KEY = "flor-leve-search-history";
const MAX_SEARCH_HISTORY = 6;

function CountBadge({ count }: { count: number }) {
  if (!count) return null;

  return (
    <span className="absolute -right-1 -top-1 grid min-w-4 place-items-center rounded-full bg-primary px-0.5 text-[0.55rem] font-semibold text-white lg:min-w-5 lg:px-1 lg:text-[0.62rem]">
      {count}
    </span>
  );
}

function SearchHistoryDropdown({
  history,
  onSelect,
  onClear,
}: {
  history: string[];
  onSelect: (item: string) => void;
  onClear: () => void;
}) {
  return (
    <div className="absolute left-0 right-0 top-full z-[100] overflow-hidden rounded-b-xl border border-t-0 border-[#EAE4F2] bg-white shadow-[0_12px_28px_rgba(40,35,46,0.12)]">
      <div className="flex items-center justify-between border-b border-[#F1ECF8] px-3 py-2">
        <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#7D728A]">
          Histórico de pesquisa
        </span>
        <button
          type="button"
          onClick={onClear}
          className="text-xs font-medium text-[#7C3AED] hover:underline"
        >
          Limpar
        </button>
      </div>
      <div className="divide-y divide-[#F1ECF8]">
        {history.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => onSelect(item)}
            className="flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm text-[#28232E] transition-colors hover:bg-[#FBF9FE]"
          >
            <Clock3 className="size-4 shrink-0 text-[#A79EB5]" />
            <span className="truncate">{item}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function ProductSuggestionsDropdown({
  suggestions,
  loading,
  error,
  term,
  onClose,
  mobile = false,
}: {
  suggestions: Product[];
  loading: boolean;
  error: boolean;
  term: string;
  onClose: () => void;
  mobile?: boolean;
}) {
  return (
    <div
      className={`${
        mobile ? "left-4 right-4" : "left-0 right-0"
      } absolute top-full z-[100] box-border min-w-0 max-w-full overflow-hidden rounded-b-xl border border-t-0 border-[#EAE4F2] bg-white shadow-[0_12px_28px_rgba(40,35,46,0.12)]`}
    >
      <div className="border-b border-[#F1ECF8] px-3 py-2 text-[11px] font-bold uppercase tracking-[0.14em] text-[#7D728A]">
        Produtos
      </div>
      {loading ? (
        <p className="px-3 py-4 text-sm text-[#7D728A]">Buscando produtos...</p>
      ) : error ? (
        <p className="px-3 py-4 text-sm text-[#7D728A]">Não foi possível buscar produtos agora.</p>
      ) : suggestions.length ? (
        <>
          <div className="divide-y divide-[#F1ECF8]">
            {suggestions.map((product) => {
              const image = product.image || product.galleryImages?.[0];
              return (
                <Link
                  key={product.slug}
                  to="/produto/$slug"
                  params={{ slug: product.slug }}
                  onClick={onClose}
                  className="flex min-w-0 items-center gap-3 px-3 py-2.5 transition-colors hover:bg-[#FBF9FE]"
                >
                  <div className="grid size-12 shrink-0 place-items-center overflow-hidden bg-[#FAF8FC]">
                    {image ? (
                      <img src={image} alt="" className="size-full object-contain" loading="lazy" />
                    ) : (
                      <span className="px-1 text-center text-[9px] text-[#A79EB5]">
                        Imagem indisponível
                      </span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="line-clamp-2 text-sm font-medium leading-snug text-[#28232E]">
                      <ProductTitle title={product.name} />
                    </p>
                    <p className="mt-0.5 text-[13px] font-semibold text-[#7C3AED]">
                      {formatPrice(product.price)}
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
          <Link
            to="/busca"
            search={{ q: term.trim() }}
            onClick={onClose}
            className="flex items-center justify-center gap-2 border-t border-[#F1ECF8] px-3 py-3 text-sm font-semibold text-[#7C3AED] hover:bg-[#FBF9FE]"
          >
            Ver todos os produtos <span aria-hidden="true">›</span>
          </Link>
        </>
      ) : (
        <p className="px-3 py-4 text-sm text-[#7D728A]">Nenhum produto encontrado.</p>
      )}
    </div>
  );
}

export function Header() {
  const location = useLocation();
  const navigate = useNavigate();
  const isHome = location.pathname === "/";
  const isProductPage = location.pathname.startsWith("/produto/");
  const showMobileSearch = isHome || isProductPage || location.pathname === "/busca";

  const { cartCount, favorites } = useStore();
  const { user } = useAuth();

  const [term, setTerm] = useState("");
  const [open, setOpen] = useState(false);
  const [dbCategories, setDbCategories] = useState<Category[]>([]);
  const [suggestions, setSuggestions] = useState<Product[]>([]);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [suggestionsError, setSuggestionsError] = useState(false);
  const [searchHistory, setSearchHistory] = useState<string[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const searchAreaRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const desktopSearchAreaRef = useRef<HTMLFormElement>(null);
  const searchRequestRef = useRef(0);

  useEffect(() => {
    try {
      const storedHistory = JSON.parse(localStorage.getItem(SEARCH_HISTORY_KEY) || "[]");
      if (Array.isArray(storedHistory)) {
        setSearchHistory(storedHistory.filter((item): item is string => typeof item === "string"));
      }
    } catch {
      setSearchHistory([]);
    }
  }, []);

  useEffect(() => {
    getPublicCategories()
      .then(setDbCategories)
      .catch(() => setDbCategories([]));
  }, []);

  useEffect(() => {
    const q = term.trim();
    const requestId = ++searchRequestRef.current;

    if (q.length < 1) {
      setSuggestions([]);
      setSuggestionsLoading(false);
      setSuggestionsError(false);
      setSuggestionsOpen(false);
      return;
    }

    setSuggestions([]);
    setSuggestionsError(false);
    setSuggestionsLoading(true);
    setSuggestionsOpen(true);

    const timer = window.setTimeout(async () => {
      try {
        const products = await searchCatalogProducts(q, 4);
        if (requestId !== searchRequestRef.current) return;
        setSuggestions(products.slice(0, 4));
      } catch {
        if (requestId !== searchRequestRef.current) return;
        setSuggestions([]);
        setSuggestionsError(true);
      } finally {
        if (requestId === searchRequestRef.current) setSuggestionsLoading(false);
      }
    }, 300);

    return () => window.clearTimeout(timer);
  }, [showMobileSearch, term]);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        !searchAreaRef.current?.contains(event.target as Node) &&
        !desktopSearchAreaRef.current?.contains(event.target as Node)
      ) {
        setSuggestionsOpen(false);
        setHistoryOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSuggestionsOpen(false);
        setHistoryOpen(false);
      }
    };

    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, []);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();

    const q = term.trim();

    if (!q) return;

    setOpen(false);
    setSuggestionsOpen(false);
    setHistoryOpen(false);

    const nextHistory = [
      q,
      ...searchHistory.filter((item) => item.toLowerCase() !== q.toLowerCase()),
    ].slice(0, MAX_SEARCH_HISTORY);
    setSearchHistory(nextHistory);
    localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(nextHistory));

    navigate({
      to: "/busca",
      search: { q },
    });
  };

  return (
    <>
      {/* =====================================================
          HEADER
      ====================================================== */}
      <header className="fixed inset-x-0 top-0 z-50 border-b-0 bg-[rgba(255,253,252,0.96)] backdrop-blur-md">
        {/* BARRA FRETE */}
        <div className="h-[31px] bg-primary text-white lg:h-auto">
          <div className="container-page flex h-full items-center justify-center gap-2 py-0 text-[11px] font-medium leading-none sm:text-[12px] lg:h-auto lg:gap-3 lg:py-2.5 lg:text-xs">
            {benefitItems.map(({ icon: Icon, label }) => (
              <div key={label} className="flex items-center gap-1.5">
                <Icon className="size-3.5" />

                <span>{label}</span>
              </div>
            ))}
          </div>
        </div>

        {/* HEADER PRINCIPAL */}
        <div
          className={`container-page flex min-w-0 items-center gap-2 ${
            isHome ? "pt-3 pb-2" : "py-2.5"
          } lg:gap-6 lg:py-5`}
        >
          {/* BOTÃO MOBILE */}
          <button
            type="button"
            className="-ml-1 grid size-9 shrink-0 place-items-center p-1.5 text-[#28232E] transition-colors hover:text-primary lg:hidden"
            aria-label={open ? "Fechar menu" : "Abrir menu"}
            onClick={() => setOpen(true)}
          >
            <Menu className="size-[22px]" />
          </button>

          {/* LOGO */}
          <Logo className="min-w-0 flex-1 [&_img]:h-10 [&_img]:w-[110px] [&_img]:max-w-full lg:mr-0 lg:flex-none lg:[&_img]:h-14 lg:[&_img]:w-[150px]" />

          {/* BUSCA DESKTOP */}
          <form
            ref={desktopSearchAreaRef}
            onSubmit={submit}
            className="ml-auto hidden max-w-lg flex-1 lg:block"
            role="search"
          >
            <div className="relative">
              <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-[#746C7C]" />

              <Input
                value={term}
                onFocus={() => {
                  if (!term.trim() && searchHistory.length) setHistoryOpen(true);
                }}
                onChange={(e) => {
                  setTerm(e.target.value);
                  setHistoryOpen(false);
                }}
                placeholder="Buscar produtos..."
                aria-label="Buscar produtos"
                className="h-12 rounded-full border-[#E5E1E8] bg-[#FFFDFC] pl-11"
              />
              {historyOpen && !term.trim() ? (
                <SearchHistoryDropdown
                  history={searchHistory}
                  onSelect={(item) => {
                    setTerm(item);
                    setHistoryOpen(false);
                  }}
                  onClear={() => {
                    setSearchHistory([]);
                    setHistoryOpen(false);
                    localStorage.removeItem(SEARCH_HISTORY_KEY);
                  }}
                />
              ) : suggestionsOpen ? (
                <ProductSuggestionsDropdown
                  suggestions={suggestions}
                  loading={suggestionsLoading}
                  error={suggestionsError}
                  term={term}
                  onClose={() => setSuggestionsOpen(false)}
                />
              ) : null}
            </div>
          </form>

          {/* ÍCONES */}
          <div className="ml-auto flex shrink-0 items-center gap-0 lg:ml-0 lg:gap-2">
            <Link
              to="/favoritos"
              aria-label="Favoritos"
              className="relative grid size-9 place-items-center rounded-full border border-transparent text-[#28232E] transition-all hover:border-[#E5E1E8] hover:bg-[#F8F3FF] lg:size-11"
            >
              <Heart className="size-5 lg:size-[22px]" />

              <CountBadge count={favorites.length} />
            </Link>

            <Link
              to="/carrinho"
              aria-label="Sacola de compras"
              className="relative grid size-9 place-items-center rounded-full border border-transparent text-[#28232E] transition-all hover:border-[#E5E1E8] hover:bg-[#F8F3FF] lg:size-11"
            >
              <ShoppingBag className="size-5 lg:size-[22px]" />

              <CountBadge count={cartCount} />
            </Link>

            <Link
              to="/conta"
              aria-label={user ? "Minha conta" : "Entrar ou criar conta"}
              className="relative grid size-9 place-items-center rounded-full border border-transparent text-[#28232E] transition-all hover:border-[#E5E1E8] hover:bg-[#F8F3FF] lg:size-11"
            >
              <User className="size-5 lg:size-[22px]" />

              {user ? (
                <span className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full bg-primary ring-2 ring-[#FFFDFC]" />
              ) : null}
            </Link>
          </div>
        </div>

        {/* BUSCA MOBILE DA HOME E DO PRODUTO */}
        {showMobileSearch ? (
          <div ref={searchAreaRef} className="relative z-50 bg-[#FFFDFC] px-4 pt-2 lg:hidden">
            <form
              onSubmit={submit}
              className="flex h-11 w-full max-w-full items-center"
              role="search"
            >
              <div
                className={`flex min-w-0 flex-1 items-center border border-[#EAE4F2] bg-white ${
                  suggestionsOpen ? "rounded-t-[11px] rounded-b-none border-b-0" : "rounded-[11px]"
                }`}
              >
                <Input
                  ref={searchInputRef}
                  value={term}
                  onFocus={() => {
                    if (!term.trim() && searchHistory.length) setHistoryOpen(true);
                  }}
                  onChange={(e) => {
                    setTerm(e.target.value);
                    setHistoryOpen(false);
                  }}
                  placeholder="Pesquisar..."
                  aria-label="Pesquisar produtos"
                  type="search"
                  enterKeyHint="search"
                  className={`h-11 min-w-0 flex-1 border-0 bg-transparent px-3 text-[15px] shadow-none focus-visible:ring-0 [&::-webkit-search-cancel-button]:appearance-none ${
                    suggestionsOpen ? "rounded-t-[11px] rounded-b-none" : "rounded-[11px]"
                  }`}
                />
                {term ? (
                  <button
                    type="button"
                    aria-label="Limpar pesquisa"
                    onClick={() => {
                      setTerm("");
                      setSuggestionsOpen(false);
                      searchInputRef.current?.focus({ preventScroll: true });
                    }}
                    className="grid size-9 shrink-0 place-items-center rounded-lg text-[#A79EB5] hover:bg-[#F3EBFF]"
                  >
                    <X className="size-4" />
                  </button>
                ) : null}
                <button
                  type="submit"
                  aria-label="Pesquisar"
                  className="grid size-11 shrink-0 place-items-center rounded-[11px] text-[#5F27B5] transition-colors hover:bg-[#F3EBFF]"
                >
                  <Search className="size-[22px]" />
                </button>
              </div>
            </form>

            {historyOpen && !term.trim() ? (
              <SearchHistoryDropdown
                history={searchHistory}
                onSelect={(item) => {
                  setTerm(item);
                  setHistoryOpen(false);
                }}
                onClear={() => {
                  setSearchHistory([]);
                  setHistoryOpen(false);
                  localStorage.removeItem(SEARCH_HISTORY_KEY);
                }}
              />
            ) : suggestionsOpen ? (
              <div className="absolute left-4 right-4 top-full z-[100] box-border min-w-0 max-w-full overflow-hidden rounded-t-none rounded-b-xl border border-t-0 border-[#EAE4F2] bg-white opacity-100 shadow-[0_12px_28px_rgba(40,35,46,0.12)]">
                <div className="border-b border-[#F1ECF8] px-3 py-2 text-[11px] font-bold uppercase tracking-[0.14em] text-[#7D728A]">
                  Produtos
                </div>
                {suggestionsLoading ? (
                  <p className="px-3 py-4 text-sm text-[#7D728A]">Buscando produtos...</p>
                ) : suggestionsError ? (
                  <p className="px-3 py-4 text-sm text-[#7D728A]">
                    Não foi possível buscar produtos agora.
                  </p>
                ) : suggestions.length ? (
                  <>
                    <div className="divide-y divide-[#F1ECF8]">
                      {suggestions.map((product) => {
                        const image = product.image || product.galleryImages?.[0];
                        return (
                          <Link
                            key={product.slug}
                            to="/produto/$slug"
                            params={{ slug: product.slug }}
                            onClick={() => setSuggestionsOpen(false)}
                            className="flex min-w-0 items-center gap-3 px-3 py-2.5 transition-colors hover:bg-[#FBF9FE]"
                          >
                            <div className="grid size-12 shrink-0 place-items-center overflow-hidden bg-[#FAF8FC]">
                              {image ? (
                                <img
                                  src={image}
                                  alt=""
                                  className="size-full object-contain"
                                  loading="lazy"
                                />
                              ) : (
                                <span className="px-1 text-center text-[9px] text-[#A79EB5]">
                                  Imagem indisponível
                                </span>
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="line-clamp-2 text-sm font-medium leading-snug text-[#28232E]">
                                <ProductTitle title={product.name} />
                              </p>
                              <p className="mt-0.5 text-[13px] font-semibold text-[#7C3AED]">
                                {formatPrice(product.price)}
                              </p>
                            </div>
                          </Link>
                        );
                      })}
                    </div>
                    <Link
                      to="/busca"
                      search={{ q: term.trim() }}
                      onClick={() => setSuggestionsOpen(false)}
                      className="flex items-center justify-center gap-2 border-t border-[#F1ECF8] px-3 py-3 text-sm font-semibold text-[#7C3AED] hover:bg-[#FBF9FE]"
                    >
                      Ver todos os produtos <span aria-hidden="true">›</span>
                    </Link>
                  </>
                ) : (
                  <p className="px-3 py-4 text-sm text-[#7D728A]">Nenhum produto encontrado.</p>
                )}
              </div>
            ) : null}
          </div>
        ) : null}

        {/* =====================================================
            MENU DESKTOP
        ====================================================== */}
        <nav
          aria-label="Categorias"
          className="hidden border-t border-[#E5E1E8] bg-[#FFFDFC] lg:block"
        >
          <ul className="container-page flex items-center gap-7 py-3 text-sm text-[#28232E]">
            <li>
              <Link
                to="/"
                className="font-medium transition-colors hover:text-primary"
                activeProps={{
                  className: "text-primary font-semibold",
                }}
              >
                Início
              </Link>
            </li>

            <li>
              <Link
                to="/produtos"
                className="font-medium transition-colors hover:text-primary"
                activeProps={{
                  className: "text-primary font-semibold",
                }}
              >
                Produtos
              </Link>
            </li>

            <li>
              <Link
                to="/categoria/$slug"
                params={{
                  slug: "mais-vendidos",
                }}
                className="font-medium transition-colors hover:text-primary"
              >
                Mais Vendidos
              </Link>
            </li>

            <li>
              <Link
                to="/categoria/$slug"
                params={{
                  slug: "novidades",
                }}
                className="font-medium transition-colors hover:text-primary"
              >
                Novidades
              </Link>
            </li>

            <li>
              <Link
                to="/categoria/$slug"
                params={{
                  slug: "ofertas",
                }}
                className="font-medium transition-colors hover:text-primary"
              >
                Ofertas
              </Link>
            </li>

            {dbCategories.map((category) => (
              <li key={category.slug}>
                <Link
                  to="/categoria/$slug"
                  params={{
                    slug: category.slug,
                  }}
                  className="transition-colors hover:text-primary"
                >
                  {category.name}
                </Link>
              </li>
            ))}

            <li className="ml-auto">
              <Link to="/sobre" className="transition-colors hover:text-primary">
                Sobre nós
              </Link>
            </li>

            <li>
              <Link to="/contato" className="transition-colors hover:text-primary">
                Contato
              </Link>
            </li>
          </ul>
        </nav>

        <MobileHeaderDivider />
      </header>

      {/* =====================================================
          MENU MOBILE

          IMPORTANTE:
          FICA FORA DO HEADER
      ====================================================== */}

      {open ? (
        <div
          className="
            fixed
            inset-0
            z-[9999]
            bg-black/40
            lg:hidden
          "
          onClick={() => setOpen(false)}
        >
          <aside
            className="
              fixed
              left-0
              top-0
              z-[10000]
              flex
              h-dvh
              w-[88%]
              max-w-[390px]
              flex-col
              overflow-hidden
              bg-[#FFFDFC]
              shadow-[10px_0_40px_rgba(0,0,0,0.18)]
            "
            onClick={(e) => e.stopPropagation()}
          >
            {/* CABEÇALHO MOBILE */}
            <div className="shrink-0 bg-[#F5E9F5] px-4 pb-4 pt-3">
              <div className="flex items-center justify-between gap-3">
                <Logo className="origin-left scale-[0.85]" />

                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Fechar menu"
                  className="
                    grid
                    size-10
                    shrink-0
                    place-items-center
                    rounded-full
                    bg-white
                    text-[#28232E]
                    shadow-sm
                  "
                >
                  <X className="size-5" strokeWidth={2.4} />
                </button>
              </div>
            </div>

            {/* ==============================================
                PARTE QUE ROLA
            =============================================== */}
            <div className="flex-1 overflow-y-auto overscroll-contain">
              <nav className="px-5 py-5">
                {/* MENU */}
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9B8EA0]">
                  Menu
                </p>

                <div className="flex flex-col">
                  <Link
                    to="/"
                    onClick={() => setOpen(false)}
                    className="border-b border-[#F1ECF3] py-4 text-[15px] font-medium text-[#28232E]"
                    activeProps={{
                      className: "text-primary font-semibold",
                    }}
                  >
                    Início
                  </Link>

                  <Link
                    to="/produtos"
                    onClick={() => setOpen(false)}
                    className="border-b border-[#F1ECF3] py-4 text-[15px] font-medium text-[#28232E]"
                  >
                    Produtos
                  </Link>

                  <Link
                    to="/categoria/$slug"
                    params={{
                      slug: "mais-vendidos",
                    }}
                    onClick={() => setOpen(false)}
                    className="border-b border-[#F1ECF3] py-4 text-[15px] font-medium text-[#28232E]"
                  >
                    Mais Vendidos
                  </Link>

                  <Link
                    to="/categoria/$slug"
                    params={{
                      slug: "novidades",
                    }}
                    onClick={() => setOpen(false)}
                    className="border-b border-[#F1ECF3] py-4 text-[15px] font-medium text-[#28232E]"
                  >
                    Novidades
                  </Link>

                  <Link
                    to="/categoria/$slug"
                    params={{
                      slug: "ofertas",
                    }}
                    onClick={() => setOpen(false)}
                    className="border-b border-[#F1ECF3] py-4 text-[15px] font-medium text-[#28232E]"
                  >
                    Ofertas
                  </Link>
                </div>

                {/* CATEGORIAS */}
                <p className="mb-2 mt-8 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9B8EA0]">
                  Categorias
                </p>

                <div className="flex flex-col">
                  {dbCategories.map((category) => (
                    <Link
                      key={category.slug}
                      to="/categoria/$slug"
                      params={{
                        slug: category.slug,
                      }}
                      onClick={() => setOpen(false)}
                      className="
                          flex
                          items-center
                          justify-between
                          border-b
                          border-[#F1ECF3]
                          py-4
                          text-[15px]
                          text-[#28232E]
                          transition-colors
                          hover:text-primary
                        "
                    >
                      <span>{category.name}</span>

                      <span className="text-xl text-[#B7AABC]">›</span>
                    </Link>
                  ))}
                </div>

                {/* FLOR LEVE */}
                <p className="mb-2 mt-8 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9B8EA0]">
                  Flor Leve
                </p>

                <div className="flex flex-col">
                  <Link
                    to="/sobre"
                    onClick={() => setOpen(false)}
                    className="border-b border-[#F1ECF3] py-4 text-[15px] text-[#28232E]"
                  >
                    Sobre nós
                  </Link>

                  <Link
                    to="/contato"
                    onClick={() => setOpen(false)}
                    className="border-b border-[#F1ECF3] py-4 text-[15px] text-[#28232E]"
                  >
                    Contato
                  </Link>
                </div>
              </nav>

              {/* RODAPÉ MENU */}
            </div>
          </aside>
        </div>
      ) : null}
    </>
  );
}
