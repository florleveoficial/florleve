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
        <div className="fixed inset-0 z-50 bg-[#F2EDF6]/70 backdrop-blur-[1px] lg:hidden" onClick={() => setOpen(false)}>
          <aside
            className="flex h-auto flex-col bg-[#F5E9F5] px-3 pb-3 pt-2 shadow-[0_6px_20px_rgba(0,0,0,0.08)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 px-1">
              <div className="flex-1">
                <Logo className="scale-[0.8]" />
              </div>

              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Fechar menu"
                className="grid size-10 place-items-center rounded-full bg-white text-[#1f1a1e] shadow-sm"
              >
                <X className="size-5" strokeWidth={2.4} />
              </button>
            </div>

            <div className="mt-3 rounded-full border border-[#E8DDE9] bg-white px-3 py-3 shadow-sm">
              <form onSubmit={submit} role="search" className="flex items-center gap-2">
                <Search className="size-4 text-[#7C6A78]" />
                <input
                  value={term}
                  onChange={(e) => setTerm(e.target.value)}
                  placeholder="Buscar produtos..."
                  aria-label="Buscar produtos"
                  className="w-full bg-transparent text-[15px] text-[#1f1a1e] placeholder:text-[#7C6A78] focus:outline-none"
                />
              </form>
            </div>
          </aside>
        </div>
      ) : null}
    </header>
  );
}
