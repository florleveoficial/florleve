import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { loadEnv } from "vite";
import { fileURLToPath } from "node:url";

export default defineConfig({
  tanstackStart: {
    server: { entry: "server" },
  },
  // Monorepo: bundle the repo-root public/ assets into the Vercel output.
  // The wrapper's `nitro` type is narrow, but all keys are forwarded to
  // nitro() at runtime, so we cast to include `publicAssets`.
  nitro: {
    preset: "vercel",
    publicAssets: [
      {
        dir: "../../public",
        maxAge: 60 * 60 * 24 * 365,
      },
    ],
  } as { preset: string; publicAssets: { dir: string; maxAge: number }[] },
  vite: {
    // This local-only payer setting lives in the Store env, unlike root config.
    define: {
      "import.meta.env.VITE_MP_SANDBOX_PAYER_EMAIL": JSON.stringify(
        loadEnv("development", fileURLToPath(new URL(".", import.meta.url)), "VITE_MP_SANDBOX_")["VITE_MP_SANDBOX_PAYER_EMAIL"] ?? "",
      ),
    },
    // Monorepo: public assets live at the repo root, not in apps/store.
    publicDir: "../../public",
    // Monorepo: load .env from the repo root.
    envDir: "../..",
  },
});
