import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Facebook, Instagram, LockKeyhole, MessageCircle, Music2, ShieldCheck } from "lucide-react";
import { Logo } from "@/components/Logo";
import type { Category } from "@/lib/catalog";
import { getPublicCategories } from "@/lib/catalog-db";
import {
  getSocialUrl,
  getStoreSettings,
  getWhatsAppUrl,
  type StoreSettings,
} from "@/lib/settings-db";

const paymentMethods = [
  "Pix",
  "Visa",
  "Mastercard",
  "Elo",
  "American Express",
  "Hipercard",
  "Boleto",
];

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

      <section
        className="w-full border-t border-white/10 bg-[#28232E] text-white"
        aria-label="Informações institucionais e segurança"
      >
        <div className="container-page pt-6 text-center text-xs leading-5 text-white/60 sm:pt-7">
          <p className="mx-auto max-w-4xl">
            Preços e condições de pagamento exclusivos para compras neste site oficial, podendo
            variar com o tempo da oferta. Evite comprar produtos mais baratos ou de outras lojas,
            pois você pode estar sendo enganado(a) por um golpista. Caso você compre os mesmos
            produtos em outras lojas, não nos responsabilizamos por quaisquer problemas.
          </p>
        </div>

        <div className="container-page grid gap-7 py-7 text-center sm:py-8 lg:grid-cols-[1fr_auto_1fr] lg:items-center lg:text-left">
          <div>
            <h2 className="text-sm font-semibold text-white">Nós aceitamos</h2>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 lg:justify-start">
              {paymentMethods.map((label) => (
                <span key={label} className="text-[0.7rem] font-semibold text-white/75">
                  {label}
                </span>
              ))}
            </div>
          </div>

          <div className="text-sm text-white/85 lg:text-center">
            <p className="font-semibold text-white">
              © 2026 Flor Leve. Todos os direitos reservados.
            </p>
          </div>

          <div className="lg:text-right">
            <h2 className="text-sm font-semibold text-white">Compra segura</h2>
            <div className="mt-3 flex flex-wrap justify-center gap-x-5 gap-y-2 lg:justify-end">
              <div className="inline-flex items-center gap-2 text-xs text-white/75">
                <LockKeyhole className="size-4 text-white" aria-hidden="true" />
                <span>
                  <span className="block text-white">Ambiente seguro</span>
                </span>
              </div>
              <div className="inline-flex items-center gap-2 text-xs text-white/75">
                <ShieldCheck className="size-4 text-white" aria-hidden="true" />
                <span>
                  <span className="block text-white">Dados protegidos</span>
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>
    </footer>
  );
}
