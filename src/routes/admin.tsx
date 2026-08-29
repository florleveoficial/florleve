import { Outlet, createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/admin")({
  ssr: false,
  component: AdminRouteShell,
});

function AdminRouteShell() {
  return <Outlet />;
}
