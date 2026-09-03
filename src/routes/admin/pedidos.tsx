import { Outlet, createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/admin/pedidos")({
  ssr: false,
  component: OrdersRouteLayout,
});

function OrdersRouteLayout() {
  return <Outlet />;
}
