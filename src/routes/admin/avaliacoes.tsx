import { createFileRoute } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { AdminLayout, PageHeader, StatusBadge } from "@/components/admin/AdminLayout";
import { Input } from "@/components/ui/input";
import { getAdminData } from "@/lib/admin-data";

export const Route = createFileRoute("/admin/avaliacoes")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Avaliações — Flor Leve Admin" },
      { name: "description", content: "Gerencie as avaliações da loja." },
    ],
  }),
  component: ReviewsPage,
});

function ReviewsPage() {
  const data = getAdminData();

  return (
    <AdminLayout>
      <PageHeader
        title="Avaliações"
        description="Aprove, rejeite e acompanhe feedback dos clientes."
      />

      <div className="rounded-3xl border border-[#E9E1F1] bg-white p-5 shadow-[0_10px_24px_rgba(34,24,46,0.03)]">
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#7D728A]" />
          <Input
            placeholder="Buscar avaliação..."
            className="rounded-full border-[#E9E1F1] pl-10"
          />
        </div>

        <div className="mt-6 overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-[#F9F6FB] text-[#5D5868]">
              <tr>
                {["Cliente", "Produto", "Estrelas", "Comentário", "Data", "Status"].map(
                  (header) => (
                    <th key={header} className="px-4 py-3 font-medium">
                      {header}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {data.reviews.map((review) => (
                <tr key={review.id} className="border-t border-[#F0EAF7] hover:bg-[#FAF8FC]">
                  <td className="px-4 py-3 font-medium text-[#1D1921]">{review.customer}</td>
                  <td className="px-4 py-3 text-[#4B4656]">{review.product}</td>
                  <td className="px-4 py-3 text-[#4B4656]">{"★".repeat(review.rating)}</td>
                  <td className="px-4 py-3 text-[#4B4656] max-w-xs">{review.comment}</td>
                  <td className="px-4 py-3 text-[#4B4656]">
                    {new Date(review.date).toLocaleDateString("pt-BR")}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={review.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AdminLayout>
  );
}
