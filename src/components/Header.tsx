import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  Heart,
  Menu,
  Search,
  ShoppingBag,
  Truck,
  User,
  X,
} from "lucide-react";

import { Logo } from "@/components/Logo";
import { Input } from "@/components/ui/input";
import { categories } from "@/lib/catalog";
import { useStore } from "@/lib/store";
import { useAuth } from "@/lib/auth";

const benefitItems = [
  {
    icon: Truck,
    label: "Frete grátis para todo o Brasil",
  },
];

function CountBadge({ count }: { count: number }) {
  if (!count) return null;

  return (
    <span className="absolute -right-1 -top-1 grid min-w-5 place-items-center rounded-full bg-primary px-1 text-[0.62rem] font-semibold text-white">
      {count}
    </span>
  );
}

export function Header() {
  const navigate = useNavigate();

  const { cartCount, favorites } = useStore();
  const { user } = useAuth();

  const [term, setTerm] = useState("");
  const [open, setOpen] = useState(false);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();

    const q = term.trim();

    if (!q) return;

    setOpen(false);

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
      <header className="sticky top-0 z-40 border-b border-[#E5E1E8] bg-[rgba(255,253,252,0.96)] backdrop-blur-md">
        
        {/* BARRA FRETE */}
        <div className="bg-primary text-white">
          <div className="container-page flex items-center justify-center gap-3 py-2 text-[10px] font-medium sm:text-[11px]">
            {benefitItems.map(({ icon: Icon, label }) => (
              <div
                key={label}
                className="flex items-center gap-1.5"
              >
                <Icon className="size-3.5" />

                <span>{label}</span>
              </div>
            ))}
          </div>
        </div>

        {/* HEADER PRINCIPAL */}
        <div className="container-page flex items-center gap-4 py-4">
          
          {/* BOTÃO MOBILE */}
          <button
            type="button"
            className="
              grid
              size-10
              place-items-center
              rounded-full
              border
              border-[#E5E1E8]
              bg-white
              text-[#28232E]
              transition-all
              hover:bg-[#F8F3FF]
              lg:hidden
            "
            aria-label={open ? "Fechar menu" : "Abrir menu"}
            onClick={() => setOpen(true)}
          >
            <Menu className="size-5" />
          </button>

          {/* LOGO */}
          <Logo className="mr-auto lg:mr-0" />

          {/* BUSCA DESKTOP */}
          <form
            onSubmit={submit}
            className="ml-auto hidden max-w-md flex-1 lg:block"
            role="search"
          >
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#746C7C]" />

              <Input
                value={term}
                onChange={(e) => setTerm(e.target.value)}
                placeholder="Buscar produtos..."
                aria-label="Buscar produtos"
                className="rounded-full border-[#E5E1E8] bg-[#FFFDFC] pl-9"
              />
            </div>
          </form>

          {/* ÍCONES */}
          <div className="ml-auto flex items-center gap-1 lg:ml-0">
            
            <Link
              to="/favoritos"
              aria-label="Favoritos"
              className="relative grid size-10 place-items-center rounded-full border border-transparent text-[#28232E] transition-all hover:border-[#E5E1E8] hover:bg-[#F8F3FF]"
            >
              <Heart className="size-5" />

              <CountBadge count={favorites.length} />
            </Link>

            <Link
              to="/carrinho"
              aria-label="Sacola de compras"
              className="relative grid size-10 place-items-center rounded-full border border-transparent text-[#28232E] transition-all hover:border-[#E5E1E8] hover:bg-[#F8F3FF]"
            >
              <ShoppingBag className="size-5" />

              <CountBadge count={cartCount} />
            </Link>

            <Link
              to="/conta"
              aria-label={
                user
                  ? "Minha conta"
                  : "Entrar ou criar conta"
              }
              className="relative grid size-10 place-items-center rounded-full border border-transparent text-[#28232E] transition-all hover:border-[#E5E1E8] hover:bg-[#F8F3FF]"
            >
              <User className="size-5" />

              {user ? (
                <span className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full bg-primary ring-2 ring-[#FFFDFC]" />
              ) : null}
            </Link>
          </div>
        </div>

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
                  className:
                    "text-primary font-semibold",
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
                  className:
                    "text-primary font-semibold",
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
                to="/produtos"
                className="font-medium transition-colors hover:text-primary"
              >
                Ofertas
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
                Novidades
              </Link>
            </li>

            {categories.map((category) => (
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
              <Link
                to="/sobre"
                className="transition-colors hover:text-primary"
              >
                Sobre nós
              </Link>
            </li>

            <li>
              <Link
                to="/contato"
                className="transition-colors hover:text-primary"
              >
                Contato
              </Link>
            </li>
          </ul>
        </nav>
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
                  <X
                    className="size-5"
                    strokeWidth={2.4}
                  />
                </button>
              </div>

              {/* BUSCA MOBILE */}
              <form
                onSubmit={submit}
                role="search"
                className="
                  mt-4
                  flex
                  items-center
                  gap-2
                  rounded-full
                  border
                  border-[#E8DDE9]
                  bg-white
                  px-4
                  py-3
                  shadow-sm
                "
              >
                <Search className="size-4 shrink-0 text-[#7C6A78]" />

                <input
                  value={term}
                  onChange={(e) =>
                    setTerm(e.target.value)
                  }
                  placeholder="Buscar produtos..."
                  aria-label="Buscar produtos"
                  className="
                    w-full
                    bg-transparent
                    text-[15px]
                    text-[#1F1A1E]
                    placeholder:text-[#7C6A78]
                    focus:outline-none
                  "
                />
              </form>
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
                    onClick={() =>
                      setOpen(false)
                    }
                    className="border-b border-[#F1ECF3] py-4 text-[15px] font-medium text-[#28232E]"
                    activeProps={{
                      className:
                        "text-primary font-semibold",
                    }}
                  >
                    Início
                  </Link>

                  <Link
                    to="/produtos"
                    onClick={() =>
                      setOpen(false)
                    }
                    className="border-b border-[#F1ECF3] py-4 text-[15px] font-medium text-[#28232E]"
                  >
                    Produtos
                  </Link>

                  <Link
                    to="/categoria/$slug"
                    params={{
                      slug: "mais-vendidos",
                    }}
                    onClick={() =>
                      setOpen(false)
                    }
                    className="border-b border-[#F1ECF3] py-4 text-[15px] font-medium text-[#28232E]"
                  >
                    Mais Vendidos
                  </Link>

                  <Link
                    to="/produtos"
                    onClick={() =>
                      setOpen(false)
                    }
                    className="border-b border-[#F1ECF3] py-4 text-[15px] font-medium text-[#28232E]"
                  >
                    Ofertas
                  </Link>

                  <Link
                    to="/categoria/$slug"
                    params={{
                      slug: "mais-vendidos",
                    }}
                    onClick={() =>
                      setOpen(false)
                    }
                    className="border-b border-[#F1ECF3] py-4 text-[15px] font-medium text-[#28232E]"
                  >
                    Novidades
                  </Link>
                </div>

                {/* CATEGORIAS */}
                <p className="mb-2 mt-8 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9B8EA0]">
                  Categorias
                </p>

                <div className="flex flex-col">
                  {categories.map(
                    (category) => (
                      <Link
                        key={
                          category.slug
                        }
                        to="/categoria/$slug"
                        params={{
                          slug:
                            category.slug,
                        }}
                        onClick={() =>
                          setOpen(false)
                        }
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
                        <span>
                          {category.name}
                        </span>

                        <span className="text-xl text-[#B7AABC]">
                          ›
                        </span>
                      </Link>
                    ),
                  )}
                </div>

                {/* FLOR LEVE */}
                <p className="mb-2 mt-8 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9B8EA0]">
                  Flor Leve
                </p>

                <div className="flex flex-col">
                  <Link
                    to="/sobre"
                    onClick={() =>
                      setOpen(false)
                    }
                    className="border-b border-[#F1ECF3] py-4 text-[15px] text-[#28232E]"
                  >
                    Sobre nós
                  </Link>

                  <Link
                    to="/contato"
                    onClick={() =>
                      setOpen(false)
                    }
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