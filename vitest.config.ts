import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

const migrations = await readD1Migrations({
  projectPath: import.meta.dirname,
  migrationsDir: "drizzle",
  migrationsPattern: "drizzle/*/migration.sql",
});

export default defineConfig({
  plugins: [
    cloudflareTest({
      config: true,
      miniflare: { bindings: { TEST_MIGRATIONS: migrations } },
    }),
  ],
  test: {
    setupFiles: ["./vitest.setup.ts"],
    deps: {
      optimizer: {
        ssr: {
          enabled: true,
          // NOTE: VitestのCommonJSの処理で定数がundefinedになるパッケージをバンドル
          include: ["discord-api-types/v10"],
        },
      },
    },
  },
});
