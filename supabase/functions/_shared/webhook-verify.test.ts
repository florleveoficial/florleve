import { assertEquals } from "jsr:@std/assert";
import { verifySignature } from "./webhook-verify.ts";

const FAKE_SECRET = "test-secret-key-12345";

// Helper: compute HMAC-SHA256 manifest + hash (mirrors the Go SDK logic)
async function computeSignature(
  dataId: string,
  requestId: string,
  timestamp: string,
  secret: string,
): Promise<string> {
  // Build manifest exactly as Go SDK buildManifest does
  const parts: string[] = [];
  if (dataId) parts.push(`id:${dataId}`);
  if (requestId) parts.push(`request-id:${requestId}`);
  parts.push(`ts:${timestamp}`);
  const manifest = parts.join(";") + ";";

  const encoder = new TextEncoder();
  const keyData = encoder.encode(secret);
  const messageData = encoder.encode(manifest);

  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    keyData,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );

  const sig = await crypto.subtle.sign("HMAC", cryptoKey, messageData);
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

// ===================== TEST VECTOR =====================
// Known-good computation with FAKE_SECRET:
//   dataId   = "12345678"
//   requestId = "req-abc-123"
//   ts       = "1725000000"
//   manifest = "id:12345678;request-id:req-abc-123;ts:1725000000;"
// ========================================================

Deno.test("1 - valid signature — all fields present", async () => {
  const ts = "1725000000";
  const dataId = "12345678";
  const requestId = "req-abc-123";
  const hash = await computeSignature(dataId, requestId, ts, FAKE_SECRET);
  const header = `ts=${ts},v1=${hash}`;

  const result = await verifySignature(header, requestId, dataId, FAKE_SECRET);
  assertEquals(result, true);
});

Deno.test("2 - valid signature — no lowercasing applied", async () => {
  const ts = "1725000000";
  const dataId = "ABC123DEF";
  const requestId = "req-abc-123";
  const hash = await computeSignature(dataId, requestId, ts, FAKE_SECRET);
  const header = `ts=${ts},v1=${hash}`;

  // Same case — should match
  const result = await verifySignature(header, requestId, dataId, FAKE_SECRET);
  assertEquals(result, true);

  // Different case — should NOT match (no lowercasing)
  const resultLower = await verifySignature(header, requestId, "abc123def", FAKE_SECRET);
  assertEquals(resultLower, false);
});

Deno.test("3 - rejects altered v1 hash", async () => {
  const ts = "1725000000";
  const hash = await computeSignature("123", "req-1", ts, FAKE_SECRET);
  const altered = "ff" + hash.substring(2);
  const header = `ts=${ts},v1=${altered}`;

  const result = await verifySignature(header, "req-1", "123", FAKE_SECRET);
  assertEquals(result, false);
});

Deno.test("4 - rejects altered request-id", async () => {
  const ts = "1725000000";
  const hash = await computeSignature("123", "req-1", ts, FAKE_SECRET);
  const header = `ts=${ts},v1=${hash}`;

  const result = await verifySignature(header, "req-2", "123", FAKE_SECRET);
  assertEquals(result, false);
});

Deno.test("5 - rejects altered data.id", async () => {
  const ts = "1725000000";
  const hash = await computeSignature("123", "req-1", ts, FAKE_SECRET);
  const header = `ts=${ts},v1=${hash}`;

  const result = await verifySignature(header, "req-1", "999", FAKE_SECRET);
  assertEquals(result, false);
});

Deno.test("6 - rejects altered timestamp", async () => {
  const ts = "1725000000";
  const hash = await computeSignature("123", "req-1", ts, FAKE_SECRET);
  const header = `ts=9999999999,v1=${hash}`;

  const result = await verifySignature(header, "req-1", "123", FAKE_SECRET);
  assertEquals(result, false);
});

Deno.test("7 - rejects missing x-signature header", async () => {
  const result = await verifySignature("", "req-1", "123", FAKE_SECRET);
  assertEquals(result, false);
});

Deno.test("8 - rejects missing ts= in header", async () => {
  const result = await verifySignature("v1=abcdef", "req-1", "123", FAKE_SECRET);
  assertEquals(result, false);
});

Deno.test("9 - rejects missing v1= in header", async () => {
  const result = await verifySignature("ts=12345", "req-1", "123", FAKE_SECRET);
  assertEquals(result, false);
});

Deno.test("10 - rejects wrong secret", async () => {
  const ts = "1725000000";
  const hash = await computeSignature("123", "req-1", ts, FAKE_SECRET);
  const header = `ts=${ts},v1=${hash}`;

  const result = await verifySignature(header, "req-1", "123", "wrong-secret");
  assertEquals(result, false);
});

Deno.test("11 - rejects hex with invalid length", async () => {
  const result = await verifySignature("ts=123,v1=abc", "req-1", "123", FAKE_SECRET);
  assertEquals(result, false);
});

Deno.test("12 - rejects non-hex characters in hash", async () => {
  const result = await verifySignature("ts=123,v1=xyz000000000000000000000000000000000000000000000000000000000000", "req-1", "123", FAKE_SECRET);
  assertEquals(result, false);
});

Deno.test("13 - valid signature — empty dataId (manifest omits id:)", async () => {
  const ts = "1725000000";
  const requestId = "req-1";

  // Build manifest without id: section
  const manifest = `request-id:${requestId};ts:${ts};`;
  const encoder = new TextEncoder();
  const keyData = encoder.encode(FAKE_SECRET);
  const messageData = encoder.encode(manifest);

  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    keyData,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );

  const sig = await crypto.subtle.sign("HMAC", cryptoKey, messageData);
  const hash = Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  const header = `ts=${ts},v1=${hash}`;
  const result = await verifySignature(header, requestId, "", FAKE_SECRET);
  assertEquals(result, true);
});

Deno.test("14 - valid signature — empty requestId (manifest omits request-id:)", async () => {
  const ts = "1725000000";
  const dataId = "123";

  const manifest = `id:${dataId};ts:${ts};`;
  const encoder = new TextEncoder();
  const keyData = encoder.encode(FAKE_SECRET);
  const messageData = encoder.encode(manifest);

  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    keyData,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );

  const sig = await crypto.subtle.sign("HMAC", cryptoKey, messageData);
  const hash = Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  const header = `ts=${ts},v1=${hash}`;
  const result = await verifySignature(header, "", dataId, FAKE_SECRET);
  assertEquals(result, true);
});

Deno.test("15 - x-signature parser — fields in reverse order", async () => {
  const ts = "1725000000";
  const hash = await computeSignature("123", "req-1", ts, FAKE_SECRET);
  // v1 before ts — parser must handle any order
  const header = `v1=${hash},ts=${ts}`;

  const result = await verifySignature(header, "req-1", "123", FAKE_SECRET);
  assertEquals(result, true);
});

Deno.test("16 - rejects empty secret", async () => {
  const result = await verifySignature("ts=123,v1=abc", "req-1", "123", "");
  assertEquals(result, false);
});

Deno.test("17 - empty x-signature", async () => {
  const result = await verifySignature("", "", "", FAKE_SECRET);
  assertEquals(result, false);
});

Deno.test("18 - multiple v1 hashes — picks first supported", async () => {
  const ts = "1725000000";
  const hash1 = await computeSignature("123", "req-1", ts, FAKE_SECRET);

  // Insert a bogus v2 hash before the valid v1
  const header = `ts=${ts},v2=deadbeef,v1=${hash1}`;

  const result = await verifySignature(header, "req-1", "123", FAKE_SECRET);
  assertEquals(result, true);
});
