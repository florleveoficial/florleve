type Storage = { getItem(key: string): string | null; setItem(key: string, value: string): void };
type Attempt = { key: string; fingerprint: string; state: "uncertain" | "failed" | "completed" };

// Persist only a digest and UUID, never payment inputs or device identifiers.
export class PaymentAttempt {
  private busy = false;
  enter() { if (this.busy) return false; this.busy = true; return true; }
  leave() { this.busy = false; }
  async key(storage: Storage, scope: string, payload: unknown): Promise<string> {
    const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(payload)));
    const fingerprint = Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
    const raw = storage.getItem(scope);
    let previous: Attempt | null = null;
    try { previous = raw ? JSON.parse(raw) : null; } catch {
      // Resolve legacy keys with the server first; never silently duplicate an
      // old uncertain payment by discarding its key during this upgrade.
      if (raw && /^[0-9a-f-]{36}$/i.test(raw)) {
        storage.setItem(scope, JSON.stringify({ key: raw, fingerprint, state: "uncertain" }));
        return raw;
      }
    }
    if (previous?.state === "completed") throw new Error("Pagamento já enviado. Consulte seus pedidos.");
    if (previous?.state === "uncertain") {
      if (previous.fingerprint !== fingerprint) throw new Error("Pagamento em verificação. Aguarde a confirmação antes de uma nova tentativa.");
      return previous.key;
    }
    const key = crypto.randomUUID();
    storage.setItem(scope, JSON.stringify({ key, fingerprint, state: "uncertain" }));
    return key;
  }
  finish(storage: Storage, scope: string, status: number, error?: string, retryAllowed?: boolean) {
    const raw = storage.getItem(scope);
    if (!raw) return;
    const attempt: Attempt = JSON.parse(raw);
    if (status >= 200 && status < 300) attempt.state = "completed";
    else if (status >= 400 && status < 500 && error !== "PAYMENT_RECONCILIATION_REQUIRED" &&
      (error !== "IDEMPOTENCY_CONFLICT" || retryAllowed === true)) attempt.state = "failed";
    storage.setItem(scope, JSON.stringify(attempt));
  }
}
