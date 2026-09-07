import { useState, useEffect } from "react";
import { Link } from "@tanstack/react-router";
import { Logo } from "@florleve/shared/components/Logo";
import { Lock } from "lucide-react";
import { OfferCountdownBar } from "./-OfferCountdownBar";

export function CheckoutHeader() {
  return (
    <header className="border-b border-[#E8DDF4] bg-white">
      <div className="container-page flex h-[76px] items-center justify-between">
        <Logo
          ariaLabel="Voltar para a Flor Leve"
          className="rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        />
        <span className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
          <Lock className="size-3.5 text-primary" /> Ambiente seguro
        </span>
      </div>
      <OfferCountdownBar />
    </header>
  );
}
