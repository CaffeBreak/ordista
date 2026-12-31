import { bindings, defineConfig, triggers } from "cf/config";

import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "ordista",
    compatibilityDate: "2026-12-17",
    entrypoint,
    env: {
      DB: bindings.d1({
        id: "f3ac9952-a05a-4572-9b78-fb8fddeade58",
        name: "ordista-db",
      }),
      DISCORD_APPLICATION_ID: bindings.text<string>("1176714953848262747"),
      DISCORD_PUBLIC_KEY: bindings.text<string>(
        "496803a85e2e794b87734f16e4b5fdbe44143d854eb53899eb4302ee3411aa50",
      ),
      DISCORD_TOKEN: bindings.secret(),
    },
    triggers: [
      triggers.scheduled({ schedule: "*/5 * * * *" }),
      // NOTE: Cron TriggerはUTCで評価されるため日本時間12:00の実行時刻をUTC 03:00で指定
      triggers.scheduled({ schedule: "0 3 * * *" }),
    ],
  },
});
