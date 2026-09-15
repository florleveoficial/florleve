import { assertEquals } from "jsr:@std/assert";
import { verifySignature, verifyWebhookNotification } from "./webhook-verify.ts";
import { createHmac } from "node:crypto";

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

const ordersId = "ORD01M28P44G5FG8RJPM579EH56FV";
const ordersRequestId = "request-test-only";
const ordersTs = "1742505638683";
// Independent HMAC implementation; literal manifest locks order and casing.
const ordersHash = createHmac("sha256", FAKE_SECRET)
  .update("id:ORD01M28P44G5FG8RJPM579EH56FV;request-id:request-test-only;ts:1742505638683;")
  .digest("hex");
function ordersRequest(signature = `ts=${ordersTs},v1=${ordersHash}`, query = `data.id=${ordersId}&type=order`, requestId = ordersRequestId) {
  return new Request(`https://unit.invalid/webhook?${query}`, {
    method: "POST", headers: { "x-signature": signature, "x-request-id": requestId },
  });
}

Deno.test("Orders boundary preserves query ORD case, accepts both header orders and comma spaces", async () => {
  for (const signature of [`ts=${ordersTs},v1=${ordersHash}`, `v1=${ordersHash},ts=${ordersTs}`,
    `ts=${ordersTs}, v1=${ordersHash}`, `v1=${ordersHash.toUpperCase()}, ts=${ordersTs}`]) {
    const result = await verifyWebhookNotification(ordersRequest(signature),
      { type: "order", action: "order.processed", data: { id: ordersId } }, FAKE_SECRET);
    assertEquals(result.valid, true);
    assertEquals(result.queryDataId, ordersId); // Refetch retains original case.
    assertEquals(result.reason, "verified");
  }
});

Deno.test("Orders regression: exact uppercase and lowercase signatures, no casing fallback", async () => {
  const id = "ORDABC123";
  const hash = createHmac("sha256", FAKE_SECRET)
    .update(`id:${id};request-id:${ordersRequestId};ts:${ordersTs};`).digest("hex");
  const signature = `ts=${ordersTs},v1=${hash}`;
  const check = (queryId: string, header = signature, secret = FAKE_SECRET, requestId = ordersRequestId) =>
    verifyWebhookNotification(ordersRequest(header, `data.id=${queryId}&type=order`, requestId),
      { type: "order", data: { id: queryId } }, secret);
  assertEquals((await check(id)).reason, "verified");
  assertEquals((await check(id)).valid, true); // Equal body/query IDs accepted.
  // Reproduces the old transformation: the same signature cannot validate a lowercased ID.
  assertEquals((await check("ordabc123")).reason, "hmac_mismatch");
  const lowerHash = createHmac("sha256", FAKE_SECRET)
    .update(`id:ordabc123;request-id:${ordersRequestId};ts:${ordersTs};`).digest("hex");
  const lowerSignature = `ts=${ordersTs},v1=${lowerHash}`;
  assertEquals((await check("ordabc123", lowerSignature)).reason, "verified");
  assertEquals((await check(id, lowerSignature)).reason, "hmac_mismatch");
  assertEquals((await check(id, signature, "wrong-secret")).reason, "hmac_mismatch");
  assertEquals((await check(id, signature, FAKE_SECRET, "different-request")).reason, "hmac_mismatch");
});

Deno.test("Orders boundary uses query only; body cannot replace query or override association", async () => {
  const body = { type: "order", data: { id: ordersId } };
  assertEquals((await verifyWebhookNotification(ordersRequest(undefined, "type=order"), body, FAKE_SECRET)).reason, "missing_query_data_id");
  assertEquals((await verifyWebhookNotification(ordersRequest(), { data: { id: "ORDOTHER" } }, FAKE_SECRET)).reason, "body_query_id_mismatch");
  assertEquals((await verifyWebhookNotification(ordersRequest(), {}, FAKE_SECRET)).valid, true);
  assertEquals((await verifyWebhookNotification(ordersRequest(), { data: { id: ordersId.toLowerCase() } }, FAKE_SECRET)).valid, true);
});

Deno.test("Orders verification rejects missing fields and malformed v1", async () => {
  for (const [signature, requestId, expected] of [
    ["", ordersRequestId, "missing_x_signature"],
    [`ts=${ordersTs},v1=${ordersHash}`, "", "missing_x_request_id"],
    [`v1=${ordersHash}`, ordersRequestId, "missing_ts"],
    [`ts=${ordersTs}`, ordersRequestId, "missing_v1"],
    [`ts=${ordersTs},v1=abc`, ordersRequestId, "invalid_v1_length"],
    [`ts=${ordersTs},v1=${"z".repeat(64)}`, ordersRequestId, "invalid_v1_hex"],
  ]) {
    const result = await verifyWebhookNotification(ordersRequest(signature, undefined, requestId), {}, FAKE_SECRET);
    assertEquals(result.valid, false);
    assertEquals(result.reason, expected);
  }
});

Deno.test("Orders wrong secret or query ID retains internal hmac_mismatch reason", async () => {
  for (const [req, secret] of [[ordersRequest(), "wrong-secret"],
    [ordersRequest(undefined, "data.id=ORDOTHER&type=order"), FAKE_SECRET]] as const) {
    const result = await verifyWebhookNotification(req, { type: "order", action: "order.processed" }, secret);
    assertEquals(result.reason, "hmac_mismatch");
    assertEquals(result.status, 401);
    assertEquals(result.valid, false);
  }
});

Deno.test("Retry diagnostics contain only safe booleans, lengths and reason", async () => {
  const result = await verifyWebhookNotification(ordersRequest(undefined, `data.id=${ordersId}&type=${FAKE_SECRET}`),
    { type: FAKE_SECRET, action: FAKE_SECRET }, FAKE_SECRET);
  assertEquals(result.diagnostic, {
    verifierReason: "verified", hasXSignature: true, hasXRequestId: true,
    hasQueryDataId: true, hasBodyDataId: false, queryBodyIdsEqual: false,
    tsPresent: true, v1Present: true, v1Length: 64, dataIdLength: ordersId.length,
    queryIdStartsWithORD: true, bodyIdStartsWithORD: false,
  });
  for (const privateValue of [FAKE_SECRET, ordersHash, ordersRequestId, ordersTs]) {
    assertEquals(JSON.stringify(result.diagnostic).includes(privateValue), false);
  }
  assertEquals(JSON.stringify(result.diagnostic).includes(ordersId), false);
  const rejected = await verifyWebhookNotification(ordersRequest(), { data: { id: ordersId } }, "wrong-secret");
  assertEquals(rejected.reason, "hmac_mismatch");
  assertEquals(rejected.diagnostic.bodyIdStartsWithORD, true);
  assertEquals(rejected.diagnostic.queryBodyIdsEqual, true);
});
