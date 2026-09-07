import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation } from "@tanstack/react-router";
import {
  BarChart3,
  BadgePercent,
  Calculator,
  Crown,
  Download,
  Factory,
  FolderTree,
  LayoutDashboard,
  Menu,
  MessageCircle,
  Package,
  Plug,
  ScrollText,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Star,
  Store,
  Tag,
  Users,
  X,
} from "lucide-react";
import { cn } from "@florleve/shared/lib/utils";
import { useAuth } from "@florleve/shared/lib/auth";
import { RequireAdmin } from "@/components/admin/RequireAdmin";
import { DROPSHIPPING_ENABLED } from "@florleve/shared/lib/features";

type NavItem = {
  label: string;
  href: string;
  icon: typeof LayoutDashboard;
};

type NavGroup = {
  label?: string;
  items: NavItem[];
};

const navGroups: NavGroup[] = [
  {
    items: [{ label: "Dashboard", href: "/admin", icon: LayoutDashboard }],
  },
  {
    label: "Gestão",
    items: [
      { label: "Produtos", href: "/admin/produtos", icon: Package },
      { label: "Categorias", href: "/admin/categorias", icon: FolderTree },
      { label: "Order Bump", href: "/admin/order-bumps", icon: BadgePercent },
    ],
  },
  {
    label: "Vendas",
    items: [
      { label: "Pedidos", href: "/admin/pedidos", icon: ShoppingBag },
      { label: "Atendimento", href: "/admin/atendimento", icon: MessageCircle },
      { label: "Clientes", href: "/admin/clientes", icon: Users },
      { label: "Cupons", href: "/admin/cupons", icon: Tag },
    ],
  },
  {
    label: "Dropshipping",
    items: [
      { label: "Fornecedores", href: "/admin/fornecedores", icon: Factory },
      { label: "Importar produto", href: "/admin/importar", icon: Download },
      { label: "Precificação", href: "/admin/precificacao", icon: Calculator },
      { label: "Integrações", href: "/admin/integracoes", icon: Plug },
      { label: "Logs", href: "/admin/logs", icon: ScrollText },
    ],
  },
  {
    label: "Conteúdo",
    items: [
      { label: "Avaliações de produto", href: "/admin/avaliacoes", icon: Star },
      { label: "Avaliações na página inicial", href: "/admin/avaliacoes-loja", icon: Star },
    ],
  },
  {
    label: "Sistema",
    items: [{ label: "Configurações", href: "/admin/configuracoes", icon: Settings }],
  },
];

function SidebarItem({ item, active }: { item: NavItem; active: boolean }) {
  const Icon = item.icon;

  return (
    <Link
      to={item.href}
      className={cn(
        "group flex items-center gap-3 rounded-lg px-3 py-2 text-[13px] font-medium transition-colors",
        active
          ? "bg-[#F3E8FF] text-[#6D28D9]"
          : "text-[#4B4656] hover:bg-[#F7F3FB] hover:text-[#2B1F36]",
      )}
    >
      <Icon className={cn("size-4", active ? "text-[#6D28D9]" : "text-[#666076]")} />
      <span>{item.label}</span>
    </Link>
  );
}

