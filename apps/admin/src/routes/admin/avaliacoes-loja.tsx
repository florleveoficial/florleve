import { createFileRoute } from "@tanstack/react-router";
import { Check, Eye, EyeOff, Search, Star, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { AdminLayout, EmptyState, PageHeader, StatusBadge } from "@/components/admin/AdminLayout";
import { Input } from "@florleve/shared/components/ui/input";
import {
  approveStoreReview,
  deleteStoreReview,
  getAdminStoreReviews,
  rejectStoreReview,
  toggleFeaturedStoreReview,
  type StoreReview,
} from "@florleve/shared/lib/store-reviews-db";
import { getErrorMessage, logUnknownError } from "@florleve/shared/lib/utils";

export const Route = createFileRoute("/admin/avaliacoes-loja")({
  ssr: false,
  loader: async () => getAdminStoreReviews(),
  head: () => ({
    meta: [
      { title: "Avaliações na página inicial — Flor Leve Admin" },
      {
        name: "description",
        content: "Modere os depoimentos gerais sobre a experiência na Flor Leve.",
      },
    ],
  }),
  component: StoreReviewsAdminPage,
});

type Filter = "all" | StoreReview["status"] | "featured";

function Stars({ rating }: { rating: number }) {
  return (
    <span className="whitespace-nowrap text-xl text-[#F2B21B]" aria-label={`${rating} de 5 estrelas`}>
      {Array.from({ length: 5 }, (_, index) => (index < rating ? "★" : "☆"))}
    </span>
  );
}

function StoreReviewsAdminPage() {
  const initial = Route.useLoaderData();
  const [rows, setRows] = useState(initial);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = rows.filter((review) => {
    const term = search.trim().toLowerCase();
    const matchesSearch =
      !term ||
      review.customerName.toLowerCase().includes(term) ||
      review.comment.toLowerCase().includes(term);
    const matchesFilter =
      filter === "all" || (filter === "featured" ? review.featured : review.status === filter);
    return matchesSearch && matchesFilter;
  });

  const runAction = async (
    id: string,
    action: () => Promise<void>,
    success: string,
  ): Promise<boolean> => {
    setBusyId(id);
    try {
      await action();
      toast.success(success);
      return true;
    } catch (error) {
      logUnknownError("store-review-admin-action", error);
      toast.error(getErrorMessage(error));
      return false;
    } finally {
      setBusyId(null);
    }
  };

  const setStatus = (review: StoreReview, status: "approved" | "rejected") => {
    const action = status === "approved" ? approveStoreReview : rejectStoreReview;
    void runAction(
      review.id,
      () => action(review.id),
      status === "approved" ? "Avaliação aprovada." : "Avaliação rejeitada.",
    ).then((success) => {
      if (success) {
        setRows((current) =>
          current.map((item) =>
            item.id === review.id
              ? { ...item, status, featured: status === "rejected" ? false : item.featured }
              : item,
          ),
        );
      }
    });
  };

  const remove = (review: StoreReview) => {
    if (!window.confirm("Excluir esta avaliação da loja?")) return;
    void runAction(review.id, () => deleteStoreReview(review.id), "Avaliação excluída.").then(
      (success) => {
        if (success) setRows((current) => current.filter((item) => item.id !== review.id));
      },
    );
  };

  const toggleFeatured = (review: StoreReview) => {
    void runAction(
      review.id,
      () => toggleFeaturedStoreReview(review.id, !review.featured),
      review.featured ? "Avaliação removida dos destaques." : "Avaliação marcada como destaque.",
    ).then((success) => {
      if (success) {
        setRows((current) =>
          current.map((item) =>
            item.id === review.id ? { ...item, featured: !review.featured } : item,
          ),
        );
      }
    });
  };

  return (
    <AdminLayout>
      <PageHeader
        title="Avaliações na página inicial"
        description="Modere os depoimentos gerais sobre a experiência de compra na Flor Leve."
      />

      <div className="rounded-xl border border-[#ECE7F2] bg-white p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative max-w-md flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#7D728A]" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar por cliente ou comentário..."
              className="rounded-full border-[#E9E1F1] pl-10"
            />
          </div>
          <select
            value={filter}
            onChange={(event) => setFilter(event.target.value as Filter)}
            className="h-10 rounded-full border border-[#E9E1F1] bg-white px-4 text-sm text-[#4B4656] outline-none focus:border-[#7C3AED]"
            aria-label="Filtrar avaliações"
          >
            <option value="all">Todas</option>
            <option value="pending">Pendentes</option>
            <option value="approved">Aprovadas</option>
            <option value="rejected">Rejeitadas</option>
            <option value="featured">Em destaque</option>
          </select>
        </div>

        {filtered.length ? (
          <>
            {/* Desktop table */}
            <div className="mt-5 hidden overflow-x-auto lg:block">
              <table className="min-w-full text-left text-sm">
                <thead className="bg-[#F9F6FB] text-[#5D5868]">
                  <tr>
                    {["Cliente", "Nota", "Comentário", "Data", "Status", "Destaque", "Ações"].map(
                      (header) => (
                        <th key={header} className="px-4 py-3 font-medium">
                          {header}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((review) => (
                    <tr key={review.id} className="border-t border-[#F0EAF7] hover:bg-[#FAF8FC]">
                      <td className="px-4 py-3 font-medium text-[#1D1921]">{review.customerName}</td>
                      <td className="px-4 py-3">
                        <Stars rating={review.rating} />
                      </td>
                      <td className="max-w-sm px-4 py-3 text-[#4B4656]">{review.comment}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-[#4B4656]">
                        {new Date(review.createdAt).toLocaleDateString("pt-BR")}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge
                          status={
                            review.status === "approved"
                              ? "Aprovada"
                              : review.status === "pending"
                                ? "Pendente"
                                : "Rejeitada"
                          }
                        />
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          title={review.featured ? "Remover destaque" : "Marcar como destaque"}
                          disabled={busyId === review.id || review.status !== "approved"}
                          onClick={() => toggleFeatured(review)}
                          className="rounded-lg border border-[#E9E1F1] p-2 text-[#F2B21B] hover:bg-[#FFF7ED] disabled:opacity-40"
                        >
                          <Star className="size-4" fill={review.featured ? "currentColor" : "none"} />
                        </button>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          {review.status !== "approved" ? (
                            <button
                              type="button"
                              title="Aprovar"
                              disabled={busyId === review.id}
                              onClick={() => setStatus(review, "approved")}
                              className="rounded-lg border border-[#BBF7D0] p-2 text-[#047857] hover:bg-[#ECFDF5] disabled:opacity-50"
                            >
                              <Check className="size-4" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              title="Rejeitar"
                              disabled={busyId === review.id}
                              onClick={() => setStatus(review, "rejected")}
                              className="rounded-lg border border-[#FECACA] p-2 text-[#B91C1C] hover:bg-[#FEF2F2] disabled:opacity-50"
                            >
                              <EyeOff className="size-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            title="Excluir"
                            disabled={busyId === review.id}
                            onClick={() => remove(review)}
                            className="rounded-lg border border-[#E9E1F1] p-2 text-[#4B4656] hover:bg-[#F7F3FB] hover:text-red-600 disabled:opacity-50"
                          >
                            <Trash2 className="size-4" />
                          </button>
                          <span className="sr-only">
                            {review.status === "approved" ? "Aprovada" : "Pendente ou rejeitada"}
                          </span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <div className="mt-5 grid gap-3 lg:hidden">
              {filtered.map((review) => (
                <div key={review.id} className="rounded-xl border border-[#F0EAF7] bg-white p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-[#1D1921]">{review.customerName}</p>
                      <p className="mt-0.5 text-xs text-[#4B4656]">
                        {new Date(review.createdAt).toLocaleDateString("pt-BR")}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Stars rating={review.rating} />
                      <StatusBadge
                        status={
                          review.status === "approved"
                            ? "Aprovada"
                            : review.status === "pending"
                              ? "Pendente"
                              : "Rejeitada"
                        }
                      />
                    </div>
                  </div>
                  <p className="mt-2 text-sm text-[#4B4656]">{review.comment}</p>
                  <div className="mt-3 flex items-center gap-2 border-t border-[#F0EAF7] pt-3">
                    <button
                      type="button"
                      title={review.featured ? "Remover destaque" : "Marcar como destaque"}
                      disabled={busyId === review.id || review.status !== "approved"}
                      onClick={() => toggleFeatured(review)}
                      className="rounded-lg border border-[#E9E1F1] p-2 text-[#F2B21B] hover:bg-[#FFF7ED] disabled:opacity-40"
                    >
                      <Star className="size-4" fill={review.featured ? "currentColor" : "none"} />
                    </button>
                    {review.status !== "approved" ? (
                      <button
                        type="button"
                        title="Aprovar"
                        disabled={busyId === review.id}
                        onClick={() => setStatus(review, "approved")}
                        className="rounded-lg border border-[#BBF7D0] p-2 text-[#047857] hover:bg-[#ECFDF5] disabled:opacity-50"
                      >
                        <Check className="size-4" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        title="Rejeitar"
                        disabled={busyId === review.id}
                        onClick={() => setStatus(review, "rejected")}
                        className="rounded-lg border border-[#FECACA] p-2 text-[#B91C1C] hover:bg-[#FEF2F2] disabled:opacity-50"
                      >
                        <EyeOff className="size-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      title="Excluir"
                      disabled={busyId === review.id}
                      onClick={() => remove(review)}
                      className="rounded-lg border border-[#E9E1F1] p-2 text-[#4B4656] hover:bg-[#F7F3FB] hover:text-red-600 disabled:opacity-50"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        ) : (
          <div className="mt-5">
            <EmptyState
              icon={Eye}
              title={
                rows.length ? "Nenhuma avaliação encontrada." : "Nenhuma avaliação da loja ainda."
              }
              description={
                rows.length
                  ? "Tente outro filtro ou termo de busca."
                  : "As avaliações enviadas pelos clientes aparecerão aqui para análise."
              }
            />
          </div>
        )}
      </div>
    </AdminLayout>
  );
}
