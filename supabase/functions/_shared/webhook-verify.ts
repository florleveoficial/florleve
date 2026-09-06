// ---------------------------------------------------------------------------
// MercadoPago webhook signature verification
// ---------------------------------------------------------------------------
// Source: Go SDK https://github.com/mercadopago/sdk-go/blob/main/pkg/webhook/webhook.go
//         Node SDK: npm "mercadopago"
//         Docs: https://www.mercadopago.com.mx/developers/en/docs/your-integrations/notifications/webhooks
//
// Manifest format:  id:{data_id};request-id:{x_request_id};ts:{ts};
// - data_id comes from the "data.id" QUERY PARAM (not the body)
// - if any value is empty, that section is omitted from the manifest
// - comparison is constant-time via @std/crypto timingSafeEqual
// ---------------------------------------------------------------------------

import { timingSafeEqual } from "jsr:@std/crypto/timing-safe-equal";

function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.substring(i, i + 2), 16);
  }
  return bytes;
}

// ---------------------------------------------------------------------------
// x-signature parser — mirrors Go SDK parseSignatureHeader
// ---------------------------------------------------------------------------
// Format: "ts=TIMESTAMP,v1=HASH" (order may vary)
// Supports multiple vN hashes (e.g. during key rotation).
// Returns { ts, hashes } where hashes = { "v1": "...", "v2": "..." }
// ---------------------------------------------------------------------------

interface ParseResult {
  ts: string;
  hashes: Record<string, string>;
}

function parseSignatureHeader(header: string): ParseResult {
  const result: ParseResult = { ts: "", hashes: {} };

  for (const part of header.split(",")) {
    const eqIdx = part.indexOf("=");
    if (eqIdx === -1) continue;

    const key = part.substring(0, eqIdx).trim().toLowerCase();
    const value = part.substring(eqIdx + 1).trim();

    if (!key || !value) continue;

    if (key === "ts") {
      result.ts = value;
    } else if (/^v\d+$/.test(key)) {
      result.hashes[key] = value;
    }
  }

  return result;
}

// ---------------------------------------------------------------------------
// Manifest builder — mirrors Go SDK buildManifest
// ---------------------------------------------------------------------------
// Omits pairs whose value is empty. Uses value as-is (no lowercasing).
// ---------------------------------------------------------------------------

function buildManifest(dataId: string, requestId: string, ts: string): string {
  const parts: string[] = [];
  if (dataId) parts.push(`id:${dataId}`);
  if (requestId) parts.push(`request-id:${requestId}`);
  parts.push(`ts:${ts}`);
  return parts.join(";") + ";";
}

// ---------------------------------------------------------------------------
// Main verification function
// ---------------------------------------------------------------------------

export async function verifySignature(
  signatureHeader: string,
  requestId: string,
  dataId: string,
  secret: string,
): Promise<boolean> {
  try {
    if (!signatureHeader || !secret) return false;

    const { ts, hashes } = parseSignatureHeader(signatureHeader);

    // Reject if missing timestamp
    if (!ts) return false;

    // Select hash — iterate supported versions in order (v1, v2, ...)
    // Go SDK: supportedVersions defaults to ["v1"]
    const supportedVersions = ["v1"];
    let receivedHash = "";
    for (const v of supportedVersions) {
      if (hashes[v]) {
        receivedHash = hashes[v];
        break;
      }
    }

    // Reject if no supported hash version found
    if (!receivedHash) return false;

    // Validate hex format
    if (!/^[0-9a-fA-F]+$/.test(receivedHash)) return false;

    // Build manifest — dataId used as-is (no lowercasing)
    const manifest = buildManifest(dataId, requestId, ts);

    // Compute HMAC-SHA256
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

    const signatureBuffer = await crypto.subtle.sign("HMAC", cryptoKey, messageData);
    const expectedBytes = new Uint8Array(signatureBuffer);

    // Validate hex length matches HMAC output (SHA-256 = 32 bytes = 64 hex chars)
    if (receivedHash.length !== expectedBytes.length * 2) return false;

    const receivedBytes = hexToBytes(receivedHash);

    // Constant-time comparison via @std/crypto
    return timingSafeEqual(expectedBytes, receivedBytes);
  } catch {
    return false;
  }
}
