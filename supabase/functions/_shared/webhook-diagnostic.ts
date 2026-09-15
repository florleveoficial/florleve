import { WebhookSignatureValidator } from "npm:mercadopago@3.6.1/dist/utils/webhook/index.js";

// Temporary, advisory only. Never changes the verification decision.
export function webhookDiagnostic(req: Request, body: Record<string, unknown> | null, secret: string) {
  const xSignature = req.headers.get("x-signature") ?? "";
  const xRequestId = req.headers.get("x-request-id") ?? "";
  const url = new URL(req.url);
  const dataId = url.searchParams.get("data.id") ?? url.searchParams.get("data_id") ?? "";
  const parts = xSignature ? xSignature.split(",") : [];
  const keys = parts.map((part) => part.split("=", 1)[0].trim().toLowerCase());
  const ts = parts.filter((_, i) => keys[i] === "ts").at(-1)?.split("=").slice(1).join("=").trim() ?? "";
  const retry = req.headers.get("x-retry");
  const numeric = retry !== null && /^\d+$/.test(retry) ? Number(retry) : NaN;
  let officialSdkValid = false;
  try {
    WebhookSignatureValidator.validate({ xSignature, xRequestId, dataId, secret });
    officialSdkValid = true;
  } catch { /* Never expose SDK exceptions: they may contain identifiers. */ }
  return {
    applicationIdMatchesExpected: body?.application_id == null ? null : String(body.application_id) === "7116947550485548",
    userIdMatchesExpected: body?.user_id == null ? null : String(body.user_id) === "1655401589",
    liveMode: typeof body?.live_mode === "boolean" ? body.live_mode : null,
    type: ["order", "payment"].includes(String(body?.type)) ? body?.type : null,
    action: /^(order|payment)\.(created|updated|processed|canceled|refunded|expired|failed|action_required)$/.test(String(body?.action)) ? body?.action : null,
    xRetryPresent: retry !== null,
    xRetryNumeric: Number.isSafeInteger(numeric) ? numeric : null,
    signaturePartCount: parts.length,
    tsCount: keys.filter((key) => key === "ts").length,
    v1Count: keys.filter((key) => key === "v1").length,
    requestIdLength: xRequestId.length,
    tsLength: ts.length,
    officialSdkValid,
  };
}
