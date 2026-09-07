import { useCallback, useEffect, useState } from "react";
import {
  CalendarDays,
  CheckCircle2,
  CircleAlert,
  Download,
  Eye,
  Package,
  Search,
  ShoppingCart,
  Trash2,
  Truck,
  Wallet,
} from "lucide-react";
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
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@florleve/shared/components/ui/button";
import { AdminLayout, EmptyState, PageHeader } from "@/components/admin/AdminLayout";
import { supabase } from "@florleve/shared/integrations/supabase/client";
import { resolveProductImageUrl } from "@florleve/shared/lib/catalog-db";
import {
  formatCurrencyBRL,
  formatOrderDate,
  formatRelativeDate,
  getInitials,
  getOrderStatusLabel,
  getOrderStatusStyle,
  getPaymentMethodLabel,
  isValidOrder,
  type Order,
  type OrderItem,
  type PeriodFilter,
  type StatusFilter,
} from "@/lib/admin-orders";

export const Route = createFileRoute("/admin/pedidos/")({
  ssr: false,
  validateSearch: (search: Record<string, unknown>): { supplier?: string | undefined } => {
    const value = search["supplier"];
    return {
      supplier: typeof value === "string" && SUPPLIER_FILTERS.includes(value) ? value : undefined,
    };
  },
  head: () => ({ meta: [{ title: "Pedidos — Flor Leve Admin" }] }),
  component: OrdersPage,
});

export type SupplierFilter =
  | "all"
  | "awaiting_supplier"
  | "awaiting_supplier_payment"
  | "supplier_paid_waiting_shipment"
  | "shipped";

const SUPPLIER_FILTERS = [
  "all",
  "awaiting_supplier",
  "awaiting_supplier_payment",
  "supplier_paid_waiting_shipment",
  "shipped",
];

const SUPPLIER_FILTER_LABELS: Record<SupplierFilter, string> = {
  all: "Fornecedor: todos",
  awaiting_supplier: "Aguardando fornecedor",
  awaiting_supplier_payment: "Aguardando pgto. fornecedor",
  supplier_paid_waiting_shipment: "Pago, aguardando envio",
  shipped: "Enviados",
};

const PAGE_SIZE = 10;

type Filters = {
  period: PeriodFilter;
  status: StatusFilter;
  supplier: SupplierFilter;
  search: string;
  dateFrom: string;
  dateTo: string;
};

const initialFilters: Filters = {
  period: "all",
  status: "all",
  supplier: "all",
  search: "",
  dateFrom: "",
  dateTo: "",
};

