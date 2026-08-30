import { useState, type ReactNode } from "react";
import { Link, useLocation } from "@tanstack/react-router";
import {
  BarChart3,
  Bell,
  Boxes,
  ChevronRight,
  Crown,
  CreditCard,
  FolderTree,
  LayoutDashboard,
  Menu,
  Package,
  PackageCheck,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Star,
  Store,
  Tag,
  Users,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth";

const navItems = [
  { label: "Dashboard", href: "/admin", icon: LayoutDashboard },
  { label: "Produtos", href: "/admin/produtos", icon: Package },
  { label: "Categorias", href: "/admin/categorias", icon: FolderTree },
  { label: "Coleções", href: "/admin/colecoes", icon: Boxes },
  { label: "Estoque", href: "/admin/estoque", icon: PackageCheck },
  { label: "Pedidos", href: "/admin/pedidos", icon: ShoppingBag },
  { label: "Cupons", href: "/admin/cupons", icon: Tag },
  { label: "Clientes", href: "/admin/clientes", icon: Users },
  { label: "Avaliações", href: "/admin/avaliacoes", icon: Star },
  { label: "Banners", href: "/admin/banners", icon: Sparkles },
  { label: "Configurações", href: "/admin/configuracoes", icon: Settings },
] as const;

function SidebarItem({ item, active }: { item: (typeof navItems)[number]; active: boolean }) {
  const Icon = item.icon;

  return (
    <Link
      to={item.href}
      className={cn(
        "group flex items-center gap-3 rounded-2xl px-3 py-2.5 text-sm font-medium transition-colors",
        active
          ? "bg-[#F3E8FF] text-[#6D28D9] shadow-[0_4px_14px_rgba(109,40,217,0.06)]"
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

  return (
    <div className="min-h-screen bg-[#F7F5F9] text-[#1D1921]">
      <div className="flex min-h-screen">
        <aside
          className={cn(
            "fixed inset-y-0 left-0 z-40 w-[260px] border-r border-[#E9E1F1] bg-white transition-transform lg:static lg:translate-x-0",
            sidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0",
          )}
        >
          <div className="flex h-full flex-col px-4 py-5">
            <div className="mb-8 flex items-center justify-between gap-3 px-2">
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

            <nav className="space-y-1.5">
              {navItems.map((item) => (
                <SidebarItem
                  key={item.href}
                  item={item}
                  active={
                    location.pathname === item.href || location.pathname.startsWith(`${item.href}/`)
                  }
                />
              ))}
            </nav>

            <div className="mt-auto space-y-2 border-t border-[#EFE8F7] pt-4">
              <Link
                to="/"
                className="flex items-center gap-3 rounded-2xl px-3 py-2.5 text-sm font-medium text-[#4B4656] transition-colors hover:bg-[#F7F3FB] hover:text-[#2B1F36]"
              >
                <Store className="size-4 text-[#666076]" />
                Ver loja
              </Link>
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

        <div className="flex-1">
          <header className="sticky top-0 z-20 border-b border-[#E9E1F1] bg-white/90 backdrop-blur-md">
            <div className="flex items-center justify-between gap-4 px-4 py-4 sm:px-6">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  className="grid size-10 place-items-center rounded-xl border border-[#E9E1F1] text-[#4B4656] lg:hidden"
                  aria-label="Abrir menu"
                  onClick={() => setSidebarOpen(true)}
                >
                  <Menu className="size-4" />
                </button>

                <div className="hidden text-sm text-[#6D7280] md:block">
                  <span className="font-medium text-[#1D1921]">Admin</span>
                  <span className="mx-2 text-[#AD9DB7]">/</span>
                  <span>{location.pathname === "/admin" ? "Dashboard" : "Painel"}</span>
                </div>
              </div>

              <div className="hidden flex-1 items-center justify-center px-4 lg:flex">
                <div className="relative w-full max-w-md">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#7D728A]" />
                  <input
                    aria-label="Buscar no painel"
                    placeholder="Buscar no painel..."
                    className="w-full rounded-full border border-[#E9E1F1] bg-[#FAF8FC] py-2.5 pl-10 pr-4 text-sm text-[#1D1921] outline-none transition focus:border-[#C5B0FD]"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 sm:gap-3">
                <button
                  type="button"
                  className="relative grid size-10 place-items-center rounded-full border border-[#E9E1F1] bg-white text-[#4B4656]"
                  aria-label="Notificações"
                >
                  <Bell className="size-4" />
                  <span className="absolute right-2 top-2 size-2 rounded-full bg-[#6D28D9]" />
                </button>

                <div className="flex items-center gap-3 rounded-full border border-[#E9E1F1] bg-white px-2 py-1.5 shadow-sm">
                  <div className="grid size-9 place-items-center rounded-full bg-[#F3E8FF] text-[11px] font-semibold text-[#6D28D9]">
                    {displayName.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="hidden text-left sm:block">
                    <p className="text-xs text-[#7D728A]">Admin</p>
                    <p className="text-sm font-medium text-[#1D1921]">{displayName}</p>
                  </div>
                  <ChevronRight className="hidden size-4 text-[#7D728A] sm:block" />
                </div>
              </div>
            </div>
          </header>

          <main className="p-4 sm:p-6">{children}</main>
        </div>
      </div>
    </div>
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
    <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div>
        <h1 className="font-display text-3xl text-[#1D1921]">{title}</h1>
        <p className="mt-2 text-sm text-[#6D7280]">{description}</p>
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
    <div className="rounded-3xl border border-[#E9E1F1] bg-white p-5 shadow-[0_10px_24px_rgba(34,24,46,0.03)]">
      <div className="flex items-center justify-between text-[#4B4656]">
        <span className="text-sm">{title}</span>
        <div className="grid size-10 place-items-center rounded-2xl bg-[#F3E8FF] text-[#6D28D9]">
          <Icon className="size-4" />
        </div>
      </div>
      <p className="mt-5 text-3xl font-semibold text-[#1D1921]">{value}</p>
      <p className="mt-2 text-xs text-[#6D7280]">{hint}</p>
    </div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const palette: Record<string, string> = {
    ativo: "bg-[#ECFDF5] text-[#047857] border-[#BBF7D0]",
    rascunho: "bg-[#F3F4F6] text-[#4B5563] border-[#E5E7EB]",
    inativo: "bg-[#FEE2E2] text-[#B91C1C] border-[#FECACA]",
    esgotado: "bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]",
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
