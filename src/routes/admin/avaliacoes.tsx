import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Check, EyeOff, Search, Star, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { AdminLayout, EmptyState, PageHeader, StatusBadge } from "@/components/admin/AdminLayout";
import { Input } from "@/components/ui/input";
import {
  deleteReview,
  getAdminReviews,
  getAdminProductOptions,
  setReviewStatus,
  toggleReviewFeatured,
} from "@/lib/reviews-db";
import { cn, getErrorMessage, logUnknownError } from "@/lib/utils";

export const Route = createFileRoute("/admin/avaliacoes")({
  ssr: false,
  loader: async () => {
    const [reviews, products] = await Promise.all([getAdminReviews(), getAdminProductOptions()]);
    return { reviews, products };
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
    <span className="text-[#F59E0B]">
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

function ReviewsPage() {
  const { reviews: initial, products } = Route.useLoaderData();
  const [rows, setRows] = useState(initial);
  const [search, setSearch] = useState("");
  const [productFilter, setProductFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [previewPhoto, setPreviewPhoto] = useState<string | null>(null);

  const filtered = rows.filter((review) => {
    const term = search.trim().toLowerCase();
    const status = review.status || (review.active ? "approved" : "pending");
    return (
      (productFilter === "all" || review.productId === productFilter) &&
      (statusFilter === "all" || status === statusFilter) &&
      [review.productName, review.customerName, review.email, review.comment]
        .join(" ")
        .toLowerCase()
        .includes(term)
    );
  });

  const updateStatus = async (review: (typeof rows)[number], status: "approved" | "rejected") => {
    setBusyId(review.id);
    try {
      await setReviewStatus(review.id, status);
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

  const remove = async (review: (typeof rows)[number]) => {
    if (!window.confirm("Deseja realmente excluir esta avaliação?")) return;
    setBusyId(review.id);
    try {
      await deleteReview(review.id);
      setRows((current) => current.filter((r) => r.id !== review.id));
      toast.success("Avaliação excluída.");
    } catch (error) {
      logUnknownError("review-delete", error);
      toast.error(getErrorMessage(error));
    } finally {
      setBusyId(null);
    }
  };

  const feature = async (review: (typeof rows)[number]) => {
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

  return (
    <AdminLayout>
      <PageHeader
        title="Avaliações de produto"
        description="Administre avaliações individuais recebidas nos produtos."
      />

      <div className="rounded-xl border border-[#ECE7F2] bg-white p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative min-w-0 flex-1 lg:max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#7D728A]" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar produto, cliente, e-mail ou comentário..."
              className="rounded-full border-[#E9E1F1] pl-10"
            />
          </div>
          <select
            value={productFilter}
            onChange={(event) => setProductFilter(event.target.value)}
            className="h-10 rounded-full border border-[#E9E1F1] bg-white px-4 text-sm text-[#4B4656]"
            aria-label="Filtrar por produto"
          >
            <option value="all">Todos os produtos</option>
            {products.map((product) => (
              <option key={product.id} value={product.id}>
                {product.name}
              </option>
            ))}
          </select>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {statusOptions.map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setStatusFilter(value)}
              className={cn(
                "rounded-full border px-4 py-2 text-sm transition-colors",
                statusFilter === value
                  ? "border-[#6D28D9] bg-[#6D28D9] text-white"
                  : "border-[#E9E1F1] text-[#5D5868] hover:bg-[#F7F3FB]",
              )}
            >
              {label}
            </button>
          ))}
        </div>

        {filtered.length ? (
          <div className="mt-5 overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-[#F9F6FB] text-[#5D5868]">
                <tr>
                  {[
                    "Produto",
                    "Cliente",
                    "Nota",
                    "Comentário",
                    "Fotos",
                    "Data",
                    "Status",
                    "Verificado",
                    "Ações",
                  ].map((header) => (
                    <th key={header} className="px-4 py-3 font-medium">
                      {header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map((review) => (
                  <tr key={review.id} className="border-t border-[#F0EAF7] hover:bg-[#FAF8FC]">
                    <td className="px-4 py-3 font-medium text-[#1D1921]">
                      <div className="flex min-w-[210px] items-center gap-3">
                        {review.productImage ? (
                          <img
                            src={review.productImage}
                            alt=""
                            className="size-10 rounded-lg object-cover"
                          />
                        ) : (
                          <div className="size-10 rounded-lg bg-[#F3EFF7]" />
                        )}
                        <span>
                          {review.productName}
                          {!products.some((product) => product.id === review.productId) ? (
                            <span className="mt-0.5 block text-xs font-normal text-[#8A8299]">
                              Produto indisponível
                            </span>
                          ) : null}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-[#4B4656]">
                      <div>{review.customerName}</div>
                      {review.email ? (
                        <div className="text-xs text-[#8A8299]">{review.email}</div>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
                      <Stars rating={review.rating} />
                    </td>
                    <td className="max-w-xs px-4 py-3 text-[#4B4656]">{review.comment || "—"}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1">
                        {review.photos.length ? (
                          review.photos.map((photo) => (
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
                              />
                            </button>
                          ))
                        ) : (
                          <span className="text-[#8A8299]">—</span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-[#4B4656]">
                      {new Date(review.createdAt).toLocaleDateString("pt-BR")}
                    </td>
                    <td className="px-4 py-3">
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
                    <td className="px-4 py-3 text-sm">
                      {review.verified ? (
                        <span className="font-medium text-emerald-600">Sim ✓</span>
                      ) : (
                        <span className="text-[#8A8299]">Não</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          title={review.featured ? "Remover destaque" : "Destacar"}
                          disabled={busyId === review.id}
                          onClick={() => void feature(review)}
                          className="rounded-lg border border-[#E9E1F1] p-2 text-[#F59E0B] hover:bg-[#FFF7E6] disabled:opacity-50"
                        >
                          <Star className={cn("size-4", review.featured && "fill-current")} />
                        </button>
                        <button
                          type="button"
                          title="Aprovar"
                          aria-label="Aprovar avaliação"
                          disabled={busyId === review.id}
                          onClick={() => void updateStatus(review, "approved")}
                          className="rounded-lg border border-[#E9E1F1] p-2 text-[#4B4656] hover:bg-[#F7F3FB] hover:text-[#6D28D9] disabled:opacity-50"
                        >
                          <Check className="size-4" />
                        </button>
                        <button
                          type="button"
                          title="Rejeitar"
                          aria-label="Rejeitar avaliação"
                          disabled={busyId === review.id}
                          onClick={() => void updateStatus(review, "rejected")}
                          className="rounded-lg border border-[#E9E1F1] p-2 text-[#4B4656] hover:bg-[#F7F3FB] hover:text-red-600 disabled:opacity-50"
                        >
                          <EyeOff className="size-4" />
                        </button>
                        <button
                          type="button"
                          title="Excluir"
                          disabled={busyId === review.id}
                          onClick={() => void remove(review)}
                          className="rounded-lg border border-[#E9E1F1] p-2 text-[#4B4656] hover:bg-[#F7F3FB] hover:text-red-600 disabled:opacity-50"
                        >
                          <Trash2 className="size-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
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
    </AdminLayout>
  );
}
