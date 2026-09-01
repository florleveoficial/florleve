import { createFileRoute, notFound } from "@tanstack/react-router";

export const Route = createFileRoute("/admin/pedidos/$id")({
  ssr: false,
  component: OrderDetailPage,
});

// A integração com o Kaiross ainda não registra pedidos. Quando existirem, este
// detalhe será carregado aqui com os itens, variantes, pagamento e rastreio.
function OrderDetailPage() {
  throw notFound();
}
