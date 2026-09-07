import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { supabase } from "@florleve/shared/integrations/supabase/client";

type SupplierOrder = {
  payment_status: string;
  fulfillment_status: string;
  supplier_status: string | null;
  supplier_payment_status: string | null;
};

type Card = { label: string; count: number | null; hint: string; supplier: string };

/**
 * Operational dropshipping overview. All numbers come from real queries.
 * Supplier columns depend on pending migrations; while they are missing the
 * section reports it honestly instead of showing zeros as if they were data.
 */
export function DropshippingDashboard() {
  const [cards, setCards] = useState<Card[] | null>(null);
  const [missingMigration, setMissingMigration] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const { data, error } = await (supabase as any)
          .from("orders")
          .select("payment_status, fulfillment_status, supplier_status, supplier_payment_status")
          .order("created_at", { ascending: false })
          .limit(2000);
        if (error) throw error;
        const orders = (data ?? []) as SupplierOrder[];
        const paid = orders.filter((order) => order.payment_status === "approved");
        const awaitingSupplier = paid.filter(
          (order) => (order.supplier_status ?? "to_buy") === "to_buy",
        );
        const awaitingSupplierPayment = orders.filter(
          (order) =>
            (order.supplier_status ?? "to_buy") !== "to_buy" &&
            (order.supplier_payment_status ?? "pending") === "pending",
        );
        const supplierPaidWaitingShipment = orders.filter(
          (order) =>
            (order.supplier_payment_status ?? "pending") === "paid" &&
            !["shipped", "shipping", "delivered"].includes(order.fulfillment_status ?? ""),
        );
        const shipped = orders.filter((order) =>
          ["shipped", "shipping"].includes(order.fulfillment_status ?? ""),
        );
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const { count: syncErrorCount, error: syncError } = await (supabase as any)
          .from("supplier_products")
          .select("id", { count: "exact", head: true })
          .eq("sync_status", "error");
        if (syncError) throw syncError;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const { count: noStockCount, error: stockError } = await (supabase as any)
          .from("products")
          .select("id", { count: "exact", head: true })
          .lte("stock", 0);
        if (stockError) throw stockError;
        if (cancelled) return;
        setCards([
          {
            label: "Pagos aguardando fornecedor",
            count: awaitingSupplier.length,
            hint: "Pagamento aprovado, ainda não processados",
            supplier: "awaiting_supplier",
          },
          {
            label: "Aguardando pagamento ao fornecedor",
            count: awaitingSupplierPayment.length,
            hint: "Processados, fornecedor ainda não pago",
            supplier: "awaiting_supplier_payment",
          },
          {
            label: "Fornecedor pago aguardando envio",
            count: supplierPaidWaitingShipment.length,
            hint: "Pagos ao fornecedor, sem rastreio de envio",
            supplier: "supplier_paid_waiting_shipment",
          },
          {
            label: "Enviados",
            count: shipped.length,
            hint: "Em trânsito com rastreio",
            supplier: "shipped",
          },
          {
            label: "Erros de sincronização",
            count: syncErrorCount ?? 0,
            hint: "Produtos com falha de sync",
            supplier: "all",
          },
          {
            label: "Produtos sem estoque",
            count: noStockCount ?? 0,
            hint: "Estoque zerado no catálogo",
            supplier: "all",
          },
        ]);
      } catch (loadError) {
        console.error("[DROPSHIPPING DASHBOARD ERROR]", loadError);
        if (!cancelled) setMissingMigration(true);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  if (missingMigration) {
    return (
      <section className="rounded-2xl border border-[#FDE68A] bg-[#FFFBEB] p-5">
        <h2 className="font-semibold text-[#92400E]">Dropshipping</h2>
        <p className="mt-1 text-sm text-[#92400E]">
          Aplique as migrations pendentes de fulfillment para ver os indicadores operacionais.
        </p>
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-[#ECE7F2] bg-white p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="font-semibold text-[#1D1921]">Dropshipping</h2>
        <Link to="/admin/pedidos" className="text-xs font-semibold text-[#6D28D9] hover:underline">
          Ver pedidos
        </Link>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {(cards ?? []).map((card) => (
          <Link
            key={card.label}
            to="/admin/pedidos"
            search={{ supplier: card.supplier }}
            className="rounded-xl border border-[#ECE7F2] bg-[#FAF8FC] p-4 transition-colors hover:border-[#C4B5FD]"
          >
            <p className="text-2xl font-bold text-[#1D1921]">{card.count ?? "…"}</p>
            <p className="mt-1 text-sm font-medium text-[#1D1921]">{card.label}</p>
            <p className="mt-0.5 text-xs text-[#6D7280]">{card.hint}</p>
          </Link>
        ))}
        {cards === null
          ? Array.from({ length: 6 }, (_, index) => (
              <div key={index} className="h-[104px] animate-pulse rounded-xl bg-[#F3EFF6]" />
            ))
          : null}
      </div>
    </section>
  );
}
