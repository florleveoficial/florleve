import { assertEquals } from "jsr:@std/assert";
import { handleRequest } from "../functions/mercado-pago-create-payment/index.ts";

const endpoint = "https://unit.invalid/create-payment";
Deno.test("CORS production and both local origins receive exact OPTIONS permission", async () => {
  for (const origin of ["https://www.florleve.com.br", "https://florleve.com.br", "http://127.0.0.1:5175", "http://localhost:5175"]) {
    const response = await handleRequest(new Request(endpoint, { method: "OPTIONS", headers: {
      origin, "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "authorization,apikey,content-type,x-idempotency-key",
    } }));
    assertEquals(response.status, 204);
    assertEquals(response.headers.get("Access-Control-Allow-Origin"), origin);
    assertEquals(response.headers.get("Access-Control-Allow-Methods"), "POST, OPTIONS");
    assertEquals(response.headers.get("Vary"), "Origin");
    const headers = response.headers.get("Access-Control-Allow-Headers")!.split(",").map(x => x.trim());
    for (const name of ["authorization", "apikey", "content-type", "x-idempotency-key"]) assertEquals(headers.includes(name), true);
  }
});
Deno.test("CORS unknown origin receives no allow-origin or wildcard", async () => {
  const response = await handleRequest(new Request(endpoint, { method: "OPTIONS", headers: { origin: "https://site-malicioso.example" } }));
  assertEquals(response.headers.get("Access-Control-Allow-Origin"), null);
});
Deno.test("POST remains authenticated: local origin cannot bypass missing authorization", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = () => { throw new Error("Must reject before any remote access"); };
  try {
    const response = await handleRequest(new Request(endpoint, { method: "POST", headers: { origin: "http://127.0.0.1:5175" } }));
    assertEquals(response.status, 401);
    assertEquals(response.headers.get("Access-Control-Allow-Origin"), "http://127.0.0.1:5175");
    assertEquals((await response.json()).error, "Unauthorized");
  } finally { globalThis.fetch = originalFetch; }
});
