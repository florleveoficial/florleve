import { Link } from "@tanstack/react-router";
import { Logo } from "@/components/Logo";
import { categories } from "@/lib/catalog";

export function Footer() {
  return (
    <footer className="mt-24 bg-[#28232E] text-white">
      <div className="container-page grid gap-10 py-14 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
        <div className="space-y-4">
          <Logo light />
          <p className="max-w-xs text-sm text-[#D9D3DE]">
            Flor Leve — beleza, autocuidado e rotina feminina com produtos selecionados para te
            acompanhar todos os dias.
          </p>
        </div>

        <nav aria-label="Categorias" className="space-y-3">
          <h3 className="text-sm font-semibold text-white">Categorias</h3>
          <ul className="space-y-2 text-sm text-[#D9D3DE]">
            {categories.map((c) => (
              <li key={c.slug}>
                <Link
                  to="/categoria/$slug"
                  params={{ slug: c.slug }}
                  className="transition-colors hover:text-[#EDE9FE]"
                >
                  {c.name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <nav aria-label="Institucional" className="space-y-3">
          <h3 className="text-sm font-semibold text-white">Institucional</h3>
          <ul className="space-y-2 text-sm text-[#D9D3DE]">
            <li>
              <Link to="/sobre" className="transition-colors hover:text-[#EDE9FE]">
                Sobre nós
              </Link>
            </li>
            <li>
              <Link to="/avaliacoes" className="transition-colors hover:text-[#EDE9FE]">
                Avaliações
              </Link>
            </li>
            <li>
              <Link to="/contato" className="transition-colors hover:text-[#EDE9FE]">
                Contato
              </Link>
            </li>
            <li>
              <Link to="/produtos" className="transition-colors hover:text-[#EDE9FE]">
                Todos os produtos
              </Link>
            </li>
          </ul>
        </nav>

        <nav aria-label="Minha conta" className="space-y-3">
          <h3 className="text-sm font-semibold text-white">Minha conta</h3>
          <ul className="space-y-2 text-sm text-[#D9D3DE]">
            <li>
              <Link to="/favoritos" className="transition-colors hover:text-[#EDE9FE]">
                Favoritos
              </Link>
            </li>
            <li>
              <Link to="/carrinho" className="transition-colors hover:text-[#EDE9FE]">
                Sacola
              </Link>
            </li>
            <li>
              <Link to="/busca" className="transition-colors hover:text-[#EDE9FE]">
                Buscar
              </Link>
            </li>
          </ul>
        </nav>

        <nav aria-label="Ajuda e políticas" className="space-y-3">
          <h3 className="text-sm font-semibold text-white">Ajuda e Políticas</h3>
          <ul className="space-y-2 text-sm text-[#D9D3DE]">
            <li>
              <Link to="/termos-de-uso" className="transition-colors hover:text-[#EDE9FE]">
                Termos de Uso
              </Link>
            </li>
            <li>
              <Link to="/trocas-e-devolucoes" className="transition-colors hover:text-[#EDE9FE]">
                Trocas e Devoluções
              </Link>
            </li>
            <li>
              <Link to="/politica-de-pagamento" className="transition-colors hover:text-[#EDE9FE]">
                Política de Pagamento
              </Link>
            </li>
            <li>
              <Link
                to="/politica-de-privacidade"
                className="transition-colors hover:text-[#EDE9FE]"
              >
                Política de Privacidade
              </Link>
            </li>
            <li>
              <Link to="/politica-de-entrega" className="transition-colors hover:text-[#EDE9FE]">
                Política de Entrega
              </Link>
            </li>
            <li>
              <Link to="/rastrear-pedido" className="transition-colors hover:text-[#EDE9FE]">
                Rastrear Pedido
              </Link>
            </li>
          </ul>
        </nav>
      </div>

      <div className="border-t border-white/10">
        <div className="container-page flex flex-col items-center justify-between gap-2 py-6 text-xs text-[#D9D3DE] sm:flex-row">
          <p>© {new Date().getFullYear()} Flor Leve. Todos os direitos reservados.</p>
          <p>Feito com cuidado, no seu tempo.</p>
        </div>
      </div>
    </footer>
  );
}
