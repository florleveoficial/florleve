import { assertEquals } from "jsr:@std/assert";
import { createHmac } from "node:crypto";
import { webhookDiagnostic } from "./webhook-diagnostic.ts";
import { verifyWebhookNotification } from "./webhook-verify.ts";

Deno.test("Official SDK cross-check preserves exact ID and rejects altered inputs", async () => {
  for (const id of ["ORDABC123", "ordabc123"]) {
    const secret = "fake-test-secret";
    const hash = createHmac("sha256", secret).update(`id:${id};request-id:fake-request;ts:123456;`).digest("hex");
    for (const signature of [`ts=123456,v1=${hash}`, `v1=${hash}, ts=123456`]) {
      const req = new Request(`https://example.invalid/?data.id=${id}`, { headers: { "x-signature": signature, "x-request-id": "fake-request", "x-retry": "2" } });
      const body = { application_id: "7116947550485548", user_id: 1655401589, live_mode: false, type: "order", action: "order.processed", data: { id } };
      const diagnostic = webhookDiagnostic(req, body, secret);
      assertEquals(diagnostic.officialSdkValid, true);
      assertEquals((await verifyWebhookNotification(req, body, secret)).valid, true);
      assertEquals(diagnostic.applicationIdMatchesExpected, true);
      assertEquals(diagnostic.userIdMatchesExpected, true);
      const wrongContext = webhookDiagnostic(req, { ...body, application_id: "744670833714775", user_id: 1 }, secret);
      assertEquals(wrongContext.applicationIdMatchesExpected, false);
      assertEquals(wrongContext.userIdMatchesExpected, false);
      assertEquals(wrongContext.officialSdkValid, true);
      assertEquals(diagnostic.liveMode, false);
      assertEquals(diagnostic.xRetryNumeric, 2);
      assertEquals(diagnostic.tsCount, 1);
      assertEquals(diagnostic.v1Count, 1);
      assertEquals(diagnostic.signaturePartCount, 2);
      assertEquals(webhookDiagnostic(req, body, "wrong").officialSdkValid, false);
      const altered = new Request(req.url, { headers: { "x-signature": signature, "x-request-id": "different" } });
      assertEquals(webhookDiagnostic(altered, body, secret).officialSdkValid, false);
      const changedId = new Request("https://example.invalid/?data.id=different", { headers: req.headers });
      assertEquals(webhookDiagnostic(changedId, body, secret).officialSdkValid, false);
      for (const sensitive of [secret, hash, id, "fake-request", "7116947550485548", "1655401589"]) {
        assertEquals(JSON.stringify(diagnostic).includes(sensitive), false);
      }
    }
  }
});

Deno.test("Diagnostic reports counts and missing context without exposing arbitrary values", () => {
  const req = new Request("https://example.invalid", { headers: { "x-signature": "ts=1,ts=2,v1=a,v1=b", "x-retry": "invalid" } });
  const d = webhookDiagnostic(req, { type: "private-value", action: "private-value" }, "fake");
  assertEquals(d.tsCount, 2);
  assertEquals(d.v1Count, 2);
  assertEquals(d.applicationIdMatchesExpected, null);
  assertEquals(d.userIdMatchesExpected, null);
  assertEquals(d.liveMode, null);
  assertEquals(d.xRetryNumeric, null);
  assertEquals(d.type, null);
  assertEquals(d.action, null);
  assertEquals(d.officialSdkValid, false);
});
