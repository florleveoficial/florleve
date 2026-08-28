import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Heart, Menu, Search, ShieldCheck, ShoppingBag, Sparkles, Truck, User, X } from "lucide-react";
import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { categories } from "@/lib/catalog";
import { useStore } from "@/lib/store";
import { useAuth } from "@/lib/auth";

const benefitItems = [
  { icon: Truck, label: "Frete grátis para todo o Brasil" },
  { icon: ShieldCheck, label: "Compra segura" },
  { icon: Sparkles, label: "Trocas em até 7 dias" },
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
    navigate({ to: "/busca", search: { q } });
  };

  return (
    <header className="sticky top-0 z-50 border-b border-[#E5E1E8] bg-[rgba(255,253,252,0.96)] backdrop-blur-md">
      <div className="bg-primary text-white">
        <div className="container-page flex items-center justify-center gap-3 py-2 text-[10px] font-medium sm:text-[11px]">
          {benefitItems.map(({ icon: Icon, label }) => (
            <div key={label} className="flex items-center gap-1.5">
              <Icon className="size-3.5" />
              <span>{label}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="container-page flex items-center gap-4 py-4">
        <button
          type="button"
          className="grid size-10 place-items-center rounded-full border border-[#E5E1E8] bg-white text-[#28232E] transition-all hover:bg-[#F8F3FF] lg:hidden"
          aria-label={open ? "Fechar menu" : "Abrir menu"}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>

        <Logo className="mr-auto lg:mr-0" />

        <form onSubmit={submit} className="ml-auto hidden max-w-md flex-1 lg:block" role="search">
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
            aria-label={user ? "Minha conta" : "Entrar ou criar conta"}
            className="relative grid size-10 place-items-center rounded-full border border-transparent text-[#28232E] transition-all hover:border-[#E5E1E8] hover:bg-[#F8F3FF]"
          >
            <User className="size-5" />
            {user ? (
              <span className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full bg-primary ring-2 ring-[#FFFDFC]" />
            ) : null}
          </Link>
        </div>
      </div>

      <nav aria-label="Categorias" className="hidden border-t border-[#E5E1E8] bg-[#FFFDFC] lg:block">
        <ul className="container-page flex items-center gap-7 py-3 text-sm text-[#28232E]">
          <li>
            <Link to="/" className="font-medium transition-colors hover:text-primary" activeProps={{ className: "text-primary font-semibold" }}>
              Início
            </Link>
          </li>
          <li>
            <Link to="/produtos" className="font-medium transition-colors hover:text-primary" activeProps={{ className: "text-primary font-semibold" }}>
              Produtos
            </Link>
          </li>
          <li>
            <Link
              to="/categoria/$slug"
              params={{ slug: "mais-vendidos" }}
              className="font-medium transition-colors hover:text-primary"
              activeProps={{ className: "text-primary font-semibold" }}
            >
              Mais Vendidos
            </Link>
          </li>
          <li>
            <Link to="/produtos" className="font-medium transition-colors hover:text-primary" activeProps={{ className: "text-primary font-semibold" }}>
              Ofertas
            </Link>
          </li>
          <li>
            <Link
              to="/categoria/$slug"
              params={{ slug: "mais-vendidos" }}
              className="font-medium transition-colors hover:text-primary"
              activeProps={{ className: "text-primary font-semibold" }}
            >
              Novidades
            </Link>
          </li>
          {categories.map((c) => (
            <li key={c.slug}>
              <Link
                to="/categoria/$slug"
                params={{ slug: c.slug }}
                className="transition-colors hover:text-primary"
                activeProps={{ className: "text-primary font-semibold" }}
              >
                {c.name}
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

      {open ? (
        <div className="fixed inset-0 z-50 bg-[#28232E]/20 backdrop-blur-[2px] lg:hidden" onClick={() => setOpen(false)}>
          <aside
            className="ml-auto h-full w-[85vw] max-w-sm border-l border-[#E5E1E8] bg-white p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-5">
              <Logo />
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="grid size-9 place-items-center rounded-full border border-[#E5E1E8] text-[#28232E]"
                aria-label="Fechar menu"
              >
                <X className="size-4" />
              </button>
            </div>

            <form onSubmit={submit} role="search" className="pb-4">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#746C7C]" />
                <Input
                  value={term}
                  onChange={(e) => setTerm(e.target.value)}
                  placeholder="Buscar produtos..."
                  aria-label="Buscar produtos"
                  className="rounded-full pl-9"
                />
              </div>
            </form>

            <ul className="space-y-2 text-sm text-[#28232E]">
              <li>
                <Link to="/produtos" onClick={() => setOpen(false)} className="block rounded-xl px-3 py-2.5 hover:bg-[#F8F3FF]">
                  Produtos
                </Link>
              </li>
              {categories.map((c) => (
                <li key={c.slug}>
                  <Link
                    to="/categoria/$slug"
                    params={{ slug: c.slug }}
                    onClick={() => setOpen(false)}
                    className="block rounded-xl px-3 py-2.5 hover:bg-[#F8F3FF]"
                  >
                    {c.name}
                  </Link>
                </li>
              ))}
              <li>
                <Link to="/sobre" onClick={() => setOpen(false)} className="block rounded-xl px-3 py-2.5 hover:bg-[#F8F3FF]">
                  Sobre nós
                </Link>
              </li>
              <li>
                <Link to="/contato" onClick={() => setOpen(false)} className="block rounded-xl px-3 py-2.5 hover:bg-[#F8F3FF]">
                  Contato
                </Link>
              </li>
              <li>
                <Link to="/conta" onClick={() => setOpen(false)} className="block rounded-xl px-3 py-2.5 hover:bg-[#F8F3FF]">
                  {user ? "Minha conta" : "Entrar / Criar conta"}
                </Link>
              </li>
            </ul>

            <Button asChild className="mt-6 w-full">
              <Link to="/carrinho" onClick={() => setOpen(false)}>
                Ver sacola
              </Link>
            </Button>
          </aside>
        </div>
      ) : null}
    </header>
  );
}
