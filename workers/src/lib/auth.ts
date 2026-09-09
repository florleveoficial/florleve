// Validação de sessão Supabase dentro do Worker (server-side).
// Reutiliza a regra do projeto: admin = e-mail administrativo.
// NUNCA confia em email/user_id/flag vindos do body.

export interface WorkerEnv {
  DB: D1Database;
  PUBLIC_BUCKET: R2Bucket;
  ENVIRONMENT?: string;
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  ADMIN_EMAIL: string;
  PUBLIC_CACHE_TTL_SECONDS?: string;
}

export interface SessionUser {
  id: string;
  email?: string | undefined;
}

export async function getSessionUser(req: Request, env: WorkerEnv): Promise<SessionUser | null> {
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token) return null;
  // Valida o JWT contra o próprio Supabase (anon key basta para /user).
  const res = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
    headers: {
      apikey: env.SUPABASE_ANON_KEY,
      Authorization: `Bearer ${token}`,
    },
  });
  if (!res.ok) return null;
  const user = (await res.json()) as { id?: string; email?: string | undefined };
  if (!user?.id) return null;
  const session: SessionUser = { id: user.id };
  if (user.email !== undefined) session.email = user.email;
  return session;
}

export async function requireAdmin(
  req: Request,
  env: WorkerEnv,
): Promise<SessionUser | Response> {
  const user = await getSessionUser(req, env);
  const cors = { "Content-Type": "application/json" };
  if (!user) {
    return new Response(JSON.stringify({ error: "unauthorized" }), { status: 401, headers: cors });
  }
  if ((user.email ?? "").trim().toLowerCase() !== env.ADMIN_EMAIL.trim().toLowerCase()) {
    return new Response(JSON.stringify({ error: "forbidden" }), { status: 403, headers: cors });
  }
  return user;
}
