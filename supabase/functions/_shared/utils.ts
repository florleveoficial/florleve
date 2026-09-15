import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const ALLOWED_ORIGINS = [
  "https://www.florleve.com.br",
  "https://florleve.com.br",
  "https://admin.florleve.com.br",
  // Somente desenvolvimento local:
  "http://localhost:3000",
  "http://localhost:8080",
  "http://localhost:8081",
  "http://127.0.0.1:5175",
  "http://localhost:5175",
];

export function getCorsHeaders(req: Request, methods = "GET, POST, OPTIONS"): Record<string, string> {
  const origin = req.headers.get("origin") ?? "";
  const allowedOrigin = ALLOWED_ORIGINS.includes(origin)
    ? origin
    : null;

  return {
    ...(allowedOrigin ? { "Access-Control-Allow-Origin": allowedOrigin } : {}),
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type, x-idempotency-key, x-retry-count, traceparent, tracestate, baggage",
    "Access-Control-Allow-Methods": methods,
    Vary: "Origin",
  };
}

/** @deprecated Use getCorsHeaders(req) instead for origin-aware CORS. */
export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-idempotency-key",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

export function jsonResponse(
  body: unknown,
  status: number,
  cors: Record<string, string>,
) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}

export function createSupabaseClient() {
  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  return createClient(supabaseUrl, supabaseServiceKey);
}

export async function verifyAuth(req: Request, cors = getCorsHeaders(req)): Promise<{ user: unknown; error?: Response }> {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) {
    return {
      user: null,
      error: new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...cors, "Content-Type": "application/json" },
      }),
    };
  }

  const supabase = createSupabaseClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser(authHeader.replace("Bearer ", ""));

  if (error || !user) {
    return {
      user: null,
      error: new Response(JSON.stringify({ error: "Invalid token" }), {
        status: 401,
        headers: { ...cors, "Content-Type": "application/json" },
      }),
    };
  }

  return { user, error: undefined };
}

export function generateIdempotencyKey(): string {
  return crypto.randomUUID();
}

const ADMIN_EMAIL = "florleveoficial@gmail.com";

export async function verifyAdmin(
  req: Request,
): Promise<{ user: { id: string; email?: string }; error?: Response }> {
  const { user, error: authError } = await verifyAuth(req);
  if (authError) return { user: null as never, error: authError };
  const authUser = user as { id: string; email?: string };
  if ((authUser.email ?? "").trim().toLowerCase() !== ADMIN_EMAIL) {
    const cors = getCorsHeaders(req);
    return {
      user: null as never,
      error: jsonResponse({ error: "Acesso restrito ao administrador." }, 403, cors),
    };
  }
  return { user: authUser, error: undefined };
}
