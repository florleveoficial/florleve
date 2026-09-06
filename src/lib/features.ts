/**
 * Centralized feature flags for the FlorLeve admin.
 *
 * All flags read from VITE_ environment variables and default to false.
 * Set VITE_ENABLE_<FLAG>=true in .env to enable in development.
 * Production (.env not deployed) keeps everything off by default.
 */

function readFlag(name: string): boolean {
  try {
    const value =
      (import.meta as unknown as { env?: Record<string, string> }).env?.[name] ??
      (typeof process !== "undefined" ? process.env?.[name] : undefined);
    return value === "1" || value === "true";
  } catch {
    return false;
  }
}

/**
 * Dropshipping feature gate.
 * Controls sidebar visibility AND route access for:
 * - /admin/fornecedores
 * - /admin/importar
 * - /admin/precificacao
 * - /admin/integracoes
 * - /admin/logs
 *
 * When OFF:
 * - Sidebar group "Dropshipping" is hidden (no empty gap)
 * - Direct URL access redirects to /admin
 * - Backend Edge Functions remain protected by auth (independent of this flag)
 *
 * This flag is for UI visibility only — NOT a security mechanism.
 */
export const DROPSHIPPING_ENABLED = readFlag("VITE_ENABLE_DROPSHIPPING");

/** List of admin route paths gated by the dropshipping feature flag. */
export const DROPSHIPPING_ROUTES = [
  "/admin/fornecedores",
  "/admin/importar",
  "/admin/precificacao",
  "/admin/integracoes",
  "/admin/logs",
] as const;
