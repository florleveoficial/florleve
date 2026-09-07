import { Link } from "@tanstack/react-router";
import { ShoppingBag } from "lucide-react";
import { Button } from "@florleve/shared/components/ui/button";
import { CheckoutHeader } from "./-CheckoutHeader";
import { CheckoutFooter } from "./-CheckoutFooter";

export function EmptyCheckout() {
  return (
    <div className="flex min-h-screen flex-col bg-[#FFFDFC]">
      <CheckoutHeader />
      <div className="container-page flex flex-1 items-center justify-center py-16">
        <div className="w-full max-w-md rounded-2xl border border-border bg-white p-10 text-center shadow-soft">
          <div className="mx-auto grid size-14 place-items-center rounded-full bg-[#F8F3FF] text-primary">
            <ShoppingBag className="size-7" />
          </div>
          <h1 className="mt-5 text-xl font-semibold text-[#1D1921]">Sua sacola está vazia</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Adicione produtos à sua sacola antes de finalizar o pedido.
          </p>
          <Button asChild className="mt-6 w-full">
            <Link to="/produtos">Continuar comprando</Link>
          </Button>
        </div>
      </div>
      <CheckoutFooter />
    </div>
  );
}
