import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import type { CheckoutFormData } from "@florleve/shared/lib/checkout";
import { maskCpf, maskPhone } from "@florleve/shared/lib/checkout";
import { cn } from "@florleve/shared/lib/utils";
import { Button } from "@florleve/shared/components/ui/button";
import { Input } from "@florleve/shared/components/ui/input";
import { Label } from "@florleve/shared/components/ui/label";
import { StepTitle } from "./-StepTitle";
import { FieldError } from "./-FieldError";
import type { FieldErrors } from "../-utils";

export function IdentificationStep({
  form,
  errors,
  touched,
  setField,
  markTouched,
  onComplete,
  isComplete = false,
}: {
  form: CheckoutFormData;
  errors: FieldErrors;
  touched: Partial<Record<keyof CheckoutFormData, boolean>>;
  setField: <K extends keyof CheckoutFormData>(k: K, v: CheckoutFormData[K]) => void;
  markTouched: (k: keyof CheckoutFormData) => void;
  onComplete?: () => void;
  isComplete?: boolean;
}) {
  return (
    <section className="w-full min-w-0 max-w-full rounded-2xl border border-border bg-white p-4 shadow-soft sm:p-7">
      <StepTitle n={1} title="Identificação" isComplete={isComplete} />
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
        Utilizaremos seus dados para identificar seu pedido, enviar atualizações da compra e
        facilitar o atendimento.
      </p>
      <div className="mt-5 grid min-w-0 gap-4">
        <div>
          <Label htmlFor="checkout-name" className="mb-1.5 block">
            Nome completo *
          </Label>
          <Input
            id="checkout-name"
            autoComplete="name"
            placeholder="ex.: Maria de Almeida Cruz"
            value={form.name}
            onChange={(e) => setField("name", e.target.value)}
            onBlur={() => markTouched("name")}
            className={cn(
              "h-12 rounded-full border-0 bg-[#F5F5F7] shadow-none focus-visible:ring-1 focus-visible:ring-primary",
              errors.name && "bg-[#FFF1F4]",
            )}
          />
          {touched.name || errors.name ? <FieldError message={errors.name} /> : null}
        </div>
        <div>
          <Label htmlFor="checkout-email" className="mb-1.5 block">
            E-mail *
          </Label>
          <Input
            id="checkout-email"
            type="email"
            inputMode="email"
            autoComplete="email"
            placeholder="ex.: maria@gmail.com"
            value={form.email}
            onChange={(e) => setField("email", e.target.value)}
            onBlur={() => markTouched("email")}
            className={cn(
              "h-12 rounded-full border-0 bg-[#F5F5F7] shadow-none focus-visible:ring-1 focus-visible:ring-primary",
              errors.email && "bg-[#FFF1F4]",
            )}
          />
          {touched.email || errors.email ? <FieldError message={errors.email} /> : null}
        </div>
        <div className="max-w-[220px]">
          <Label htmlFor="checkout-cpf" className="mb-1.5 block">
            CPF *
          </Label>
          <Input
            id="checkout-cpf"
            inputMode="numeric"
            autoComplete="off"
            placeholder="000.000.000-00"
            value={form.cpf}
            onChange={(e) => setField("cpf", maskCpf(e.target.value))}
            onBlur={() => markTouched("cpf")}
            className={cn(
              "h-12 w-full rounded-full border-0 bg-[#F5F5F7] shadow-none focus-visible:ring-1 focus-visible:ring-primary",
              errors.cpf && "bg-[#FFF1F4]",
            )}
          />
          {touched.cpf || errors.cpf ? <FieldError message={errors.cpf} /> : null}
        </div>
        <div>
          <Label htmlFor="checkout-phone" className="mb-1.5 block">
            Celular / WhatsApp *
          </Label>
          <div
            className={cn(
              "flex min-w-0 items-center rounded-full bg-[#F5F5F7]",
              errors.phone && "border border-destructive bg-[#FFF1F4]",
            )}
          >
            <span className="shrink-0 border-r border-[#E0DEE4] px-4 text-sm text-[#5F536B]">
              +55
            </span>
            <Input
              id="checkout-phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="(00) 00000-0000"
              value={form.phone}
              onChange={(e) => setField("phone", maskPhone(e.target.value))}
              onBlur={() => markTouched("phone")}
              className="min-w-0 flex-1 border-0 bg-transparent shadow-none focus-visible:ring-0"
            />
          </div>
          {touched.phone || errors.phone ? <FieldError message={errors.phone} /> : null}
        </div>
      </div>
      <Button
        type="button"
        className="checkout-primary-action mt-6 h-12 w-full"
        onClick={onComplete}
      >
        IR PARA ENTREGA
      </Button>
      <Link
        to="/carrinho"
        resetScroll={false}
        className="mt-2.5 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-primary bg-white px-5 text-sm font-semibold text-primary transition-colors hover:bg-[#F8F3FF]"
      >
        <ArrowLeft className="size-4" />
        VOLTAR
      </Link>
    </section>
  );
}
