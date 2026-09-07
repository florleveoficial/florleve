import { defineConfig } from "@lovable.dev/vite-tanstack-config";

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
    // Monorepo: public assets live at the repo root, not in apps/admin.
    publicDir: "../../public",
    // Monorepo: load .env from the repo root.
    envDir: "../..",
  },
});
