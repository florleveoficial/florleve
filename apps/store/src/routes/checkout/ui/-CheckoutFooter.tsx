import { useState, useEffect } from "react";
import { Link } from "@tanstack/react-router";
import { getStoreSettings, getWhatsAppUrl, type StoreSettings } from "@florleve/shared/lib/settings-db";

export function CheckoutFooter() {
  const [settings, setSettings] = useState<StoreSettings | null>(null);

  useEffect(() => {
    getStoreSettings()
      .then(setSettings)
      .catch(() => setSettings(null));
  }, []);

  const whatsappUrl = settings?.whatsapp ? getWhatsAppUrl(settings.whatsapp) : "";
  return (
    <footer className="w-full max-w-full overflow-hidden bg-[#28232E] text-white">
      <div className="container-page mx-auto flex max-w-3xl flex-col items-center px-4 py-9 text-center sm:px-6 sm:py-11">
        <h2 className="font-sans text-sm font-semibold tracking-[0.08em] text-[#F5EFFF]">
          Formas de pagamento
        </h2>

        <div className="relative mt-4 h-12 w-full max-w-[370px] overflow-hidden sm:h-[54px]">
          <img
            src="/banner-cke.png"
            alt="American Express, Visa, Mastercard, Elo, Hipercard e Pix"
            className="absolute inset-0 h-full w-full object-cover object-[center_54%]"
          />
        </div>

        <div className="mt-7 space-y-1 text-xs leading-relaxed text-[#E8DFEF] sm:mt-8 sm:text-sm">
          <p>
            © {new Date().getFullYear()} {settings?.storeName || "Flor Leve"}. Todos os direitos
            reservados.
          </p>
          {settings?.whatsapp || settings?.email ? (
            <p className="flex flex-wrap justify-center gap-x-3 gap-y-1">
              {settings.whatsapp && whatsappUrl ? (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="transition-colors hover:text-white hover:underline"
                >
                  WhatsApp: {settings.whatsapp}
                </a>
              ) : null}
              {settings.email ? (
                <a
                  href={`mailto:${settings.email}`}
                  className="transition-colors hover:text-white hover:underline"
                >
                  E-mail: {settings.email}
                </a>
              ) : null}
            </p>
          ) : null}
        </div>

        <nav
          aria-label="Links do checkout"
          className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 border-t border-white/10 pt-5 text-xs text-[#E8DFEF] sm:mt-7 sm:pt-6 sm:text-sm"
        >
          <Link to="/contato" className="transition-colors hover:text-white hover:underline">
            Contato
          </Link>
          <Link
            to="/politica-de-privacidade"
            className="transition-colors hover:text-white hover:underline"
          >
            Privacidade
          </Link>
          <Link to="/termos-de-uso" className="transition-colors hover:text-white hover:underline">
            Termos
          </Link>
          <Link to="/carrinho" className="transition-colors hover:text-white hover:underline">
            Sacola
          </Link>
        </nav>
      </div>
    </footer>
  );
}
