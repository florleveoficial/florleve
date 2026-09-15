type PayerContext = { dev: boolean; hostname: string; sandboxEmail?: string };
function runtimeContext(): PayerContext {
  return {
    dev: import.meta.env?.DEV === true,
    hostname: typeof window === "undefined" ? "" : window.location.hostname,
    sandboxEmail: import.meta.env?.["VITE_MP_SANDBOX_PAYER_EMAIL"],
  };
}
export function getEffectivePayerEmail(formEmail: string, context = runtimeContext()): string {
  const override = context.sandboxEmail?.trim();
  return context.dev && ["localhost", "127.0.0.1"].includes(context.hostname) && override
    ? override : formEmail;
}
export function getEffectiveCardPayer<T extends { email?: string }>(
  formEmail: string, payer: T | undefined, context = runtimeContext(),
): T | (T & { email: string }) | { email: string } | undefined {
  const email = getEffectivePayerEmail(formEmail, context);
  return email !== formEmail ? { ...payer, email } : payer;
}
