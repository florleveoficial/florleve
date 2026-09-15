// Official security script owns MP_DEVICE_SESSION_ID; never persist or log it.
const SECURITY_URL = "https://www.mercadopago.com/v2/security.js";
const SCRIPT_ID = "florleve-mp-device-security";
const pending = new WeakMap<Document, Promise<string | undefined>>();

export function ensureMercadoPagoDeviceScript(): HTMLScriptElement | undefined {
  if (typeof document === "undefined" || readMercadoPagoDeviceId()) return undefined;
  const existing = document.querySelector<HTMLScriptElement>(`script[src="${SECURITY_URL}"]`);
  if (existing) return existing;
  const script = document.createElement("script");
  script.id = SCRIPT_ID;
  script.src = SECURITY_URL;
  script.async = true;
  script.setAttribute("view", "checkout");
  document.head.appendChild(script);
  return script;
}

// A single bounded wait is shared by concurrent checkout requests.
export function getMercadoPagoDeviceId(timeoutMs = 3000): Promise<string | undefined> {
  const current = readMercadoPagoDeviceId();
  if (current) return Promise.resolve(current);
  if (typeof document === "undefined") return Promise.resolve(undefined);
  const doc = document;
  const inFlight = pending.get(doc);
  if (inFlight) return inFlight;
  const wait = new Promise<string | undefined>((resolve) => {
    let script: HTMLScriptElement | undefined;
    let poll: ReturnType<typeof setInterval> | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (value?: string) => {
      clearInterval(poll);
      clearTimeout(timer);
      script?.removeEventListener("load", check);
      script?.removeEventListener("error", failed);
      resolve(value);
    };
    const check = () => {
      const value = readMercadoPagoDeviceId();
      if (value) finish(value);
    };
    const failed = () => finish();
    try {
      script = ensureMercadoPagoDeviceScript();
      script?.addEventListener("load", check);
      script?.addEventListener("error", failed);
      // Poll also handles scripts whose load event already fired before this call.
      poll = setInterval(check, 50);
      timer = setTimeout(() => finish(readMercadoPagoDeviceId()),
        Number.isFinite(timeoutMs) ? Math.max(0, Math.min(timeoutMs, 3000)) : 3000);
      check();
    } catch {
      finish();
    }
  });
  pending.set(doc, wait);
  void wait.then(() => pending.delete(doc));
  return wait;
}

export function readMercadoPagoDeviceId(
  source: { MP_DEVICE_SESSION_ID?: unknown } = typeof window === "undefined" ? {} : window as Window & { MP_DEVICE_SESSION_ID?: unknown },
): string | undefined {
  const value = source.MP_DEVICE_SESSION_ID;
  if (typeof value !== "string") return undefined;
  const id = value.trim();
  return id.length > 0 && id.length <= 1024 && /^[\x21-\x7e]+$/.test(id) ? id : undefined;
}