export function AdminLayout({ children }: { children: ReactNode }) {
  const location = useLocation();
  const { displayName, signOut } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const visibleNavGroups = DROPSHIPPING_ENABLED
    ? navGroups
    : navGroups.filter((g) => g.label !== "Dropshipping");

  // Drawer mobile: trava o scroll da página atrás e restaura ao fechar.
  useEffect(() => {
    if (!sidebarOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [sidebarOpen]);

  // Trocar de rota fecha o drawer mobile.
  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  return (
    <RequireAdmin>
      <div className="min-h-screen bg-[#F7F5F9] text-[#1D1921]">
        <div className="flex min-h-screen">
          <aside
            className={cn(
              "fixed inset-y-0 left-0 z-40 w-[260px] border-r border-[#E9E1F1] bg-white transition-transform max-lg:h-dvh lg:static lg:translate-x-0",
              sidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0",
            )}
          >
            <div className="flex h-full flex-col px-4 py-5 max-lg:min-h-0">
              <div className="mb-8 flex shrink-0 items-center justify-between gap-3 px-2 max-lg:mb-5">
                <div className="flex items-center gap-3">
                  <div className="grid size-9 place-items-center rounded-xl bg-[#F3E8FF] text-[#6D28D9] shadow-sm">
                    <Crown className="size-4" />
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#7D728A]">
                      Flor Leve
                    </p>
                    <p className="text-sm font-semibold text-[#1D1921]">Admin</p>
                  </div>
                </div>
                <button
                  type="button"
                  className="grid size-8 place-items-center rounded-lg border border-[#E9E1F1] text-[#4B4656] lg:hidden"
                  aria-label="Fechar menu"
                  onClick={() => setSidebarOpen(false)}
                >
                  <X className="size-4" />
                </button>
              </div>

              <nav className="space-y-5 max-lg:min-h-0 max-lg:flex-1 max-lg:overflow-x-hidden max-lg:overflow-y-auto max-lg:pb-[calc(24px+env(safe-area-inset-bottom))] max-lg:[-webkit-overflow-scrolling:touch]">
                {visibleNavGroups.map((group) => (
                  <div key={group.label ?? "top"}>
                    {group.label ? (
                      <p className="mb-1 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#B0A6BC]">
                        {group.label}
                      </p>
                    ) : null}
                    <div className="space-y-0.5">
                      {group.items.map((item) => (
                        <SidebarItem
                          key={item.href}
                          item={item}
                          active={
                            location.pathname === item.href ||
                            location.pathname.startsWith(`${item.href}/`)
                          }
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </nav>

              <div className="mt-auto shrink-0 space-y-2 border-t border-[#EFE8F7] pt-4">
                <a
                  href="https://www.florleve.com.br"
                  className="flex items-center gap-3 rounded-2xl px-3 py-2.5 text-sm font-medium text-[#4B4656] transition-colors hover:bg-[#F7F3FB] hover:text-[#2B1F36]"
                >
                  <Store className="size-4 text-[#666076]" />
                  Ver loja
                </a>
                <button
                  type="button"
                  onClick={() => void signOut()}
                  className="flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-sm font-medium text-[#4B4656] transition-colors hover:bg-[#F7F3FB] hover:text-[#2B1F36]"
                >
                  <ShieldCheck className="size-4 text-[#666076]" />
                  Sair
                </button>
              </div>
            </div>
          </aside>

          <div className="min-w-0 flex-1 overflow-x-hidden">
            <header className="sticky top-0 z-20 border-b border-[#E9E1F1] bg-white/90 backdrop-blur-md">
              <div className="flex items-center justify-between gap-4 px-4 py-3 sm:px-6">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    className="grid size-9 place-items-center rounded-lg border border-[#E9E1F1] text-[#4B4656] lg:hidden"
                    aria-label="Abrir menu"
                    onClick={() => setSidebarOpen(true)}
                  >
                    <Menu className="size-4" />
                  </button>

                  <div className="hidden text-sm text-[#6D7280] md:block">
                    <span className="font-medium text-[#1D1921]">Admin</span>
                    <span className="mx-2 text-[#AD9DB7]">/</span>
                    <span>
                      {location.pathname === "/admin" || location.pathname === "/admin/dashboard"
                        ? "Dashboard"
                        : "Painel"}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-2 rounded-full border border-[#E9E1F1] bg-white px-2 py-1">
                    <div className="grid size-8 place-items-center rounded-full bg-[#F3E8FF] text-[11px] font-semibold text-[#6D28D9]">
                      {displayName.slice(0, 2).toUpperCase()}
                    </div>
                    <span className="hidden pr-1 text-sm font-medium text-[#1D1921] sm:block">
                      {displayName}
                    </span>
                  </div>
                </div>
              </div>
            </header>

            <main className="p-4 sm:p-6">{children}</main>
          </div>
        </div>
      </div>
    </RequireAdmin>
  );
}

export function PageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
      <div>
        <h1 className="text-2xl font-semibold text-[#1D1921]">{title}</h1>
        <p className="mt-1 text-sm text-[#6D7280]">{description}</p>
      </div>
      {action ? <div>{action}</div> : null}
    </div>
  );
}

export function StatCard({
  title,
  value,
  hint,
  icon: Icon,
}: {
  title: string;
  value: string;
  hint: string;
  icon: typeof BarChart3;
}) {
  return (
    <div className="rounded-xl border border-[#ECE7F2] bg-white p-4">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-[#6D7280]">{title}</span>
        <div className="grid size-9 place-items-center rounded-lg bg-[#F6F1FB] text-[#6D28D9]">
          <Icon className="size-4" />
        </div>
      </div>
      <p className="mt-3 text-2xl font-semibold text-[#1D1921]">{value}</p>
      <p className="mt-1 text-xs text-[#8A8299]">{hint}</p>
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: typeof BarChart3;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-[#E3DCEB] bg-white px-6 py-14 text-center">
      <div className="grid size-12 place-items-center rounded-full bg-[#F6F1FB] text-[#8A6FC9]">
        <Icon className="size-5" />
      </div>
      <div>
        <p className="font-medium text-[#1D1921]">{title}</p>
        <p className="mt-1 max-w-md text-sm text-[#8A8299]">{description}</p>
      </div>
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const palette: Record<string, string> = {
    ativo: "bg-[#ECFDF5] text-[#047857] border-[#BBF7D0]",
    rascunho: "bg-[#F3F4F6] text-[#4B5563] border-[#E5E7EB]",
    inativo: "bg-[#FEE2E2] text-[#B91C1C] border-[#FECACA]",
    esgotado: "bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]",
    "em estoque": "bg-[#ECFDF5] text-[#047857] border-[#BBF7D0]",
    disponível: "bg-[#ECFDF5] text-[#047857] border-[#BBF7D0]",
    "estoque baixo": "bg-[#FFFBEB] text-[#A16207] border-[#FDE68A]",
    baixo: "bg-[#FFFBEB] text-[#A16207] border-[#FDE68A]",
    pago: "bg-[#ECFDF5] text-[#047857] border-[#BBF7D0]",
    pendente: "bg-[#FFF7ED] text-[#C2410C] border-[#FED7AA]",
    enviado: "bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]",
    aguardando: "bg-[#F3F4F6] text-[#4B5563] border-[#E5E7EB]",
    aprovado: "bg-[#ECFDF5] text-[#047857] border-[#BBF7D0]",
    rejeitado: "bg-[#FEE2E2] text-[#B91C1C] border-[#FECACA]",
    expirado: "bg-[#F3F4F6] text-[#4B5563] border-[#E5E7EB]",
  };

  const cls = palette[status.toLowerCase()] ?? "bg-[#F3E8FF] text-[#6D28D9] border-[#E9D5FF]";

  return (
    <span
      className={cn("inline-flex rounded-full border px-2.5 py-1 text-[11px] font-medium", cls)}
    >
      {status}
    </span>
  );
}
