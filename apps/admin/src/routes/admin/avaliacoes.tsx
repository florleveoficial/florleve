import { useMemo, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  Check,
  ChevronRight,
  ChevronDown,
  Download,
  EyeOff,
  FileText,
  Pencil,
  Search,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AdminLayout, EmptyState, PageHeader, StatusBadge } from "@/components/admin/AdminLayout";
import { EditReviewModal } from "@/components/admin/EditReviewModal";
import { ImportReviewsModal } from "@/components/admin/ImportReviewsModal";
import { TextImportReviewsModal } from "@/components/admin/TextImportReviewsModal";
import { Button } from "@florleve/shared/components/ui/button";
import { Input } from "@florleve/shared/components/ui/input";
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
import {
  bulkDeleteReviews,
  bulkUpdateReviewStatus,
  deleteReview,
  getAdminReviewsPage,
  getAdminProductOptions,
  setReviewStatus,
  toggleReviewFeatured,
  type AdminReview,
  type AdminReviewPage,
} from "@/lib/reviews-db";
import { SOURCE_LABELS, importedFromLabel } from "@/lib/review-import";
import { cn, getErrorMessage, logUnknownError } from "@florleve/shared/lib/utils";

const PAGE_SIZE = 50;

export const Route = createFileRoute("/admin/avaliacoes")({
  ssr: false,
  validateSearch: (search: Record<string, unknown>) => ({
    product: typeof search["product"] === "string" ? (search["product"] as string) : undefined,
  }),
  loader: async () => {
    const [page, products] = await Promise.all([
      getAdminReviewsPage(1, PAGE_SIZE),
      getAdminProductOptions(),
    ]);
    return { page, products };
  },
  head: () => ({
    meta: [
      { title: "Avaliações de produto — Flor Leve Admin" },
      {
        name: "description",
        content: "Administre avaliações individuais dos produtos da Flor Leve.",
      },
    ],
  }),
  component: ReviewsPage,
});

function Stars({ rating }: { rating: number }) {
  return (
    <span className="text-xl text-[#F2B21B]">
      {Array.from({ length: 5 }).map((_, i) => (i < rating ? "★" : "☆"))}
    </span>
  );
}

const statusOptions = [
  ["all", "Todas"],
  ["pending", "Pendentes"],
  ["approved", "Aprovadas"],
  ["rejected", "Rejeitadas"],
] as const;

const sourceOptions = [
  ["all", "Todas as origens"],
  ["customer", "Clientes"],
  ["aliexpress", "AliExpress"],
  ["shopee", "Shopee"],
] as const;

type ProductGroup = {
  key: string;
  productId: string | null;
  productName: string;
  productImage: string;
  reviews: AdminReview[];
  average: number;
  bySource: Record<string, number>;
};

function formatAverage(value: number): string {
  return value.toFixed(1).replace(".", ",");
}