function OrdersPage() {
  const { supplier: supplierParam } = Route.useSearch();
  const [filters, setFilters] = useState<Filters>(() => ({
    ...initialFilters,
    supplier: (supplierParam && SUPPLIER_FILTERS.includes(supplierParam)
      ? supplierParam
      : "all") as SupplierFilter,
  }));
  const [orders, setOrders] = useState<Order[]>([]);
  const [metrics, setMetrics] = useState({ sales: 0, shipping: 0, confirmed: 0, waiting: 0 });
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [orderToDelete, setOrderToDelete] = useState<Order | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkDeleteIds, setBulkDeleteIds] = useState<string[] | null>(null);
  const [isBulkDeleting, setIsBulkDeleting] = useState(false);

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const range = getDateRange(filters);
      const matchingIds = await getSearchOrderIds(filters.search);
      if (filters.search.trim() && matchingIds?.length === 0) {
        setOrders([]);
        setTotalCount(0);
        setMetrics({ sales: 0, shipping: 0, confirmed: 0, waiting: 0 });
        return;
      }

      // The generated database types predate the orders tables.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let query = (supabase as any)
        .from("orders")
        .select(
          "id, order_number, created_at, customer_id, full_name, email, phone, payment_method, payment_status, fulfillment_status, total, shipping_address, tracking_code, order_items(id, product_image, product_name, sku, quantity, total_price)",
          { count: "exact" },
        )
        .order("created_at", { ascending: false })
        .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
      query = applyFilters(query, filters, range, matchingIds);
      const { data, count, error: queryError } = await query;
      if (queryError) throw queryError;
      setOrders((data as Order[]) ?? []);
      setTotalCount(count ?? 0);

      // Metrics use only scalar order fields and remain independent of page size.
      // Limitado a 2000 linhas como teto de segurança (agregação server-side via
      // RPC seria a próxima etapa — ver relatório). Sem limit, o dashboard
      // baixava a tabela filtrada inteira a cada 15s.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let metricsQuery = (supabase as any)
        .from("orders")
        .select("payment_status, fulfillment_status, total")
        .limit(2000);
      metricsQuery = applyDateFilter(metricsQuery, range);
      const { data: metricRows, error: metricError } = await metricsQuery;
      if (metricError) throw metricError;
      const rows =
        (metricRows as Pick<Order, "payment_status" | "fulfillment_status" | "total">[]) ?? [];
      setMetrics({
        sales: rows.filter(isValidOrder).length,
        shipping: rows.filter(
          (row) =>
            ["shipping", "shipped"].includes(row.fulfillment_status) &&
            row.fulfillment_status !== "delivered",
        ).length,
        confirmed: rows
          .filter((row) => row.payment_status === "approved")
          .reduce((sum, row) => sum + Number(row.total || 0), 0),
        waiting: rows.filter((row) => ["pending", "in_process"].includes(row.payment_status))
          .length,
      });
    } catch (loadError) {
      console.error("[ORDERS ADMIN ERROR]", loadError);
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [filters, page]);

  useEffect(() => {
    void load();

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let refresh: any = null;

    function startPolling() {
      if (refresh) return;
      // Polling reduzido de 15s para 60s (a lista recarrega em qualquer
      // filtro/página/ação; realtime não cobre esta tabela).
      refresh = window.setInterval(() => {
        if (!document.hidden) void load();
      }, 60000);
    }

    function onVisibilityChange() {
      if (document.hidden) {
        if (refresh) {
          window.clearInterval(refresh);
          refresh = null;
        }
      } else {
        void load();
        startPolling();
      }
    }

    startPolling();
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      if (refresh) window.clearInterval(refresh);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [load]);

  function updateFilters(next: Partial<Filters>) {
    setPage(1);
    setFilters((current) => ({ ...current, ...next }));
  }

  async function handleDeleteOrder() {
    if (!orderToDelete || isDeleting) return;
    setIsDeleting(true);
    try {
      await deleteOrderSingle(orderToDelete.id);
      toast.success("Pedido excluído com sucesso.");
      setOrderToDelete(null);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(orderToDelete.id);
        return next;
      });
      void load();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Não foi possível excluir o pedido.";
      toast.error(msg);
    } finally {
      setIsDeleting(false);
    }
  }

  const deletableOrders = orders.filter(canDeleteOrder);
  const allDeletableSelected =
    deletableOrders.length > 0 && deletableOrders.every((o) => selectedIds.has(o.id));

  function toggleSelectAll() {
    if (allDeletableSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(deletableOrders.map((o) => o.id)));
    }
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  async function handleBulkDelete() {
    if (!bulkDeleteIds || bulkDeleteIds.length === 0 || isBulkDeleting) return;
    setIsBulkDeleting(true);
    try {
      const result = await deleteOrdersBulk(bulkDeleteIds);
      const deletedCount = result.deleted.length;
      const blockedCount = result.blocked.length + result.notFound.length;

      if (deletedCount > 0 && blockedCount === 0) {
        toast.success(
          deletedCount === 1
            ? "Pedido excluído com sucesso."
            : `${deletedCount} pedidos excluídos com sucesso.`,
        );
      } else if (deletedCount > 0) {
        toast.success(
          `${deletedCount} pedidos excluídos. ${blockedCount} pedido(s) não pôde(m) ser excluído(s).`,
        );
      } else {
        toast.error("Nenhum pedido pôde ser excluído.");
      }

      setBulkDeleteIds(null);
      setSelectedIds(new Set());
      void load();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Não foi possível excluir os pedidos.";
      toast.error(msg);
    } finally {
      setIsBulkDeleting(false);
    }
  }

  return (
    <AdminLayout>
      <PageHeader
        title="Pedidos"
        description="Acompanhe cada pedido — do checkout à entrega."
        action={
          <Button
            variant="outline"
            className="gap-2 rounded-xl"
            onClick={() => void exportOrders(filters)}
          >
            <Download className="size-4" /> Exportar
          </Button>
        }
      />

      <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <MetricCard icon={ShoppingCart} title="Vendas (todos)" value={String(metrics.sales)} />
        <MetricCard icon={Truck} title="Em trânsito" value={String(metrics.shipping)} />
        <MetricCard
          icon={CheckCircle2}
          title="Receita confirmada"
          value={formatCurrencyBRL(metrics.confirmed)}
          accent
        />
        <MetricCard icon={Wallet} title="Receita líquida" value="—" hint="Taxas não persistidas" />
        <MetricCard
          icon={CircleAlert}
          title="Aguardando pagamento"
          value={String(metrics.waiting)}
        />
      </div>

      <section className="overflow-hidden rounded-2xl border border-[#E8E2EA] bg-white">
        <div className="border-b border-[#EEEAF1] p-3">
          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[#E8E2EA] p-1">
            {(["all", "yesterday", "today", "month", "30days", "lastmonth"] as PeriodFilter[]).map(
              (period) => (
                <FilterButton
                  key={period}
                  active={filters.period === period && !filters.dateFrom}
                  onClick={() => updateFilters({ period, dateFrom: "", dateTo: "" })}
                >
                  {periodLabel(period)}
                </FilterButton>
              ),
            )}
            <label className="inline-flex items-center gap-2 rounded-lg border border-[#E8E2EA] px-3 py-2 text-xs font-medium text-[#5E5665]">
              <CalendarDays className="size-4" />
              <span>Data específica</span>
              <input
                type="date"
                value={filters.dateFrom}
                onChange={(event) =>
                  updateFilters({
                    period: "all",
                    dateFrom: event.target.value,
                    dateTo: event.target.value,
                  })
                }
                className="w-24 bg-transparent text-xs outline-none sm:w-28"
                aria-label="Data específica"
              />
            </label>
          </div>
        </div>
        <div className="flex flex-col gap-3 border-b border-[#EEEAF1] p-3 lg:flex-row lg:items-center">
          <div className="flex flex-wrap gap-1 pb-1 lg:pb-0">
            {(
              [
                "all",
                "pending",
                "paid",
                "shipped",
                "refunded",
                "rejected",
                "abandoned",
              ] as StatusFilter[]
            ).map((status) => (
              <FilterButton
                key={status}
                active={filters.status === status}
                onClick={() => updateFilters({ status })}
              >
                {statusLabel(status)}
              </FilterButton>
            ))}
          </div>
          <select
            value={filters.supplier}
            onChange={(event) => updateFilters({ supplier: event.target.value as SupplierFilter })}
            className="h-10 w-full shrink-0 rounded-xl border border-[#E8E2EA] bg-white px-3 text-sm text-[#5E5665] lg:w-auto"
            aria-label="Filtrar por fornecedor"
          >
            {(Object.keys(SUPPLIER_FILTER_LABELS) as SupplierFilter[]).map((value) => (
              <option key={value} value={value}>
                {SUPPLIER_FILTER_LABELS[value]}
              </option>
            ))}
          </select>
          <label className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-[#E8E2EA] bg-[#FCFBFC] px-3 py-2 text-sm text-[#8B8294]">
            <Search className="size-4 shrink-0" />
            <input
              value={filters.search}
              onChange={(event) => updateFilters({ search: event.target.value })}
              placeholder="Buscar por nº, cliente, produto, tracking, UTM..."
              className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-[#A49BAA]"
            />
          </label>
        </div>

        {loading ? (
          <OrdersSkeleton />
        ) : error ? (
          <ErrorState onRetry={() => void load()} />
        ) : orders.length === 0 ? (
          <EmptyState
            icon={ShoppingCart}
            title="Nenhum pedido encontrado para estes filtros."
            description="Ajuste os filtros ou aguarde uma nova compra."
          />
        ) : (
          <OrdersContent
            orders={orders}
            onDelete={(o) => setOrderToDelete(o)}
            selectedIds={selectedIds}
            onToggleSelect={toggleSelect}
            allDeletableSelected={allDeletableSelected}
            onToggleSelectAll={toggleSelectAll}
            onBulkDelete={() => setBulkDeleteIds(Array.from(selectedIds))}
            selectedCount={selectedIds.size}
            isBulkDeleting={isBulkDeleting}
            onClearSelection={() => setSelectedIds(new Set())}
          />
        )}

        {!loading && !error && totalCount > 0 ? (
          <Pagination page={page} totalPages={totalPages} onChange={setPage} />
        ) : null}
      </section>

      <AlertDialog open={orderToDelete !== null} onOpenChange={(open) => !open && !isDeleting && setOrderToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir pedido?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta ação excluirá o pedido{" "}
              <strong className="font-mono">{orderToDelete?.order_number}</strong> e não poderá ser
              desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 text-white hover:bg-red-700"
              disabled={isDeleting || !orderToDelete}
              onClick={(event) => {
                event.preventDefault();
                void handleDeleteOrder();
              }}
            >
              {isDeleting ? "Excluindo..." : "Excluir pedido"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={bulkDeleteIds !== null} onOpenChange={(open) => !open && !isBulkDeleting && setBulkDeleteIds(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Excluir {bulkDeleteIds?.length ?? 0} pedido{(bulkDeleteIds?.length ?? 0) > 1 ? "s" : ""}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Os pedidos selecionados serão removidos permanentemente do sistema. Esta ação não poderá ser
              desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isBulkDeleting}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 text-white hover:bg-red-700"
              disabled={isBulkDeleting || !bulkDeleteIds}
              onClick={(event) => {
                event.preventDefault();
                void handleBulkDelete();
              }}
            >
              {isBulkDeleting ? "Excluindo..." : "Excluir pedido" + ((bulkDeleteIds?.length ?? 0) > 1 ? "s" : "")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AdminLayout>
  );
}

function OrdersContent({
  orders,
  onDelete,
  selectedIds,
  onToggleSelect,
  allDeletableSelected,
  onToggleSelectAll,
  onBulkDelete,
  selectedCount,
  isBulkDeleting,
  onClearSelection,
}: {
  orders: Order[];
  onDelete: (order: Order) => void;
  selectedIds: Set<string>;
  onToggleSelect: (id: string) => void;
  allDeletableSelected: boolean;
  onToggleSelectAll: () => void;
  onBulkDelete: () => void;
  selectedCount: number;
  isBulkDeleting: boolean;
  onClearSelection: () => void;
}) {
  return (
    <>
      {selectedCount > 0 ? (
        <div className="flex flex-wrap items-center gap-3 border-b border-[#F0ECF2] bg-[#FFF7ED] px-4 py-3 text-sm">
          <span className="font-medium text-[#EA580C]">
            {selectedCount} pedido{selectedCount > 1 ? "s" : ""} selecionado{selectedCount > 1 ? "s" : ""}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onBulkDelete}
              disabled={isBulkDeleting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-red-700 disabled:opacity-50"
            >
              <Trash2 className="size-3.5" />
              {isBulkDeleting ? "Excluindo..." : "Excluir selecionados"}
            </button>
            <button
              type="button"
              onClick={onClearSelection}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E8E2EA] bg-white px-3 py-1.5 text-xs font-medium text-[#5E5665] transition-colors hover:bg-[#FCFBFC]"
            >
              Limpar seleção
            </button>
          </div>
        </div>
      ) : null}
      <div className="hidden overflow-x-auto lg:block">
        <table className="w-full min-w-[1120px] text-left text-sm">
          <thead className="border-b border-[#EEEAF1] bg-[#FCFBFC] text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8B8294]">
            <tr>
              <th className="w-10 px-5 py-4">
                <input
                  type="checkbox"
                  checked={allDeletableSelected}
                  onChange={onToggleSelectAll}
                  className="size-4 accent-[#EA580C]"
                  aria-label="Selecionar todos excluíveis"
                />
              </th>
              {[
                "Pedido",
                "Data",
                "Cliente",
                "Pagamento",
                "Total",
                "Status",
                "Itens",
                "Enviado ao fornecedor",
                "Ações",
              ].map((header) => (
                <th key={header} className="px-5 py-4">
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F0ECF2]">
            {orders.map((order) => (
              <OrderTableRow
                key={order.id}
                order={order}
                onDelete={() => onDelete(order)}
                isSelected={selectedIds.has(order.id)}
                onToggleSelect={() => onToggleSelect(order.id)}
              />
            ))}
          </tbody>
        </table>
      </div>
      <div className="grid gap-3 p-3 lg:hidden">
        {orders.map((order) => (
          <OrderMobileCard
            key={order.id}
            order={order}
            onDelete={() => onDelete(order)}
            isSelected={selectedIds.has(order.id)}
            onToggleSelect={() => onToggleSelect(order.id)}
          />
        ))}
      </div>
    </>
  );
}

function OrderTableRow({
  order,
  onDelete,
  isSelected,
  onToggleSelect,
}: {
  order: Order;
  onDelete: () => void;
  isSelected: boolean;
  onToggleSelect: () => void;
}) {
  const items = order.order_items ?? [];
  const navigate = useNavigate();
  const deletable = canDeleteOrder(order);

  function openOrder(event: React.MouseEvent<HTMLButtonElement>) {
    event.stopPropagation();
    void navigate({ to: "/admin/pedidos/$id", params: { id: order.id } });
  }

  return (
    <tr className="group hover:bg-[#FEFDFE]">
      <td className="w-10 px-5 py-4">
        {deletable ? (
          <input
            type="checkbox"
            checked={isSelected}
            onChange={onToggleSelect}
            className="size-4 accent-[#EA580C]"
            aria-label={`Selecionar ${order.order_number}`}
          />
        ) : null}
      </td>
      <td className="px-5 py-4 font-mono text-xs font-semibold text-[#2D2632]">
        <Link to="/admin/pedidos/$id" params={{ id: order.id }} className="hover:text-[#EA580C]">
          {order.order_number}
        </Link>
      </td>
      <td className="whitespace-nowrap px-5 py-4 text-xs text-[#5E5665]">
        <p>{formatOrderDate(order.created_at)}</p>
        <p className="mt-1 text-[11px] text-[#9B929F]">{formatRelativeDate(order.created_at)}</p>
      </td>
      <td className="px-5 py-4">
        <CustomerInline order={order} />
      </td>
      <td className="px-5 py-4 text-xs font-medium text-[#5E5665]">
        {getPaymentMethodLabel(order.payment_method)}
      </td>
      <td className="whitespace-nowrap px-5 py-4 font-mono text-xs font-semibold">
        {formatCurrencyBRL(order.total)}
      </td>
      <td className="px-5 py-4">
        <StatusBadge value={order.payment_status} />
      </td>
      <td className="px-5 py-4">
        <ItemThumbs items={items} />
      </td>
      <td className="px-5 py-4">
        <span className="rounded-full border border-[#E5E7EB] bg-[#F3F4F6] px-3 py-1 text-[11px] font-semibold text-[#6B7280]">
          —
        </span>
      </td>
      <td className="px-5 py-4">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={openOrder}
            className="relative z-10 inline-grid size-9 cursor-pointer place-items-center rounded-full border border-[#E8E2EA] text-[#6B6472] transition-colors hover:border-[#EA580C] hover:bg-[#FFF7ED] hover:text-[#EA580C]"
            aria-label={`Visualizar ${order.order_number}`}
          >
            <Eye className="size-4" />
          </button>
          {deletable ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDelete();
              }}
              className="relative z-10 inline-grid size-9 cursor-pointer place-items-center rounded-full border border-[#E8E2EA] text-[#6B6472] transition-colors hover:border-[#EF4444] hover:bg-[#FEF2F2] hover:text-[#EF4444]"
              aria-label={`Excluir ${order.order_number}`}
            >
              <Trash2 className="size-4" />
            </button>
          ) : null}
        </div>
      </td>
    </tr>
  );
}

function OrderMobileCard({
  order,
  onDelete,
  isSelected,
  onToggleSelect,
}: {
  order: Order;
  onDelete: () => void;
  isSelected: boolean;
  onToggleSelect: () => void;
}) {
  const navigate = useNavigate();
  const deletable = canDeleteOrder(order);

  function openOrder(event: React.MouseEvent<HTMLButtonElement>) {
    event.stopPropagation();
    void navigate({ to: "/admin/pedidos/$id", params: { id: order.id } });
  }

  return (
    <article className="rounded-xl border border-[#E8E2EA] p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2 min-w-0 flex-1">
          {deletable ? (
            <input
              type="checkbox"
              checked={isSelected}
              onChange={onToggleSelect}
              className="mt-0.5 size-4 shrink-0 accent-[#EA580C]"
              aria-label={`Selecionar ${order.order_number}`}
            />
          ) : null}
          <div className="min-w-0 flex-1">
            <Link
              to="/admin/pedidos/$id"
              params={{ id: order.id }}
              className="break-all font-mono text-xs font-bold text-[#EA580C]"
            >
              {order.order_number}
            </Link>
            <p className="mt-1 text-xs text-[#8B8294]">
              {formatOrderDate(order.created_at)} · {formatRelativeDate(order.created_at)}
            </p>
          </div>
        </div>
        <StatusBadge value={order.payment_status} />
      </div>
      <div className="mt-3 flex items-center justify-between gap-2">
        <CustomerInline order={order} />
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={openOrder}
            className="relative z-10 inline-grid size-9 cursor-pointer place-items-center rounded-full border border-[#E8E2EA] transition-colors hover:border-[#EA580C] hover:bg-[#FFF7ED] hover:text-[#EA580C]"
            aria-label={`Visualizar ${order.order_number}`}
          >
            <Eye className="size-4" />
          </button>
          {deletable ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDelete();
              }}
              className="relative z-10 inline-grid size-9 cursor-pointer place-items-center rounded-full border border-[#E8E2EA] transition-colors hover:border-[#EF4444] hover:bg-[#FEF2F2] hover:text-[#EF4444]"
              aria-label={`Excluir ${order.order_number}`}
            >
              <Trash2 className="size-4" />
            </button>
          ) : null}
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between border-t border-[#F0ECF2] pt-3 text-xs">
        <span className="min-w-0 truncate text-[#8B8294]">
          {getPaymentMethodLabel(order.payment_method)} · {order.order_items?.length ?? 0} itens
        </span>
        <strong className="shrink-0 pl-2 font-mono">{formatCurrencyBRL(order.total)}</strong>
      </div>
    </article>
  );
}

function CustomerInline({ order }: { order: Order }) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[#F1EEE9] text-[10px] font-bold text-[#5E5665]">
        {getInitials(order.full_name)}
      </span>
      <span className="min-w-0 truncate text-xs font-medium text-[#302938]">
        {order.full_name || order.email}
      </span>
    </div>
  );
}

function ItemThumbs({ items }: { items: OrderItem[] }) {
  if (!items.length) return <span className="text-xs text-[#9B929F]">—</span>;
  return (
    <div className="flex items-center">
      {items.slice(0, 3).map((item, index) => (
        <div
          key={item.id}
          className="-ml-1 first:ml-0 grid size-8 place-items-center overflow-hidden rounded-md border-2 border-white bg-[#F6F1FB]"
          style={{ zIndex: 3 - index }}
        >
          {item.product_image ? (
            <img
              src={resolveProductImageUrl(item.product_image)}
              alt=""
              className="size-full object-cover"
            />
          ) : (
            <Package className="size-3.5 text-[#8B5CF6]" />
          )}
        </div>
      ))}
      {items.length > 3 ? (
        <span className="ml-1 text-[11px] text-[#8B8294]">+{items.length - 3}</span>
      ) : null}
    </div>
  );
}

function StatusBadge({ value }: { value: string }) {
  return (
    <span
      className={`inline-flex whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-medium ${getOrderStatusStyle(value)}`}
    >
      <span className="mr-1">•</span>
      {getOrderStatusLabel(value)}
    </span>
  );
}
function MetricCard({
  icon: Icon,
  title,
  value,
  hint,
  accent,
}: {
  icon: typeof ShoppingCart;
  title: string;
  value: string;
  hint?: string;
  accent?: boolean;
}) {
  return (
    <div className="rounded-2xl border border-[#E8E2EA] bg-white p-4">
      <div className="flex items-center gap-3">
        <span
          className={`grid size-9 shrink-0 place-items-center rounded-xl ${accent ? "bg-[#FF6B1A] text-white" : "bg-[#FFF3EA] text-[#EA580C]"}`}
        >
          <Icon className="size-4" />
        </span>
        <span className="text-xs text-[#817883]">{title}</span>
      </div>
      <p className="mt-2 font-mono text-2xl font-semibold text-[#26202A]">{value}</p>
      {hint ? <p className="mt-1 text-[10px] text-[#9B929F]">{hint}</p> : null}
    </div>
  );
}
function FilterButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition-colors sm:px-3 sm:py-2 sm:text-xs ${active ? "bg-[#262322] text-white" : "text-[#6B6472] hover:bg-[#F7F3F8]"}`}
    >
      {children}
    </button>
  );
}
function periodLabel(period: PeriodFilter) {
  return (
    {
      all: "Todos os períodos",
      yesterday: "Ontem",
      today: "Hoje",
      month: "Mês atual",
      "30days": "Últimos 30 dias",
      lastmonth: "Último mês",
    } as Record<PeriodFilter, string>
  )[period];
}
function statusLabel(status: StatusFilter) {
  return (
    {
      all: "Todos",
      pending: "Pendentes",
      paid: "Pagos",
      shipped: "Enviados",
      refunded: "Reembolsados",
      rejected: "Recusados",
      abandoned: "Abandonados",
    } as Record<StatusFilter, string>
  )[status];
}

const DELETABLE_PAYMENT_STATUSES = new Set(["rejected"]);
const DELETABLE_FULFILLMENT_STATUSES = new Set(["delivered"]);

function canDeleteOrder(order: Pick<Order, "payment_status" | "fulfillment_status">): boolean {
  return (
    DELETABLE_PAYMENT_STATUSES.has(order.payment_status) ||
    DELETABLE_FULFILLMENT_STATUSES.has(order.fulfillment_status)
  );
}

async function deleteOrderSingle(orderId: string): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any).rpc("delete_order_if_allowed", {
    p_order_id: orderId,
  });
  if (error) throw error;
  if (data && !data.success) {
    throw new Error(data.error || "Este pedido não pode ser excluído.");
  }
}

async function deleteOrdersBulk(orderIds: string[]): Promise<{
  deleted: string[];
  blocked: string[];
  notFound: string[];
}> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any).rpc("delete_orders_if_allowed", {
    p_order_ids: orderIds,
  });
  if (error) throw error;
  return {
    deleted: data?.deleted ?? [],
    blocked: data?.blocked ?? [],
    notFound: data?.not_found ?? [],
  };
}

function OrdersSkeleton() {
  return (
    <div className="space-y-3 p-5">
      {Array.from({ length: 5 }, (_, index) => (
        <div key={index} className="h-12 animate-pulse rounded-lg bg-[#F6F2F7]" />
      ))}
    </div>
  );
}
function ErrorState({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 p-12 text-center text-sm text-[#7D728A]">
      <p>Não foi possível carregar os pedidos.</p>
      <Button variant="outline" onClick={onRetry}>
        Tentar novamente
      </Button>
    </div>
  );
}
function Pagination({
  page,
  totalPages,
  onChange,
}: {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
}) {
  return (
    <div className="flex flex-col items-center justify-between gap-2 border-t border-[#EEEAF1] px-4 py-3 text-xs text-[#817883] sm:flex-row">
      <span>
        Página {page} de {totalPages}
      </span>
      <div className="flex gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={page === 1}
          onClick={() => onChange(page - 1)}
        >
          Anterior
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={page === totalPages}
          onClick={() => onChange(page + 1)}
        >
          Próxima
        </Button>
      </div>
    </div>
  );
}

function getDateRange(filters: Filters): { from?: string; to?: string } {
  if (filters.dateFrom)
    return {
      from: new Date(`${filters.dateFrom}T00:00:00`).toISOString(),
      to: new Date(`${filters.dateTo || filters.dateFrom}T23:59:59.999`).toISOString(),
    };
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (filters.period === "today")
    return {
      from: start.toISOString(),
      to: new Date(start.getTime() + 86400000 - 1).toISOString(),
    };
  if (filters.period === "yesterday") {
    const day = new Date(start.getTime() - 86400000);
    return { from: day.toISOString(), to: new Date(start.getTime() - 1).toISOString() };
  }
  if (filters.period === "month")
    return {
      from: new Date(now.getFullYear(), now.getMonth(), 1).toISOString(),
      to: now.toISOString(),
    };
  if (filters.period === "30days")
    return { from: new Date(now.getTime() - 30 * 86400000).toISOString(), to: now.toISOString() };
  if (filters.period === "lastmonth")
    return {
      from: new Date(now.getFullYear(), now.getMonth() - 1, 1).toISOString(),
      to: new Date(new Date(now.getFullYear(), now.getMonth(), 1).getTime() - 1).toISOString(),
    };
  return {};
}
type FilterQuery = {
  gte: (column: string, value: string) => FilterQuery;
  lte: (column: string, value: string) => FilterQuery;
  in: (column: string, values: string[]) => FilterQuery;
  eq: (column: string, value: string | null) => FilterQuery;
  neq: (column: string, value: string) => FilterQuery;
  not: (column: string, operator: string, value: string) => FilterQuery;
  or: (filters: string) => FilterQuery;
  is: (column: string, value: null) => FilterQuery;
};

function applyDateFilter<T extends FilterQuery>(
  query: T,
  range: { from?: string; to?: string },
): T {
  let filtered: FilterQuery = query;
  if (range.from) filtered = filtered.gte("created_at", range.from);
  if (range.to) filtered = filtered.lte("created_at", range.to);
  return filtered as T;
}
function applyFilters<T extends FilterQuery>(
  query: T,
  filters: Filters,
  range: { from?: string; to?: string },
  matchingIds?: string[] | null,
): T {
  let filtered: FilterQuery = applyDateFilter(query, range);
  if (matchingIds) filtered = filtered.in("id", matchingIds);
  if (filters.status === "pending")
    filtered = filtered.in("payment_status", ["pending", "in_process"]);
  if (filters.status === "paid") filtered = filtered.eq("payment_status", "approved");
  if (filters.status === "shipped")
    filtered = filtered.in("fulfillment_status", ["shipping", "shipped", "delivered"]);
  if (filters.status === "refunded")
    filtered = filtered.in("payment_status", ["refunded", "charged_back"]);
  if (filters.status === "rejected") filtered = filtered.eq("payment_status", "rejected");
  if (filters.status === "abandoned") filtered = filtered.eq("payment_status", "cancelled");
  if (filters.supplier === "awaiting_supplier")
    filtered = filtered
      .eq("payment_status", "approved")
      .or("supplier_status.eq.to_buy,supplier_status.is.null");
  if (filters.supplier === "awaiting_supplier_payment")
    filtered = filtered.neq("supplier_status", "to_buy").eq("supplier_payment_status", "pending");
  if (filters.supplier === "supplier_paid_waiting_shipment")
    filtered = filtered
      .eq("supplier_payment_status", "paid")
      .not("fulfillment_status", "in", "(shipping,shipped,delivered)");
  if (filters.supplier === "shipped")
    filtered = filtered.in("fulfillment_status", ["shipping", "shipped"]);
  return filtered as T;
}
async function getSearchOrderIds(search: string): Promise<string[] | null> {
  const value = search.trim().replace(/[%(),]/g, " ");
  if (!value) return null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const client = supabase as any;
  const [orders, items] = await Promise.all([
    client
      .from("orders")
      .select("id")
      .or(
        `order_number.ilike.%${value}%,full_name.ilike.%${value}%,email.ilike.%${value}%,phone.ilike.%${value}%,tracking_code.ilike.%${value}%`,
      )
      .limit(200),
    client
      .from("order_items")
      .select("order_id")
      .or(`product_name.ilike.%${value}%,sku.ilike.%${value}%`)
      .limit(200),
  ]);
  if (orders.error) throw orders.error;
  if (items.error) throw items.error;
  return [
    ...new Set([
      ...(orders.data ?? []).map((row: { id: string }) => row.id),
      ...(items.data ?? []).map((row: { order_id: string }) => row.order_id),
    ]),
  ];
}

async function exportOrders(filters: Filters) {
  try {
    const range = getDateRange(filters);
    const matchingIds = await getSearchOrderIds(filters.search);
    if (filters.search.trim() && matchingIds?.length === 0) {
      toast.info("Nenhum pedido para exportar.");
      return;
    }
    // Export intentionally fetches the complete filtered result, unlike the paginated screen.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let query = (supabase as any)
      .from("orders")
      .select(
        "id, order_number, created_at, full_name, email, phone, payment_method, payment_status, subtotal, discount, shipping_cost, total, shipping_address, tracking_code",
      )
      .order("created_at", { ascending: false });
    query = applyFilters(query, filters, range, matchingIds);
    const { data, error } = await query;
    if (error) throw error;
    const rows = (data as Order[]) ?? [];
    // Item snapshots are exported from the existing order_items table.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: itemRows, error: itemError } = await (supabase as any)
      .from("order_items")
      .select("order_id, product_name, sku, quantity")
      .in(
        "order_id",
        rows.map((order) => order.id),
      );
    if (itemError) throw itemError;
    const itemsByOrder = new Map<string, string>();
    for (const item of (itemRows as Array<{
      order_id: string;
      product_name: string;
      sku: string | null;
      quantity: number;
    }>) ?? []) {
      const current = itemsByOrder.get(item.order_id) ?? "";
      const value = `${item.product_name}${item.sku ? ` (${item.sku})` : ""} x${item.quantity}`;
      itemsByOrder.set(item.order_id, current ? `${current} | ${value}` : value);
    }
    const header = [
      "pedido",
      "data",
      "cliente",
      "email",
      "telefone",
      "metodo",
      "status",
      "subtotal",
      "desconto",
      "frete",
      "total",
      "cidade",
      "estado",
      "cep",
      "tracking",
      "produtos",
      "sku",
      "utm_source",
      "utm_medium",
      "utm_campaign",
      "utm_content",
      "utm_term",
    ];
    const csvRows = rows.map((order) => {
      const address = order.shipping_address || {};
      return [
        order.order_number,
        formatOrderDate(order.created_at),
        order.full_name || "",
        order.email,
        order.phone || "",
        getPaymentMethodLabel(order.payment_method),
        getOrderStatusLabel(order.payment_status),
        order.subtotal,
        order.discount,
        order.shipping_cost,
        order.total,
        address["city"] || "",
        address["state"] || "",
        address["zipCode"] || "",
        order.tracking_code || "",
        itemsByOrder.get(order.id) || "",
        itemsByOrder.get(order.id)?.match(/\(([^)]+)\)/)?.[1] || "",
        "",
        "",
        "",
        "",
        "",
      ];
    });
    const csv = [header, ...csvRows]
      .map((row) => row.map((value) => `"${String(value ?? "").replaceAll('"', '""')}"`).join(","))
      .join("\r\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `pedidos-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  } catch (error) {
    console.error("[ORDERS EXPORT ERROR]", error);
    toast.error("Não foi possível exportar os pedidos.");
  }
}
