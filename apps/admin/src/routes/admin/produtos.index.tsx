import { Fragment, useMemo, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ChevronDown, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AdminLayout, PageHeader, StatusBadge } from "@/components/admin/AdminLayout";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@florleve/shared/components/ui/alert-dialog";
import { Input } from "@florleve/shared/components/ui/input";
import { deleteProduct, getAdminProducts, resolveProductImageUrl } from "@florleve/shared/lib/catalog-db";
import { clearNewProductDraft } from "@/lib/product-draft";
import { formatCurrency, getErrorMessage, logUnknownError } from "@florleve/shared/lib/utils";

function newFreshId(): string {
  return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `new-${Date.now()}`;
}

export const Route = createFileRoute("/admin/produtos/")({
  ssr: false,
  loader: async () => {
    const rows = await getAdminProducts();
    return rows;
  },
  head: () => ({
    meta: [
      { title: "Produtos — Flor Leve Admin" },
      { name: "description", content: "Gerencie os produtos da Flor Leve." },
    ],
  }),
  component: AdminProductsPage,
});

function AdminProductsPage() {
  const data = Route.useLoaderData();
  const navigate = useNavigate();
  const [rows, setRows] = useState(data);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("Todos");
  const [collapsedCategories, setCollapsedCategories] = useState<Set<string>>(() => new Set());
  const [productToDelete, setProductToDelete] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const handleNewProduct = () => {
    clearNewProductDraft();
    void navigate({
      to: "/admin/produtos/novo",
      search: { fresh: newFreshId() },
    });
  };

  const handleConfirmDelete = async () => {
    if (!productToDelete || isDeleting) return;
    setIsDeleting(true);
    try {
      await deleteProduct(productToDelete.id);
      setRows((current) => current.filter((product) => product.id !== productToDelete.id));
      toast.success("Produto excluído com sucesso.");
      setProductToDelete(null);
    } catch (error) {
      logUnknownError("delete-product-confirm", error);
      toast.error(`Não foi possível excluir o produto: ${getErrorMessage(error)}`);
    } finally {
      setIsDeleting(false);
    }
  };

  const formatLastChange = (product: (typeof rows)[number]) => {
    const timestamp = product.updated_at ?? product.created_at;
    if (!timestamp) return "—";
    const date = new Date(timestamp);
    if (Number.isNaN(date.getTime())) return "—";
    const formatter = new Intl.DateTimeFormat("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
    return (
      <span title={`Última alteração: ${formatter.format(date)}`}>
        {formatter.format(date).replace(",", "")}
      </span>
    );
  };

  const filteredProducts = useMemo(() => {
    const term = search.toLowerCase();
    return rows.filter((product) => {
      const name = String(product.name ?? "").toLowerCase();
      const sku = String(product.sku ?? "").toLowerCase();
      const category = String(product.categories?.name ?? "").toLowerCase();
      const status =
        product.status === "active"
          ? "Ativo"
          : product.status === "draft"
            ? "Rascunho"
            : product.status === "inactive"
              ? "Inativo"
              : "Esgotado";
      const matchesTerm = name.includes(term) || sku.includes(term) || category.includes(term);
      const matchesStatus = statusFilter === "Todos" || status === statusFilter;
      return matchesTerm && matchesStatus;
    });
  }, [rows, search, statusFilter]);

  const groupedProducts = useMemo(() => {
    const groups = new Map<string, typeof filteredProducts>();
    for (const product of filteredProducts) {
      const key = product.categories?.name ?? "Sem categoria";
      const list = groups.get(key) ?? [];
      list.push(product);
      groups.set(key, list);
    }
    return [...groups.entries()].sort(([a], [b]) => {
      if (a === "Sem categoria") return 1;
      if (b === "Sem categoria") return -1;
      return a.localeCompare(b, "pt-BR", { sensitivity: "base" });
    });
  }, [filteredProducts]);

  const toggleCategory = (category: string) => {
    setCollapsedCategories((current) => {
      const next = new Set(current);
      if (next.has(category)) next.delete(category);
      else next.add(category);
      return next;
    });
  };

  const renderDesktopRow = (product: (typeof rows)[number]) => {
    return (
      <tr key={product.id} className="border-t border-[#F0EAF7] hover:bg-[#FAF8FC]">
        <td className="px-4 py-3">
          <div className="flex items-center gap-3">
            <img
              src={
                resolveProductImageUrl(product.product_images?.[0]?.storage_path) ||
                "/banner-01-home.png"
              }
              alt={product.name}
              loading="lazy"
              decoding="async"
              className="size-11 rounded-xl bg-white object-contain"
            />
            <div>
              <p className="font-medium text-[#1D1921]">{product.name}</p>
              <p className="text-xs text-[#6D7280]">{product.slug}</p>
            </div>
          </div>
        </td>
        <td className="px-4 py-3 text-[#4B4656]">{product.sku ?? "—"}</td>
        <td className="px-4 py-3 text-[#4B4656]">
          {product.categories?.name ?? "Sem categoria"}
        </td>
        <td className="px-4 py-3 font-medium text-[#1D1921]">
          {formatCurrency(Number(product.price ?? 0))}
        </td>
        <td className="px-4 py-3 text-[#4B4656]">{product.stock ?? 0}</td>
        <td className="px-4 py-3">
          <StatusBadge
            status={
              product.status === "active"
                ? "Ativo"
                : product.status === "draft"
                  ? "Rascunho"
                  : product.status === "inactive"
                    ? "Inativo"
                    : "Esgotado"
            }
          />
        </td>
        <td className="px-4 py-3 text-[#4B4656]">{formatLastChange(product)}</td>
        <td className="px-4 py-3">
          <div className="flex items-center gap-2">
            <Link
              to="/admin/produtos/$id"
              params={{ id: product.id }}
              className="rounded-lg border border-[#E9E1F1] p-2 text-[#4B4656] hover:bg-[#F7F3FB]"
            >
              <Pencil className="size-4" />
            </Link>
            <button
              type="button"
              className="rounded-lg border border-[#E9E1F1] p-2 text-[#4B4656] hover:bg-[#F7F3FB] hover:text-red-600"
              onClick={() => setProductToDelete({ id: product.id, name: product.name })}
            >
              <Trash2 className="size-4" />
            </button>
          </div>
        </td>
      </tr>
    );
  };

  const renderMobileCard = (product: (typeof rows)[number]) => {
    return (
      <div key={product.id} className="rounded-xl border border-[#E9E1F1] bg-white p-4">
        <div className="flex items-start gap-3">
          <img
            src={
              resolveProductImageUrl(product.product_images?.[0]?.storage_path) ||
              "/banner-01-home.png"
            }
            alt={product.name}
            loading="lazy"
            decoding="async"
            className="size-12 shrink-0 rounded-xl bg-white object-contain"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium text-[#1D1921]">{product.name}</p>
            <p className="text-xs text-[#6D7280]">
              {product.sku ?? "—"}
              {product.categories?.name ? ` · ${product.categories.name}` : ""}
            </p>
          </div>
          <StatusBadge
            status={
              product.status === "active"
                ? "Ativo"
                : product.status === "draft"
                  ? "Rascunho"
                  : product.status === "inactive"
                    ? "Inativo"
                    : "Esgotado"
            }
          />
        </div>
        <div className="mt-3 flex items-center justify-between text-sm">
          <span className="font-semibold text-[#1D1921]">
            {formatCurrency(Number(product.price ?? 0))}
          </span>
          <span className="text-xs text-[#4B4656]">Estoque: {product.stock ?? 0}</span>
        </div>
        <div className="mt-2 text-xs text-[#4B4656]">{formatLastChange(product)}</div>
        <div className="mt-3 flex justify-end gap-2 border-t border-[#F0EAF7] pt-3">
          <Link
            to="/admin/produtos/$id"
            params={{ id: product.id }}
            className="rounded-lg border border-[#E9E1F1] p-2 text-[#4B4656] hover:bg-[#F7F3FB]"
          >
            <Pencil className="size-4" />
          </Link>
          <button
            type="button"
            className="rounded-lg border border-[#E9E1F1] p-2 text-[#4B4656] hover:bg-[#F7F3FB] hover:text-red-600"
            onClick={() => setProductToDelete({ id: product.id, name: product.name })}
          >
            <Trash2 className="size-4" />
          </button>
        </div>
      </div>
    );
  };

  return (
    <AdminLayout>
      <PageHeader
        title="Produtos"
        description="Gerencie todos os produtos da Flor Leve."
        action={
          <button
            type="button"
            onClick={handleNewProduct}
            className="inline-flex items-center gap-2 rounded-full bg-[#6D28D9] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#5B21B6]"
          >
            <Plus className="size-4" />
            Novo produto
          </button>
        }
      />

      <div className="rounded-3xl border border-[#E9E1F1] bg-white p-5 shadow-[0_10px_24px_rgba(34,24,46,0.03)]">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
          <div className="relative w-full max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#7D728A]" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar produto por nome ou SKU..."
              className="rounded-full border-[#E9E1F1] pl-10"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {["Todos", "Ativo", "Rascunho", "Inativo", "Esgotado"].map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setStatusFilter(option)}
                className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                  statusFilter === option
                    ? "border-[#C4B5FD] bg-[#F3E8FF] text-[#6D28D9]"
                    : "border-[#E9E1F1] bg-white text-[#4B4656]"
                }`}
              >
                {option}
              </button>
            ))}
          </div>
        </div>

        {/* Desktop table */}
        <div className="mt-6 hidden overflow-x-auto lg:block">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-[#F9F6FB] text-[#5D5868]">
              <tr>
                {[
                  "Produto",
                  "SKU",
                  "Categoria",
                  "Preço",
                  "Estoque",
                  "Status",
                  "Última alteração",
                  "Ações",
                ].map((header) => (
                  <th key={header} className="px-4 py-3 font-medium">
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {groupedProducts.map(([category, products]) => {
                const isOpen = !collapsedCategories.has(category);
                return (
                  <Fragment key={category}>
                    <tr className="border-t border-[#E9E1F1] bg-[#F9F6FB]">
                      <th scope="col" colSpan={8} className="px-4 py-2.5 text-left">
                        <button
                          type="button"
                          onClick={() => toggleCategory(category)}
                          aria-expanded={isOpen}
                          className="flex w-full cursor-pointer items-center gap-2 text-left"
                        >
                          <ChevronDown
                            className={`size-4 shrink-0 text-[#7D728A] transition-transform duration-200 ${
                              isOpen ? "" : "-rotate-90"
                            }`}
                          />
                          <span className="font-semibold text-[#1D1921]">{category}</span>
                          <span className="text-xs font-normal text-[#5D5868]">
                            ({products.length} produto{products.length === 1 ? "" : "s"})
                          </span>
                        </button>
                      </th>
                    </tr>
                    {isOpen && products.map((product) => renderDesktopRow(product))}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Mobile cards */}
        <div className="mt-6 grid gap-4 lg:hidden">
          {groupedProducts.map(([category, products]) => {
            const isOpen = !collapsedCategories.has(category);
            return (
              <div
                key={category}
                className="overflow-hidden rounded-xl border border-[#E9E1F1] bg-white"
              >
                <button
                  type="button"
                  onClick={() => toggleCategory(category)}
                  aria-expanded={isOpen}
                  className="flex w-full cursor-pointer items-center justify-between gap-2 bg-[#F9F6FB] px-4 py-3"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <ChevronDown
                      className={`size-4 shrink-0 text-[#7D728A] transition-transform duration-200 ${
                        isOpen ? "" : "-rotate-90"
                      }`}
                    />
                    <span className="truncate font-semibold text-[#1D1921]">{category}</span>
                  </span>
                  <span className="shrink-0 text-xs text-[#5D5868]">
                    ({products.length} produto{products.length === 1 ? "" : "s"})
                  </span>
                </button>
                {isOpen && <div className="grid gap-3 p-3">{products.map(renderMobileCard)}</div>}
              </div>
            );
          })}
        </div>
      </div>

      <AlertDialog
        open={productToDelete !== null}
        onOpenChange={(open) => {
          if (!open && !isDeleting) setProductToDelete(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir produto?</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir &ldquo;{productToDelete?.name}&rdquo;? Essa ação não
              poderá ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 text-white hover:bg-red-700"
              disabled={isDeleting || !productToDelete}
              onClick={(event) => {
                event.preventDefault();
                void handleConfirmDelete();
              }}
            >
              {isDeleting ? "Excluindo..." : "Excluir produto"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AdminLayout>
  );
}