function ReviewsPage() {
  const { page: initialPage, products } = Route.useLoaderData();
  const searchParams = Route.useSearch();
  const [rows, setRows] = useState(initialPage.reviews);
  const [currentPage, setCurrentPage] = useState(initialPage.page);
  const [totalPages, setTotalPages] = useState(initialPage.totalPages);
  const [total, setTotal] = useState(initialPage.total);
  const [loadingPage, setLoadingPage] = useState(false);
  const [search, setSearch] = useState("");
  const [productFilter, setProductFilter] = useState(searchParams.product ?? "all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sourceFilter, setSourceFilter] = useState("all");

  // Refetch from server when filters change (debounced for search)
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function refetchWithFilters(newStatus?: string, newSource?: string, newProduct?: string) {
    const s = newStatus ?? statusFilter;
    const so = newSource ?? sourceFilter;
    const p = newProduct ?? productFilter;
    const opts: { status: string; source: string; productId?: string; search?: string } = {
      status: s,
      source: so,
    };
    if (p !== "all") opts.productId = p;
    if (search.trim()) opts.search = search.trim();
    void getAdminReviewsPage(1, PAGE_SIZE, opts).then((result) => {
      setRows(result.reviews);
      setCurrentPage(result.page);
      setTotalPages(result.totalPages);
      setTotal(result.total);
      setSelectedIds(new Set());
      setExpandedGroups(new Set());
    });
  }
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [previewPhoto, setPreviewPhoto] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [textImportOpen, setTextImportOpen] = useState(false);
  const [editing, setEditing] = useState<AdminReview | null>(null);
  const [deleting, setDeleting] = useState<AdminReview | null>(null);
  const [bulkDeleting, setBulkDeleting] = useState<string[] | null>(null);
  // Seleção somente frontend (nunca no banco). Escopo: ids visíveis.
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  // Todos os grupos iniciam fechados; estado só no frontend (nunca no banco).
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(() => new Set());
  const [expandedComments, setExpandedComments] = useState<Set<string>>(() => new Set());

  // Client-side filtering within the current page
  const filtered = useMemo(
    () =>
      rows.filter((review) => {
        const term = search.trim().toLowerCase();
        const status = review.status || (review.active ? "approved" : "pending");
        const source = review.source || "customer";
        return (
          (productFilter === "all" || review.productId === productFilter) &&
          (statusFilter === "all" || status === statusFilter) &&
          (sourceFilter === "all" || source === sourceFilter) &&
          [review.productName, review.customerName, review.email, review.comment]
            .join(" ")
            .toLowerCase()
            .includes(term)
        );
      }),
    [rows, search, productFilter, statusFilter, sourceFilter],
  );

  // Agrupa os dados já carregados (sem nova query ao abrir/fechar).
  const groups = useMemo<ProductGroup[]>(() => {
    const map = new Map<string, ProductGroup>();
    for (const review of filtered) {
      const key = review.productId ?? "__removed__";
      let group = map.get(key);
      if (!group) {
        group = {
          key,
          productId: review.productId,
          productName: review.productName,
          productImage: review.productImage,
          reviews: [],
          average: 0,
          bySource: {},
        };
        map.set(key, group);
      }
      group.reviews.push(review);
      if (!group.productImage && review.productImage) group.productImage = review.productImage;
    }
    for (const group of map.values()) {
      const sum = group.reviews.reduce((total, review) => total + review.rating, 0);
      group.average = group.reviews.length ? sum / group.reviews.length : 0;
      group.bySource = {};
      for (const review of group.reviews) {
        const source = review.source || "customer";
        group.bySource[source] = (group.bySource[source] ?? 0) + 1;
      }
      group.reviews.sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );
    }
    const list = [...map.values()];
    return list;
  }, [filtered]);

  function toggleGroup(key: string) {
    const closing = expandedGroups.has(key);
    if (closing) {
      // Ao fechar, limpa a seleção do produto (previsível: a barra some junto).
      // Lê `groups` direto do closure (função recriada a cada render, sem ref).
      const ids = new Set(
        (groups.find((group) => group.key === key)?.reviews ?? []).map((r) => r.id),
      );
      if (ids.size) {
        setSelectedIds((selected) => {
          const remaining = new Set(selected);
          for (const id of ids) remaining.delete(id);
          return remaining;
        });
      }
    }
    setExpandedGroups((current) => {
      const next = new Set(current);
      if (closing) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function toggleComment(id: string) {
    setExpandedComments((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function loadPage(page: number) {
    setLoadingPage(true);
    try {
      const opts: { status: string; source: string; productId?: string; search?: string } = {
        status: statusFilter,
        source: sourceFilter,
      };
      if (productFilter !== "all") opts.productId = productFilter;
      if (search.trim()) opts.search = search.trim();
      const result = await getAdminReviewsPage(page, PAGE_SIZE, opts);
      setRows(result.reviews);
      setCurrentPage(result.page);
      setTotalPages(result.totalPages);
      setTotal(result.total);
      setSelectedIds(new Set());
      setExpandedGroups(new Set());
    } finally {
      setLoadingPage(false);
    }
  }

  const refresh = async () => {
    await loadPage(currentPage);
  };

  const updateStatus = async (review: AdminReview, status: "approved" | "rejected") => {
    setBusyId(review.id);
    try {
      await setReviewStatus(review.id, status, review.productId);
      setRows((current) =>
        current.map((r) =>
          r.id === review.id ? { ...r, status, active: status === "approved" } : r,
        ),
      );
      toast.success(status === "approved" ? "Avaliação aprovada." : "Avaliação rejeitada.");
    } catch (error) {
      logUnknownError("review-toggle", error);
      toast.error(getErrorMessage(error));
    } finally {
      setBusyId(null);
    }
  };

  const confirmRemove = async () => {
    if (!deleting) return;
    setBusyId(deleting.id);
    try {
      await deleteReview(deleting.id, deleting.productId);
      const newTotal = total - 1;
      setTotal(newTotal);
      const newTotalPages = Math.ceil(newTotal / PAGE_SIZE);
      setTotalPages(newTotalPages);
      setRows((current) => {
        const next = current.filter((r) => r.id !== deleting.id);
        // If page is now empty but pages remain, go back one page
        if (next.length === 0 && currentPage > 1) {
          void loadPage(currentPage - 1);
          return current;
        }
        return next;
      });
      toast.success("Avaliação excluída.");
    } catch (error) {
      logUnknownError("review-delete", error);
      toast.error(getErrorMessage(error));
    } finally {
      setBusyId(null);
      setDeleting(null);
    }
  };

  const feature = async (review: AdminReview) => {
    setBusyId(review.id);
    try {
      await toggleReviewFeatured(review.id, !review.featured);
      setRows((current) =>
        current.map((r) => (r.id === review.id ? { ...r, featured: !review.featured } : r)),
      );
      toast.success(review.featured ? "Avaliação não destacada." : "Avaliação destacada.");
    } catch (error) {
      logUnknownError("review-feature", error);
      toast.error(getErrorMessage(error));
    } finally {
      setBusyId(null);
    }
  };

  function toggleSelect(id: string) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectGroup(group: ProductGroup) {
    const ids = group.reviews.map((review) => review.id);
    setSelectedIds((current) => {
      const allSelected = ids.length > 0 && ids.every((id) => current.has(id));
      const next = new Set(current);
      if (allSelected) {
        for (const id of ids) next.delete(id);
      } else {
        for (const id of ids) next.add(id);
      }
      return next;
    });
  }

  function clearSelection() {
    setSelectedIds(new Set());
  }

  async function bulkSetStatus(ids: string[], status: "approved" | "rejected") {
    if (!ids.length) return;
    setBulkBusy(true);
    try {
      await bulkUpdateReviewStatus(ids, status);
      const idSet = new Set(ids);
      setRows((current) =>
        current.map((r) => (idSet.has(r.id) ? { ...r, status, active: status === "approved" } : r)),
      );
      setSelectedIds((current) => {
        const next = new Set(current);
        for (const id of ids) next.delete(id);
        return next;
      });
      toast.success(status === "approved" ? "Avaliações aprovadas." : "Avaliações rejeitadas.");
    } catch (error) {
      logUnknownError("review-bulk-status", error);
      toast.error(getErrorMessage(error));
    } finally {
      setBulkBusy(false);
    }
  }

  async function confirmBulkRemove() {
    if (!bulkDeleting?.length) return;
    const ids = bulkDeleting;
    setBulkBusy(true);
    try {
      const removed = await bulkDeleteReviews(ids);
      setTotal((prev) => prev - removed);
      setTotalPages(Math.ceil((total - removed) / PAGE_SIZE));
      await loadPage(currentPage > 1 && rows.length <= removed ? currentPage - 1 : currentPage);
      setSelectedIds(new Set());
      toast.success(removed === 1 ? "1 avaliação excluída." : `${removed} avaliações excluídas.`);
    } catch (error) {
      logUnknownError("review-bulk-delete", error);
      toast.error(getErrorMessage(error));
    } finally {
      setBulkBusy(false);
      setBulkDeleting(null);
    }
  }

  return (
    <AdminLayout>
      <PageHeader
        title="Avaliações de produto"
        description="Administre avaliações individuais recebidas nos produtos."
      />

      <div className="rounded-xl border border-[#ECE7F2] bg-white p-4 sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative min-w-0 flex-1 lg:max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#7D728A]" />
            <Input
              value={search}
              onChange={(event) => {
                const value = event.target.value;
                setSearch(value);
                if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
                searchTimerRef.current = setTimeout(() => {
                  const opts: { status: string; source: string; productId?: string; search?: string } = {
                    status: statusFilter,
                    source: sourceFilter,
                  };
                  if (productFilter !== "all") opts.productId = productFilter;
                  if (value.trim()) opts.search = value.trim();
                  void getAdminReviewsPage(1, PAGE_SIZE, opts).then((result) => {
                    setRows(result.reviews);
                    setCurrentPage(result.page);
                    setTotalPages(result.totalPages);
                    setTotal(result.total);
                    setSelectedIds(new Set());
                    setExpandedGroups(new Set());
                  });
                }, 350);
              }}
              placeholder="Buscar produto, cliente, e-mail ou comentário..."
              className="rounded-full border-[#E9E1F1] pl-10"
            />
          </div>
          <select
            value={productFilter}
            onChange={(event) => {
              setProductFilter(event.target.value);
              refetchWithFilters(undefined, undefined, event.target.value);
            }}
            className="h-11 w-full rounded-full border border-[#E9E1F1] bg-white px-4 text-sm text-[#4B4656] lg:h-10 lg:w-auto"
            aria-label="Filtrar por produto"
          >
            <option value="all">Todos os produtos</option>
            {products.map((product) => (
              <option key={product.id} value={product.id}>
                {product.name}
              </option>
            ))}
          </select>
          <Button
            type="button"
            onClick={() => setImportOpen(true)}
            className="h-11 w-full shrink-0 justify-center rounded-full lg:h-10 lg:w-auto"
          >
            <Download className="size-4 shrink-0" />
            <span className="truncate">Importar avaliações</span>
          </Button>
          <Button
            type="button"
            disabled={productFilter === "all"}
            title={
              productFilter === "all"
                ? "Selecione um produto no filtro para importar por texto"
                : `Importar por texto para: ${products.find((p) => p.id === productFilter)?.name ?? ""}`
            }
            onClick={() => setTextImportOpen(true)}
            variant="outline"
            className="h-11 w-full shrink-0 justify-center rounded-full lg:h-10 lg:w-auto"
          >
            <FileText className="size-4 shrink-0" />
            <span className="truncate">Importar por texto</span>
          </Button>
          <select
            value={sourceFilter}
            onChange={(event) => {
              setSourceFilter(event.target.value);
              refetchWithFilters(undefined, event.target.value);
            }}
            className="h-11 w-full rounded-full border border-[#E9E1F1] bg-white px-4 text-sm text-[#4B4656] lg:h-10 lg:w-auto"
            aria-label="Filtrar por origem"
          >
            {sourceOptions.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className="mt-4 flex flex-nowrap gap-2 overflow-x-auto pb-1 md:flex-wrap md:overflow-visible md:pb-0">
          {statusOptions.map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => {
                setStatusFilter(value);
                refetchWithFilters(value);
              }}
              className={cn(
                "shrink-0 whitespace-nowrap rounded-full border px-4 py-2 text-sm transition-colors",
                statusFilter === value
                  ? "border-[#6D28D9] bg-[#6D28D9] text-white"
                  : "border-[#E9E1F1] text-[#5D5868] hover:bg-[#F7F3FB]",
              )}
            >
              {label}
            </button>
          ))}
        </div>

        {groups.length ? (
          <div className="mt-5 space-y-4">
            {groups.map((group) => {
              const open = expandedGroups.has(group.key);
              const sourceEntries = Object.entries(group.bySource);
              const singleSource = sourceEntries.length === 1 ? sourceEntries[0] : null;
              const singleSourceName = singleSource ? singleSource[0] : null;
              const groupIds = group.reviews.map((review) => review.id);
              const selectedCount = group.reviews.filter((review) =>
                selectedIds.has(review.id),
              ).length;
              const allGroupSelected = groupIds.length > 0 && selectedCount === groupIds.length;
              return (
                <section
                  key={group.key}
                  className="overflow-hidden rounded-xl border border-[#ECE7F2] bg-white"
                >
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.key)}
                    aria-expanded={open}
                    className="flex w-full items-center gap-3 bg-[#FAF7FE] px-4 py-3 text-left transition-colors hover:bg-[#F4EFFA]"
                  >
                    {group.productImage ? (
                      <img
                        src={group.productImage}
                        alt=""
                        className="size-11 shrink-0 rounded-lg object-cover"
                      />
                    ) : (
                      <div className="size-11 shrink-0 rounded-lg bg-[#F3EFF7]" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-[#1D1921]">
                        {group.productName}
                      </span>
                      <span className="mt-0.5 block text-xs text-[#6D7280]">
                        {group.reviews.length}{" "}
                        {group.reviews.length === 1 ? "avaliação" : "avaliações"} • ★{" "}
                        {formatAverage(group.average)}
                        {sourceEntries.length > 1
                          ? ` • ${sourceEntries
                              .map(
                                ([source, count]) => `${SOURCE_LABELS[source] ?? source}: ${count}`,
                              )
                              .join(" · ")}`
                          : singleSourceName && singleSourceName !== "customer"
                            ? ` • ${SOURCE_LABELS[singleSourceName] ?? singleSourceName}`
                            : ""}
                      </span>
                    </span>
                    {open ? (
                      <ChevronDown className="size-5 shrink-0 text-[#7D728A]" />
                    ) : (
                      <ChevronRight className="size-5 shrink-0 text-[#7D728A]" />
                    )}
                  </button>

                  {open ? (
                    <div className="border-t border-[#F0EAF7]">
                      {selectedCount > 0 ? (
                        <div className="flex flex-wrap items-center gap-2 border-b border-[#F0EAF7] bg-[#FAF7FE] px-4 py-3">
                          <span className="mr-1 text-sm font-semibold text-[#1D1921]">
                            {selectedCount === 1
                              ? "1 avaliação selecionada"
                              : `${selectedCount} avaliações selecionadas`}
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8 rounded-full"
                            disabled={bulkBusy}
                            onClick={() =>
                              void bulkSetStatus(
                                group.reviews
                                  .filter((review) => selectedIds.has(review.id))
                                  .map((review) => review.id),
                                "approved",
                              )
                            }
                          >
                            Aprovar
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8 rounded-full"
                            disabled={bulkBusy}
                            onClick={() =>
                              void bulkSetStatus(
                                group.reviews
                                  .filter((review) => selectedIds.has(review.id))
                                  .map((review) => review.id),
                                "rejected",
                              )
                            }
                          >
                            Rejeitar
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8 rounded-full"
                            disabled={bulkBusy}
                            onClick={() =>
                              void bulkSetStatus(
                                group.reviews
                                  .filter((review) => selectedIds.has(review.id))
                                  .map((review) => review.id),
                                "rejected",
                              )
                            }
                          >
                            Ocultar
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8 rounded-full text-red-600 hover:text-red-700"
                            disabled={bulkBusy}
                            onClick={() =>
                              setBulkDeleting(
                                group.reviews
                                  .filter((review) => selectedIds.has(review.id))
                                  .map((review) => review.id),
                              )
                            }
                          >
                            Excluir
                          </Button>
                          <button
                            type="button"
                            onClick={clearSelection}
                            className="text-xs font-semibold text-[#7D728A] hover:text-[#1D1921] hover:underline"
                          >
                            Limpar seleção
                          </button>
                        </div>
                      ) : null}
                      <div className="overflow-x-auto">
                        {/* Desktop: tabela (intacta) */}
                        <table className="hidden w-full min-w-[800px] text-left text-sm md:table">
                          <thead className="bg-[#F9F6FB] text-[#5D5868]">
                            <tr>
                              <th className="w-10 px-3 py-3">
                                <input
                                  type="checkbox"
                                  aria-label={`Selecionar todas as avaliações visíveis de ${group.productName}`}
                                  checked={allGroupSelected}
                                  ref={(el) => {
                                    if (el) {
                                      el.indeterminate = selectedCount > 0 && !allGroupSelected;
                                    }
                                  }}
                                  onChange={() => toggleSelectGroup(group)}
                                  className="size-4 accent-primary"
                                />
                              </th>
                              {[
                                "Cliente",
                                "Nota",
                                "Comentário",
                                "Fotos",
                                "Data",
                                "Status",
                                "Verificado",
                                "Ações",
                              ].map((header) => (
                                <th
                                  key={header}
                                  className="whitespace-nowrap px-4 py-3 font-medium"
                                >
                                  {header}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {group.reviews.map((review) => {
                              const commentOpen = expandedComments.has(review.id);
                              const longComment = review.comment.length > 160;
                              const selected = selectedIds.has(review.id);
                              return (
                                <tr
                                  key={review.id}
                                  className={cn(
                                    "border-t border-[#F0EAF7] align-top hover:bg-[#FAF8FC]",
                                    selected && "bg-[#F6F1FB]",
                                  )}
                                >
                                  <td className="w-10 px-3 py-3">
                                    <input
                                      type="checkbox"
                                      aria-label={`Selecionar avaliação de ${review.customerName}`}
                                      checked={selected}
                                      onChange={() => toggleSelect(review.id)}
                                      className="size-4 accent-primary"
                                    />
                                  </td>
                                  <td className="max-w-[180px] px-4 py-3 text-[#4B4656]">
                                    <div className="truncate font-medium">
                                      {review.customerName}
                                    </div>
                                    {review.email ? (
                                      <div className="truncate text-xs text-[#8A8299]">
                                        {review.email}
                                      </div>
                                    ) : null}
                                    {review.isImported ? (
                                      <div className="mt-1 inline-block rounded-full bg-[#F4EFFA] px-2 py-0.5 text-[11px] font-semibold capitalize text-primary">
                                        {importedFromLabel(review.source) ??
                                          SOURCE_LABELS[review.source] ??
                                          review.source}
                                      </div>
                                    ) : null}
                                  </td>
                                  <td className="whitespace-nowrap px-4 py-3">
                                    <Stars rating={review.rating} />
                                  </td>
                                  <td className="min-w-[220px] max-w-xs px-4 py-3 text-[#4B4656]">
                                    <p
                                      className={cn(
                                        "whitespace-pre-line break-words",
                                        !commentOpen && "line-clamp-3",
                                      )}
                                    >
                                      {review.comment || "—"}
                                    </p>
                                    {longComment ? (
                                      <button
                                        type="button"
                                        onClick={() => toggleComment(review.id)}
                                        className="mt-1 text-xs font-semibold text-primary hover:underline"
                                      >
                                        {commentOpen ? "Ver menos" : "Ver mais"}
                                      </button>
                                    ) : null}
                                  </td>
                                  <td className="px-4 py-3">
                                    <div className="flex max-w-[140px] flex-wrap items-center gap-1">
                                      {review.photos.length ? (
                                        review.photos.slice(0, 4).map((photo) => (
                                          <button
                                            key={photo}
                                            type="button"
                                            onClick={() => setPreviewPhoto(photo)}
                                            title="Visualizar foto"
                                          >
                                            <img
                                              src={photo}
                                              alt="Foto da avaliação"
                                              className="size-10 rounded-lg object-cover"
                                              loading="lazy"
                                            />
                                          </button>
                                        ))
                                      ) : (
                                        <span className="text-[#8A8299]">—</span>
                                      )}
                                    </div>
                                  </td>
                                  <td className="whitespace-nowrap px-4 py-3 text-[#4B4656]">
                                    {new Date(review.createdAt).toLocaleDateString("pt-BR")}
                                  </td>
                                  <td className="whitespace-nowrap px-4 py-3">
                                    <StatusBadge
                                      status={
                                        review.status === "approved"
                                          ? "Aprovada"
                                          : review.status === "rejected"
                                            ? "Rejeitada"
                                            : "Pendente"
                                      }
                                    />
                                  </td>
                                  <td className="whitespace-nowrap px-4 py-3 text-sm">
                                    {review.verified ? (
                                      <span className="font-medium text-emerald-600">Sim ✓</span>
                                    ) : (
                                      <span className="text-[#8A8299]">Não</span>
                                    )}
                                  </td>
                                  <td className="whitespace-nowrap px-4 py-3">
                                    <div className="flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        title="Editar avaliação"
                                        aria-label="Editar avaliação"
                                        disabled={busyId === review.id}
                                        onClick={() => setEditing(review)}
                                        className="grid size-9 place-items-center rounded-full border border-[#E9E1F1] text-[#4B4656] transition-colors hover:bg-[#F7F3FB] hover:text-[#6D28D9] disabled:opacity-50"
                                      >
                                        <Pencil className="size-4" />
                                      </button>
                                      <button
                                        type="button"
                                        title={review.featured ? "Remover destaque" : "Destacar"}
                                        aria-label={
                                          review.featured ? "Remover destaque" : "Destacar"
                                        }
                                        disabled={busyId === review.id}
                                        onClick={() => void feature(review)}
                                        className="grid size-9 place-items-center rounded-full border border-[#E9E1F1] text-[#F2B21B] transition-colors hover:bg-[#FFF7E6] disabled:opacity-50"
                                      >
                                        <Star
                                          className={cn(
                                            "size-4",
                                            review.featured && "fill-current",
                                          )}
                                        />
                                      </button>
                                      <button
                                        type="button"
                                        title="Aprovar"
                                        aria-label="Aprovar avaliação"
                                        disabled={busyId === review.id}
                                        onClick={() => void updateStatus(review, "approved")}
                                        className="grid size-9 place-items-center rounded-full border border-[#E9E1F1] text-[#4B4656] transition-colors hover:bg-[#F7F3FB] hover:text-[#6D28D9] disabled:opacity-50"
                                      >
                                        <Check className="size-4" />
                                      </button>
                                      <button
                                        type="button"
                                        title="Rejeitar"
                                        aria-label="Rejeitar avaliação"
                                        disabled={busyId === review.id}
                                        onClick={() => void updateStatus(review, "rejected")}
                                        className="grid size-9 place-items-center rounded-full border border-[#E9E1F1] text-[#4B4656] transition-colors hover:bg-[#F7F3FB] hover:text-red-600 disabled:opacity-50"
                                      >
                                        <EyeOff className="size-4" />
                                      </button>
                                      <button
                                        type="button"
                                        title="Excluir"
                                        aria-label="Excluir avaliação"
                                        disabled={busyId === review.id}
                                        onClick={() => setDeleting(review)}
                                        className="grid size-9 place-items-center rounded-full border border-[#E9E1F1] text-[#4B4656] transition-colors hover:bg-[#F7F3FB] hover:text-red-600 disabled:opacity-50"
                                      >
                                        <Trash2 className="size-4" />
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                      {/* Mobile: cards (mesmas ações/funções da tabela) */}
                      <div className="space-y-3 p-4 md:hidden">
                        <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-[#4B4656]">
                          <input
                            type="checkbox"
                            aria-label={`Selecionar todas as avaliações visíveis de ${group.productName}`}
                            checked={allGroupSelected}
                            ref={(el) => {
                              if (el) {
                                el.indeterminate = selectedCount > 0 && !allGroupSelected;
                              }
                            }}
                            onChange={() => toggleSelectGroup(group)}
                            className="size-4 shrink-0 accent-primary"
                          />
                          Selecionar todas
                        </label>
                        {group.reviews.map((review) => {
                          const commentOpen = expandedComments.has(review.id);
                          const longComment = review.comment.length > 160;
                          const selected = selectedIds.has(review.id);
                          const visiblePhotos = review.photos.slice(0, 3);
                          const hiddenPhotos = review.photos.length - visiblePhotos.length;
                          return (
                            <article
                              key={review.id}
                              className={cn(
                                "min-w-0 rounded-xl border border-[#F0EAF7] bg-white p-3",
                                selected && "border-primary bg-[#FAF7FE]",
                              )}
                            >
                              <div className="flex min-w-0 items-start gap-2">
                                <input
                                  type="checkbox"
                                  aria-label={`Selecionar avaliação de ${review.customerName}`}
                                  checked={selected}
                                  onChange={() => toggleSelect(review.id)}
                                  className="mt-1 size-4 shrink-0 accent-primary"
                                />
                                <div className="min-w-0 flex-1">
                                  <p className="truncate text-sm font-semibold text-[#1D1921]">
                                    {review.customerName}
                                  </p>
                                  <div className="mt-1">
                                    <Stars rating={review.rating} />
                                  </div>
                                  {review.isImported ? (
                                    <p className="mt-1 text-[11px] font-semibold capitalize text-primary">
                                      {importedFromLabel(review.source) ??
                                        SOURCE_LABELS[review.source] ??
                                        review.source}
                                    </p>
                                  ) : null}
                                </div>
                              </div>
                              <p
                                className={cn(
                                  "mt-2 whitespace-pre-line break-words text-sm leading-relaxed text-[#4B4656]",
                                  !commentOpen && "line-clamp-3",
                                )}
                              >
                                {review.comment || "—"}
                              </p>
                              {longComment ? (
                                <button
                                  type="button"
                                  onClick={() => toggleComment(review.id)}
                                  className="mt-1 text-xs font-semibold text-primary hover:underline"
                                >
                                  {commentOpen ? "Ver menos" : "Ver mais"}
                                </button>
                              ) : null}
                              {review.photos.length ? (
                                <div className="mt-2 flex items-center gap-1.5 overflow-x-auto pb-0.5">
                                  {visiblePhotos.map((photo) => (
                                    <button
                                      key={photo}
                                      type="button"
                                      onClick={() => setPreviewPhoto(photo)}
                                      title="Visualizar foto"
                                      className="shrink-0"
                                    >
                                      <img
                                        src={photo}
                                        alt="Foto da avaliação"
                                        loading="lazy"
                                        className="size-12 rounded-lg object-cover"
                                      />
                                    </button>
                                  ))}
                                  {hiddenPhotos > 0 ? (
                                    <span className="grid size-12 shrink-0 place-items-center rounded-lg bg-[#F4EFFA] text-xs font-bold text-primary">
                                      +{hiddenPhotos}
                                    </span>
                                  ) : null}
                                </div>
                              ) : null}
                              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                                <span className="text-[#6D7280]">
                                  {new Date(review.createdAt).toLocaleDateString("pt-BR")}
                                </span>
                                <StatusBadge
                                  status={
                                    review.status === "approved"
                                      ? "Aprovada"
                                      : review.status === "rejected"
                                        ? "Rejeitada"
                                        : "Pendente"
                                  }
                                />
                              </div>
                              <p className="mt-1 text-[11px] text-[#8A8299]">
                                {review.verified ? "Verificado: Sim" : "Não verificado"}
                              </p>
                              <div className="mt-2 flex flex-wrap gap-1.5 border-t border-[#F4EFFA] pt-2.5">
                                <button
                                  type="button"
                                  title="Editar avaliação"
                                  aria-label="Editar avaliação"
                                  disabled={busyId === review.id}
                                  onClick={() => setEditing(review)}
                                  className="grid size-9 place-items-center rounded-full border border-[#E9E1F1] text-[#4B4656] transition-colors hover:bg-[#F7F3FB] hover:text-[#6D28D9] disabled:opacity-50"
                                >
                                  <Pencil className="size-4" />
                                </button>
                                <button
                                  type="button"
                                  title={review.featured ? "Remover destaque" : "Destacar"}
                                  aria-label={review.featured ? "Remover destaque" : "Destacar"}
                                  disabled={busyId === review.id}
                                  onClick={() => void feature(review)}
                                  className="grid size-9 place-items-center rounded-full border border-[#E9E1F1] text-[#F2B21B] transition-colors hover:bg-[#FFF7E6] disabled:opacity-50"
                                >
                                  <Star
                                    className={cn("size-4", review.featured && "fill-current")}
                                  />
                                </button>
                                <button
                                  type="button"
                                  title="Aprovar"
                                  aria-label="Aprovar avaliação"
                                  disabled={busyId === review.id}
                                  onClick={() => void updateStatus(review, "approved")}
                                  className="grid size-9 place-items-center rounded-full border border-[#E9E1F1] text-[#4B4656] transition-colors hover:bg-[#F7F3FB] hover:text-[#6D28D9] disabled:opacity-50"
                                >
                                  <Check className="size-4" />
                                </button>
                                <button
                                  type="button"
                                  title="Rejeitar"
                                  aria-label="Rejeitar avaliação"
                                  disabled={busyId === review.id}
                                  onClick={() => void updateStatus(review, "rejected")}
                                  className="grid size-9 place-items-center rounded-full border border-[#E9E1F1] text-[#4B4656] transition-colors hover:bg-[#F7F3FB] hover:text-red-600 disabled:opacity-50"
                                >
                                  <EyeOff className="size-4" />
                                </button>
                                <button
                                  type="button"
                                  title="Excluir"
                                  aria-label="Excluir avaliação"
                                  disabled={busyId === review.id}
                                  onClick={() => setDeleting(review)}
                                  className="grid size-9 place-items-center rounded-full border border-[#E9E1F1] text-[#4B4656] transition-colors hover:bg-[#F7F3FB] hover:text-red-600 disabled:opacity-50"
                                >
                                  <Trash2 className="size-4" />
                                </button>
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}
                </section>
              );
            })}
          </div>
        ) : (
          <div className="mt-5">
            <EmptyState
              icon={Star}
              title={rows.length ? "Nenhuma avaliação encontrada." : "Nenhuma avaliação ainda."}
              description={
                rows.length
                  ? "Tente outro termo de busca."
                  : "Quando os clientes avaliarem os produtos, as avaliações aparecerão aqui para aprovação."
              }
            />
          </div>
        )}
      </div>

      {totalPages > 1 ? (
        <div className="mt-4 flex items-center justify-between rounded-xl border border-[#ECE7F2] bg-white px-4 py-3">
          <span className="text-sm text-[#6D7280]">
            {total} {total === 1 ? "avaliação" : "avaliações"} • Página {currentPage} de{" "}
            {totalPages}
          </span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 rounded-full"
              disabled={currentPage <= 1 || loadingPage}
              onClick={() => void loadPage(currentPage - 1)}
            >
              Anterior
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 rounded-full"
              disabled={currentPage >= totalPages || loadingPage}
              onClick={() => void loadPage(currentPage + 1)}
            >
              Próxima
            </Button>
          </div>
        </div>
      ) : null}

      {loadingPage ? (
        <div className="mt-4 text-center text-sm text-[#6D7280]">Carregando...</div>
      ) : null}

      {previewPhoto ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setPreviewPhoto(null)}
        >
          <button
            type="button"
            className="absolute right-5 top-5 rounded-full bg-white/90 p-2 text-[#1D1921]"
            onClick={() => setPreviewPhoto(null)}
            aria-label="Fechar visualização"
          >
            <X className="size-5" />
          </button>
          <img
            src={previewPhoto}
            alt="Visualização ampliada da foto da avaliação"
            className="max-h-[90vh] max-w-[90vw] rounded-xl object-contain"
            onClick={(event) => event.stopPropagation()}
          />
        </div>
      ) : null}

      <EditReviewModal
        review={editing}
        open={editing !== null}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
        onSaved={(updated) => {
          setRows((current) => current.map((r) => (r.id === updated.id ? updated : r)));
          setEditing(null);
        }}
      />

      <AlertDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir avaliação?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta ação removerá permanentemente esta avaliação e não poderá ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busyId === deleting?.id}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={busyId === deleting?.id}
              onClick={() => void confirmRemove()}
              className="bg-red-600 hover:bg-red-700"
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={bulkDeleting !== null}
        onOpenChange={(open) => {
          if (!open) setBulkDeleting(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir avaliações selecionadas?</AlertDialogTitle>
            <AlertDialogDescription>
              {bulkDeleting?.length === 1
                ? "Você está prestes a excluir 1 avaliação. Esta ação não poderá ser desfeita."
                : `Você está prestes a excluir ${bulkDeleting?.length ?? 0} avaliações. Esta ação não poderá ser desfeita.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={bulkBusy}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={bulkBusy}
              onClick={() => void confirmBulkRemove()}
              className="bg-red-600 hover:bg-red-700"
            >
              {bulkDeleting?.length === 1
                ? "Excluir 1 avaliação"
                : `Excluir ${bulkDeleting?.length ?? 0} avaliações`}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <TextImportReviewsModal
        productId={productFilter !== "all" ? productFilter : null}
        productName={
          productFilter !== "all"
            ? (products.find((p) => p.id === productFilter)?.name ?? "Produto selecionado")
            : ""
        }
        open={textImportOpen}
        onOpenChange={setTextImportOpen}
        onImported={() => void refresh()}
      />

      <ImportReviewsModal
        open={importOpen}
        onOpenChange={setImportOpen}
        products={products}
        presetProductId={productFilter !== "all" ? productFilter : undefined}
        onImported={() => void refresh()}
        onViewReviews={(importedProductId) => {
          setProductFilter(importedProductId);
          refetchWithFilters(undefined, undefined, importedProductId);
        }}
      />
    </AdminLayout>
  );
}
