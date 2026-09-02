import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Check, EyeOff, Search, Star, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AdminLayout, EmptyState, PageHeader, StatusBadge } from "@/components/admin/AdminLayout";
import { Input } from "@/components/ui/input";
import { deleteReview, getAdminReviews, setReviewVisibility } from "@/lib/reviews-db";
import { getErrorMessage, logUnknownError } from "@/lib/utils";

export const Route = createFileRoute("/admin/avaliacoes")({
  ssr: false,
  loader: async () => getAdminReviews(),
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

function ReviewsPage() {
  const initial = Route.useLoaderData();
  const [rows, setRows] = useState(initial);
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = rows.filter((review) => {
    const term = search.toLowerCase();
    return (
      review.productName.toLowerCase().includes(term) ||
      review.customerName.toLowerCase().includes(term) ||
      review.comment.toLowerCase().includes(term)
    );
  });

  const toggle = async (review: (typeof rows)[number]) => {
    setBusyId(review.id);
    try {
      await setReviewVisibility(review.id, !review.active);
      setRows((current) =>
        current.map((r) => (r.id === review.id ? { ...r, active: !review.active } : r)),
      );
      toast.success(review.active ? "Avaliação ocultada." : "Avaliação aprovada.");
    } catch (error) {
      logUnknownError("review-toggle", error);
      toast.error(getErrorMessage(error));
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (review: (typeof rows)[number]) => {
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

  return (
    <AdminLayout>
      <PageHeader
        title="Avaliações de produto"
        description="Administre avaliações individuais recebidas nos produtos."
      />

      <div className="rounded-xl border border-[#ECE7F2] bg-white p-5">
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#7D728A]" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar por produto, cliente ou comentário..."
            className="rounded-full border-[#E9E1F1] pl-10"
          />
        </div>

        {filtered.length ? (
          <div className="mt-5 overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-[#F9F6FB] text-[#5D5868]">
                <tr>
                  {["Produto", "Cliente", "Nota", "Comentário", "Data", "Status", "Ações"].map(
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
                    <td className="px-4 py-3 font-medium text-[#1D1921]">{review.productName}</td>
                    <td className="px-4 py-3 text-[#4B4656]">{review.customerName}</td>
                    <td className="px-4 py-3">
                      <Stars rating={review.rating} />
                    </td>
                    <td className="max-w-xs px-4 py-3 text-[#4B4656]">{review.comment || "—"}</td>
                    <td className="px-4 py-3 text-[#4B4656]">
                      {new Date(review.createdAt).toLocaleDateString("pt-BR")}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={review.active ? "Aprovada" : "Oculta"} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          title={review.active ? "Ocultar" : "Aprovar"}
                          disabled={busyId === review.id}
                          onClick={() => void toggle(review)}
                          className="rounded-lg border border-[#E9E1F1] p-2 text-[#4B4656] hover:bg-[#F7F3FB] hover:text-[#6D28D9] disabled:opacity-50"
                        >
                          {review.active ? (
                            <EyeOff className="size-4" />
                          ) : (
                            <Check className="size-4" />
                          )}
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
    </AdminLayout>
  );
}
