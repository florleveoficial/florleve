import { Outlet, createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/admin/produtos")({
  ssr: false,
  component: AdminProductsLayout,
});

function AdminProductsLayout() {
  return <Outlet />;
}
