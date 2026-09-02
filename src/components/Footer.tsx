import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Facebook, Instagram, MessageCircle, Music2 } from "lucide-react";
import { Logo } from "@/components/Logo";
import type { Category } from "@/lib/catalog";
import { getPublicCategories } from "@/lib/catalog-db";
import {
  getSocialUrl,
  getStoreSettings,
  getWhatsAppUrl,
  type StoreSettings,
} from "@/lib/settings-db";

export function Footer() {
  const [settings, setSettings] = useState<StoreSettings | null>(null);
  const [dbCategories, setDbCategories] = useState<Category[]>([]);

  useEffect(() => {
    getStoreSettings()
      .then(setSettings)
      .catch(() => setSettings(null));
  }, []);

  useEffect(() => {
    getPublicCategories()
      .then(setDbCategories)
      .catch(() => setDbCategories([]));
  }, []);

  const storeName = settings?.storeName || "Flor Leve";
  const socials = [
    settings?.instagram && {
      href: getSocialUrl(settings.instagram, "instagram"),
      label: "Instagram",
      icon: Instagram,
    },
    settings?.tiktok && {
      href: getSocialUrl(settings.tiktok, "tiktok"),
      label: "TikTok",
      icon: Music2,
    },
    settings?.facebook && {
      href: getSocialUrl(settings.facebook, "facebook"),
      label: "Facebook",
      icon: Facebook,
    },
  ].filter(Boolean) as { href: string; label: string; icon: typeof Instagram }[];

  return (
    <footer className="bg-[#28232E] text-white">
      <div className="container-page grid gap-10 py-14 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
        <div className="space-y-4">
          <Logo light loading="lazy" />
          <p className="max-w-xs text-sm text-[#D9D3DE]">
            {settings?.aboutText ||
              `${storeName} — beleza, autocuidado e rotina feminina com produtos selecionados para te acompanhar todos os dias.`}
          </p>

          {socials.length ? (
            <div className="flex gap-3 pt-1">
              {socials.map((s) => (
                <a
                  key={s.label}
                  href={s.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={s.label}
                  className="text-[#D9D3DE] transition-colors hover:text-white"
                >
                  <s.icon className="size-5" />
                </a>
              ))}
            </div>
          ) : null}

          {settings?.whatsapp || settings?.email ? (
            <ul className="space-y-1 text-xs text-[#D9D3DE]">
              {settings?.whatsapp ? (
                <li>
                  <a
                    href={getWhatsAppUrl(settings.whatsapp)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 transition-colors hover:text-white"
                  >
                    <MessageCircle className="size-3.5" /> WhatsApp
                  </a>
                </li>
              ) : null}
              {settings?.email ? (
                <li>
                  <a
                    href={`mailto:${settings.email}`}
                    className="transition-colors hover:text-white"
                  >
                    {settings.email}
                  </a>
                </li>
              ) : null}
            </ul>
          ) : null}
        </div>

        <nav aria-label="Categorias" className="space-y-3">
          <h3 className="text-sm font-semibold text-white">Categorias</h3>
          <ul className="space-y-2 text-sm text-[#D9D3DE]">
            {dbCategories.map((c) => (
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
          <p>
            © {new Date().getFullYear()} {storeName}. Todos os direitos reservados.
          </p>
          <p>Feito com cuidado, no seu tempo.</p>
        </div>
      </div>
    </footer>
  );
}
