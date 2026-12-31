import { env } from "cloudflare:workers";
import { describe, expect, it, vi } from "vitest";

import type * as dueInvoiceStore from "./db/due-invoices.ts";
import type * as invoiceStore from "./db/invoices.ts";
import type * as discordMessages from "./discord/messages.ts";

import { createScheduledHandler } from "./scheduled.ts";

type DiscordMessages = typeof discordMessages;

const scheduledTime = Date.parse("2027-01-14T12:00:00+09:00");

const createDependencies = () => ({
  deleteExpiredDraftInvoices: vi
    .fn<typeof invoiceStore.deleteExpiredDraftInvoices>()
    .mockResolvedValue(),
  selectDueInvoices: vi.fn<typeof dueInvoiceStore.selectDueInvoices>()
    .mockResolvedValue([]),
  cancelInvoice: vi.fn<typeof invoiceStore.cancelInvoice>(),
  createChannelMessage: vi.fn<DiscordMessages["createChannelMessage"]>(),
  hasChannelMessage: vi.fn<DiscordMessages["hasChannelMessage"]>(),
});

describe("createScheduledHandler", () => {
  it.each([
    {
      cron: "*/5 * * * *",
      deletionCalls: [[env.DB, scheduledTime]],
      selectionCalls: [],
    },
    {
      cron: "0 3 * * *",
      deletionCalls: [],
      selectionCalls: [[env.DB, "2027-01-15"]],
    },
  ])("[positive] 「$cron」で起動したとき、入力中の請求の削除を$deletionCalls.length回、期日が翌日の請求の取得を$selectionCalls.length回呼び出す", async ({ cron, deletionCalls, selectionCalls }) => {
    const dependencies = createDependencies();

    await createScheduledHandler(dependencies)({ cron, scheduledTime }, env);

    expect(dependencies.deleteExpiredDraftInvoices.mock.calls)
      .toEqual(deletionCalls);
    expect(dependencies.selectDueInvoices.mock.calls).toEqual(selectionCalls);
  });

  it("[negative] 設定に無いCron式で起動したとき、何も呼び出さずにエラーになる", async () => {
    const dependencies = createDependencies();

    const result = createScheduledHandler(dependencies)(
      { cron: "0 0 * * *", scheduledTime },
      env,
    );

    await expect(result).rejects.toBeInstanceOf(Error);
    expect(dependencies.deleteExpiredDraftInvoices.mock.calls).toEqual([]);
    expect(dependencies.selectDueInvoices.mock.calls).toEqual([]);
  });
});
