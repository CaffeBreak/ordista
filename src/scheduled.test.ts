import { env } from "cloudflare:workers";
import { describe, expect, it, vi } from "vitest";

import type * as invoiceStore from "./db/invoices.ts";

import { createScheduledHandler } from "./scheduled.ts";

const scheduledTime = Date.UTC(2026, 11, 31, 3);

describe("createScheduledHandler", () => {
  it.each([
    { cron: "*/5 * * * *", calls: [[env.DB, scheduledTime]] },
    { cron: "0 3 * * *", calls: [] },
  ])("[positive] 「$cron」で起動したとき、期限を過ぎた入力中の請求を削除する処理を$calls.length回呼び出す", async ({ cron, calls }) => {
    const deleteExpiredDraftInvoices = vi
      .fn<typeof invoiceStore.deleteExpiredDraftInvoices>()
      .mockResolvedValue();

    await createScheduledHandler({ deleteExpiredDraftInvoices })(
      { cron, scheduledTime },
      env,
    );

    expect(deleteExpiredDraftInvoices.mock.calls).toEqual(calls);
  });
});
