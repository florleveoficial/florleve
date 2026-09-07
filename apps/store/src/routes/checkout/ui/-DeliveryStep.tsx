import { useRef, useState, useEffect } from "react";
import { ArrowLeft, Pencil, Trash2, Check } from "lucide-react";
import {
  isValidCep,
  type CheckoutFormData,
  type ShippingAddressData,
  type ShippingAddressFields,
  validateShippingAddress,
} from "@florleve/shared/lib/checkout";
import { cn } from "@florleve/shared/lib/utils";
import { Button } from "@florleve/shared/components/ui/button";
import { Input } from "@florleve/shared/components/ui/input";
import { Label } from "@florleve/shared/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@florleve/shared/components/ui/select";
import { StepTitle } from "./-StepTitle";
import { FieldError } from "./-FieldError";
import { ShippingMethodCard } from "./-ShippingMethodCard";
import type { FieldErrors, SavedAddress, ShippingMethod } from "../-utils";
import { BRAZILIAN_STATES } from "../-utils";

export function DeliveryStep({
  form,
  errors,
  touched,
  setField,
  markTouched,
  cepLoading,
  cepStatus,
  cepData,
  handleCepChange,
  onManualAddress,
  addresses,
  selectedAddressId,
  onSelectAddress,
  onSaveAddress,
  onDeleteAddress,
  onNewAddress,
  shippingMethod,
  onShippingMethodChange,
  onComplete,
  onBack,
  isComplete = false,
}: {
  form: CheckoutFormData;
  errors: FieldErrors;
  touched: Partial<Record<keyof CheckoutFormData, boolean>>;
  setField: <K extends keyof CheckoutFormData>(k: K, v: CheckoutFormData[K]) => void;
  markTouched: (k: keyof CheckoutFormData) => void;
  cepLoading: boolean;
  cepStatus: "idle" | "loading" | "found" | "not_found" | "unavailable" | "manual";
  cepData: ShippingAddressData | null;
  handleCepChange: (value: string) => void;
  onManualAddress: () => void;
  addresses: SavedAddress[];
  selectedAddressId: string | null;
  onSelectAddress: (address: SavedAddress) => void;
  onSaveAddress: (address: Omit<SavedAddress, "id" | "cepData">, editingId?: string) => boolean;
  onDeleteAddress: (id: string) => void;
  onNewAddress: () => void;
  shippingMethod: ShippingMethod | null;
  onShippingMethodChange: (method: ShippingMethod) => void;
  onComplete?: () => void;
  onBack: () => void;
  isComplete?: boolean;
}) {
  const numberRef = useRef<HTMLInputElement>(null);
  const [editingId, setEditingId] = useState<string | undefined>();
  const [showForm, setShowForm] = useState(false);

  useEffect(() => {
    if (cepStatus !== "found") return;
    requestAnimationFrame(() => numberRef.current?.focus({ preventScroll: true }));
  }, [cepStatus]);

  const addressFieldsVisible =
    cepStatus === "found" || cepStatus === "manual" || editingId !== undefined || showForm;
  const addressCardVisible = addresses.length > 0 && !showForm && editingId === undefined;
  const selectedAddress = addresses.find((address) => address.id === selectedAddressId);
  const detectedLocation = selectedAddress?.cepData ?? cepData;
  const addressValidation = validateShippingAddress(form, {
    cepData: selectedAddress?.cepData ?? cepData,
    cepStatus,
  });
  function isAddressFieldValid(field: keyof CheckoutFormData): boolean {
    if (field === "recipient") return Boolean(form.recipient.trim());
    if (field === "zip") {
      return isValidCep(form.zip) && !addressValidation.errors.zip;
    }
    const addressField = field as keyof ShippingAddressFields;
    return Boolean(String(form[field] ?? "").trim()) && !addressValidation.errors[addressField];
  }
  function addressFieldClass(field: keyof CheckoutFormData) {
    return cn(
      "h-12 w-full rounded-full border-0 bg-[#F5F5F7] pr-10 shadow-none focus-visible:ring-1 focus-visible:ring-primary",
      errors[field] && "border border-destructive bg-[#FFF1F4]",
    );
  }
  function handleSaveAddress() {
    const saved = onSaveAddress(
      {
        recipient: form.recipient,
        zip: form.zip,
        street: form.street,
        number: form.number,
        complement: form.complement,
        district: form.district,
        city: form.city,
        state: form.state,
      },
      editingId,
    );
    if (!saved) return;
    setEditingId(undefined);
    setShowForm(false);
  }

  return (
    <section className="w-full min-w-0 max-w-full rounded-2xl border border-border bg-white p-4 shadow-soft sm:p-7">
      <div className="flex items-center justify-between gap-3">
        <StepTitle n={2} title="Entrega" isComplete={isComplete} />
        <span className="shrink-0 text-xs text-muted-foreground">2 de 3</span>
      </div>
      <p className="mt-2 text-sm text-muted-foreground">Para onde devemos enviar seu pedido?</p>
      {addresses.length > 0 ? (
        <div className="mt-5 space-y-3" role="radiogroup" aria-label="Endereços de entrega">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-semibold text-[#28232E]">Endereços salvos</p>
            <span className="text-xs text-muted-foreground">{addresses.length} de 3</span>
          </div>
          {addresses.map((address) => {
            const active = selectedAddressId === address.id;
            return (
              <div
                key={address.id}
                className={cn(
                  "overflow-hidden rounded-xl border-2 p-3 transition-colors",
                  active ? "border-primary bg-[#F8F3FF]" : "border-[#E9E1F1] bg-white",
                )}
              >
                <div className="grid min-w-0 grid-cols-[20px_minmax(0,1fr)_64px] items-start gap-3">
                  <input
                    type="radio"
                    name="checkout-address"
                    checked={active}
                    onChange={() => onSelectAddress(address)}
                    aria-label={`Selecionar endereço ${address.street}`}
                    className="mt-1 size-4 accent-primary"
                  />
                  <button
                    type="button"
                    onClick={() => onSelectAddress(address)}
                    className="w-full min-w-0 whitespace-normal text-left text-sm leading-relaxed text-[#28232E]"
                  >
                    <span className="block break-words font-semibold">
                      {address.recipient} · {address.street}, {address.number}
                    </span>
                    <span className="block break-words text-xs text-muted-foreground">
                      {address.district}
                    </span>
                    {address.complement ? (
                      <span className="block break-words text-xs text-muted-foreground">
                        {address.complement}
                      </span>
                    ) : null}
                    <span className="block break-words text-xs text-muted-foreground">
                      {address.city} - {address.state} | CEP {address.zip}
                    </span>
                  </button>
                  <div className="flex shrink-0 gap-1">
                    <button
                      type="button"
                      aria-label="Editar endereço"
                      onClick={() => {
                        onSelectAddress(address);
                        setEditingId(address.id);
                        setShowForm(true);
                      }}
                      className="grid size-8 place-items-center rounded-full text-muted-foreground hover:bg-white hover:text-primary"
                    >
                      <Pencil className="size-4" />
                    </button>
                    <button
                      type="button"
                      aria-label="Excluir endereço"
                      onClick={() => onDeleteAddress(address.id)}
                      className="grid size-8 place-items-center rounded-full text-muted-foreground hover:bg-red-50 hover:text-destructive"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
          <Button
            type="button"
            variant="outline"
            className="h-11 w-full"
            disabled={addresses.length >= 3}
            onClick={() => {
              setEditingId(undefined);
              setShowForm(true);
              onNewAddress();
            }}
          >
            + Novo endereço
          </Button>
        </div>
      ) : null}

      {addresses.length === 0 || showForm ? (
        <div className="mt-5 grid min-w-0 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Label htmlFor="checkout-recipient" className="mb-1.5 block">
              Destinatário
            </Label>
            <div className="relative">
              <Input
                id="checkout-recipient"
                autoComplete="name"
                placeholder="Nome de quem receberá"
                value={form.recipient}
                onChange={(e) => setField("recipient", e.target.value)}
                onBlur={() => markTouched("recipient")}
                className={addressFieldClass("recipient")}
              />
              {isAddressFieldValid("recipient") && !errors.recipient ? (
                <Check className="pointer-events-none absolute right-4 top-1/2 size-4 -translate-y-1/2 text-[#16A34A]" />
              ) : null}
            </div>
            {touched.recipient || errors.recipient ? (
              <FieldError message={errors.recipient} />
            ) : null}
          </div>
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-3">
              <Label htmlFor="checkout-zip">CEP</Label>
              {detectedLocation?.city && detectedLocation.state ? (
                <span className="truncate text-xs text-[#5F5965]">
                  {detectedLocation.city} / {detectedLocation.state}
                </span>
              ) : null}
            </div>
            <div className="relative">
              <Input
                id="checkout-zip"
                inputMode="numeric"
                autoComplete="postal-code"
                placeholder="00000-000"
                value={form.zip}
                onChange={(e) => handleCepChange(e.target.value)}
                onBlur={() => markTouched("zip")}
                className={cn(addressFieldClass("zip"), "border border-[#D9D9DE] bg-white")}
              />
              {isAddressFieldValid("zip") && !errors.zip ? (
                <Check className="pointer-events-none absolute right-4 top-1/2 size-4 -translate-y-1/2 text-[#16A34A]" />
              ) : null}
            </div>
            {cepLoading ? (
              <p className="mt-1 text-xs text-muted-foreground">Buscando endereço...</p>
            ) : null}
            {touched.zip || errors.zip ? <FieldError message={errors.zip} /> : null}
            {cepStatus === "unavailable" ? (
              <>
                <p className="mt-1 text-xs text-muted-foreground">
                  Não foi possível consultar o CEP agora. Você pode tentar novamente ou preencher o
                  endereço manualmente.
                </p>
                <button
                  type="button"
                  onClick={onManualAddress}
                  className="mt-2 text-xs font-semibold text-primary underline underline-offset-2"
                >
                  Preencher endereço manualmente
                </button>
              </>
            ) : null}
          </div>

          {addressFieldsVisible ? (
            <div>
              <Label htmlFor="checkout-street" className="mb-1.5 block">
                Endereço
              </Label>
              <div className="relative">
                <Input
                  id="checkout-street"
                  autoComplete="street-address"
                  placeholder="Rua, avenida..."
                  value={form.street}
                  onChange={(e) => setField("street", e.target.value)}
                  onBlur={() => markTouched("street")}
                  className={addressFieldClass("street")}
                />
                {isAddressFieldValid("street") && !errors.street ? (
                  <Check className="pointer-events-none absolute right-4 top-1/2 size-4 -translate-y-1/2 text-[#16A34A]" />
                ) : null}
              </div>
              {touched.street || errors.street ? <FieldError message={errors.street} /> : null}
            </div>
          ) : null}

          {addressFieldsVisible ? (
            <div className="grid min-w-0 grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] gap-4 [&>*]:min-w-0">
              <div className="min-w-0">
                <Label htmlFor="checkout-number" className="mb-1.5 block">
                  Número
                </Label>
                <div className="relative">
                  <Input
                    id="checkout-number"
                    autoComplete="off"
                    placeholder="123"
                    ref={numberRef}
                    value={form.number}
                    onChange={(e) => setField("number", e.target.value)}
                    onBlur={() => markTouched("number")}
                    className={addressFieldClass("number")}
                  />
                  {isAddressFieldValid("number") && !errors.number ? (
                    <Check className="pointer-events-none absolute right-4 top-1/2 size-4 -translate-y-1/2 text-[#16A34A]" />
                  ) : null}
                </div>
                {touched.number || errors.number ? <FieldError message={errors.number} /> : null}
              </div>
              <div className="min-w-0">
                <Label htmlFor="checkout-complement" className="mb-1.5 block">
                  Complemento
                </Label>
                <Input
                  id="checkout-complement"
                  autoComplete="off"
                  placeholder="Apto, bloco..."
                  value={form.complement}
                  onChange={(e) => setField("complement", e.target.value)}
                  className="h-12 w-full rounded-full border-0 bg-[#F5F5F7] shadow-none focus-visible:ring-1 focus-visible:ring-primary"
                />
              </div>
            </div>
          ) : null}

          {addressFieldsVisible ? (
            <div>
              <Label htmlFor="checkout-district" className="mb-1.5 block">
                Bairro
              </Label>
              <div className="relative">
                <Input
                  id="checkout-district"
                  autoComplete="address-level2"
                  placeholder="Seu bairro"
                  value={form.district}
                  onChange={(e) => setField("district", e.target.value)}
                  onBlur={() => markTouched("district")}
                  className={addressFieldClass("district")}
                />
                {isAddressFieldValid("district") && !errors.district ? (
                  <Check className="pointer-events-none absolute right-4 top-1/2 size-4 -translate-y-1/2 text-[#16A34A]" />
                ) : null}
              </div>
              {touched.district || errors.district ? (
                <FieldError message={errors.district} />
              ) : null}
            </div>
          ) : null}

          {addressFieldsVisible && cepStatus !== "found" ? (
            <div className="grid min-w-0 grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] gap-4 [&>*]:min-w-0">
              <div className="min-w-0">
                <Label htmlFor="checkout-city" className="mb-1.5 block">
                  Cidade
                </Label>
                <div className="relative">
                  <Input
                    id="checkout-city"
                    autoComplete="address-level2"
                    placeholder="Sua cidade"
                    value={form.city}
                    onChange={(e) => setField("city", e.target.value)}
                    onBlur={() => markTouched("city")}
                    className={addressFieldClass("city")}
                  />
                  {isAddressFieldValid("city") && !errors.city ? (
                    <Check className="pointer-events-none absolute right-4 top-1/2 size-4 -translate-y-1/2 text-[#16A34A]" />
                  ) : null}
                </div>
                {touched.city || errors.city ? <FieldError message={errors.city} /> : null}
              </div>
              <div className="min-w-0">
                <Label htmlFor="checkout-state" className="mb-1.5 block">
                  Estado
                </Label>
                <Select value={form.state} onValueChange={(value) => setField("state", value)}>
                  <SelectTrigger
                    id="checkout-state"
                    className={cn(addressFieldClass("state"), "relative pr-16")}
                    aria-label="Selecione o estado"
                    onBlur={() => markTouched("state")}
                  >
                    <SelectValue placeholder="Selecione o estado" />
                    {isAddressFieldValid("state") && !errors.state ? (
                      <Check className="pointer-events-none absolute right-8 size-4 text-[#16A34A]" />
                    ) : null}
                  </SelectTrigger>
                  <SelectContent position="popper">
                    {BRAZILIAN_STATES.map((state) => (
                      <SelectItem key={state.code} value={state.code}>
                        {state.code} — {state.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {touched.state || errors.state ? <FieldError message={errors.state} /> : null}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {addresses.length === 0 || showForm ? (
        <Button
          type="button"
          variant="outline"
          className="mt-5 h-11 w-full"
          onClick={handleSaveAddress}
          disabled={!addressFieldsVisible || cepStatus === "loading"}
        >
          {editingId !== undefined ? "ATUALIZAR ENDEREÇO" : "SALVAR ENDEREÇO"}
        </Button>
      ) : null}
      {addressCardVisible ? (
        <ShippingMethodCard selected={shippingMethod} onSelect={onShippingMethodChange} />
      ) : null}
      {addresses.length > 0 && editingId === undefined && selectedAddressId === null ? (
        <p className="mt-2 text-xs text-muted-foreground">Selecione um endereço para continuar.</p>
      ) : null}
      {addressCardVisible ? (
        <>
          <Button
            type="button"
            className="checkout-primary-action mt-5 h-12 w-full"
            onClick={onComplete}
            disabled={!isComplete || cepStatus === "loading"}
          >
            IR PARA PAGAMENTO
          </Button>
          <button
            type="button"
            onClick={onBack}
            className="mt-2.5 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-primary bg-white px-5 text-sm font-semibold text-primary transition-colors hover:bg-[#F8F3FF]"
          >
            <ArrowLeft className="size-4" />
            VOLTAR
          </button>
        </>
      ) : null}
    </section>
  );
}
