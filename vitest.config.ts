import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

/** Pruebas del servidor: corren dentro del runtime de Workers, con D1 y Durable Objects locales. */
export default defineConfig(async () => ({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: "./wrangler.jsonc" },
      miniflare: { bindings: { TEST_MIGRATIONS: await readD1Migrations("db/migrations") } },
    }),
  ],
  test: { include: ["tests/worker/**/*.test.ts"], setupFiles: ["tests/worker/setup.ts"] },
}));
