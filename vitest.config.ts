import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [cloudflareTest({ config: true })],
  test: {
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
