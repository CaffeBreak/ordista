import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";

import type * as dueInvoiceStore from "../../db/due-invoices.ts";
import type { DueInvoice } from "../../db/due-invoices.ts";
import type * as invoiceStore from "../../db/invoices.ts";
import type * as discordMessages from "../../discord/messages.ts";

import { remindDueInvoices } from "./remind.ts";

type DiscordMessages = typeof discordMessages;

const testEnv: Env = { ...env, DISCORD_TOKEN: "bot-token" };

const noonMs = Date.parse("2027-01-14T12:00:00+09:00");

const createDueInvoice = (order: number): DueInvoice => ({
  id: Uint8Array.fromHex(`0199000a0b0c700d800e0f10abcdef0${order}`),
  channelId: `30${order}`,
  messageId: `90${order}`,
  creatorId: "100",
  title: `請求${order}`,
  amount: 5000,
  dueDate: "2027-01-15",
  unpaidUserIds: ["201", "202"],
});

const createDependencies = (dueInvoices: DueInvoice[]) => ({
  selectDueInvoices: vi.fn<typeof dueInvoiceStore.selectDueInvoices>()
    .mockResolvedValue(dueInvoices),
  cancelInvoice: vi.fn<typeof invoiceStore.cancelInvoice>()
    .mockResolvedValue(true),
  createChannelMessage: vi.fn<DiscordMessages["createChannelMessage"]>()
    .mockResolvedValue({ id: "950" }),
  hasChannelMessage: vi.fn<DiscordMessages["hasChannelMessage"]>()
    .mockResolvedValue(true),
});

const createReminderCall = (order: number, nonce: string) => [
  "bot-token",
  {
    channelId: `30${order}`,
    message: {
      content: [
        "<@201> <@202>",
        "",
        "明日が支払いの期日です",
        "",
        `タイトル：請求${order}`,
        "金額：5,000円",
        "期日：2027-01-15",
      ].join("\n"),
      message_reference: { message_id: `90${order}` },
      allowed_mentions: { parse: [], users: ["201", "202"] },
      nonce,
      enforce_nonce: true,
    },
  },
];

const reminderCalls = [
  createReminderCall(1, "AZkACgsMcA2ADg8Qq83vAQ-r"),
  createReminderCall(2, "AZkACgsMcA2ADg8Qq83vAg-r"),
];

afterEach(() => {
  vi.restoreAllMocks();
});

describe("remindDueInvoices", () => {
  it("[positive] 期日が翌日の請求が2件あるとき、請求メッセージへの返信で未払いの人へ1件ずつ投稿する", async () => {
    const dependencies = createDependencies([
      createDueInvoice(1),
      createDueInvoice(2),
    ]);

    await remindDueInvoices(dependencies, testEnv, noonMs);

    expect(dependencies.selectDueInvoices.mock.calls)
      .toEqual([[testEnv.DB, "2027-01-15"]]);
    expect(dependencies.createChannelMessage.mock.calls)
      .toEqual(reminderCalls);
    expect(dependencies.hasChannelMessage.mock.calls).toEqual([]);
    expect(dependencies.cancelInvoice.mock.calls).toEqual([]);
  });

  it.each([
    { now: "2027-01-31T12:00:00+09:00", dueDate: "2027-02-01" },
    { now: "2027-12-31T12:00:00+09:00", dueDate: "2028-01-01" },
    { now: "2028-02-28T12:00:00+09:00", dueDate: "2028-02-29" },
    // NOTE: 日付がUTCでは前日になる日本時間の時刻
    { now: "2027-01-14T00:00:00+09:00", dueDate: "2027-01-15" },
  ])("[positive] 時刻が「$now」のとき、期日が「$dueDate」の請求を取得する", async ({ now, dueDate }) => {
    const dependencies = createDependencies([]);

    await remindDueInvoices(dependencies, testEnv, Date.parse(now));

    expect(dependencies.selectDueInvoices.mock.calls)
      .toEqual([[testEnv.DB, dueDate]]);
    expect(dependencies.createChannelMessage.mock.calls).toEqual([]);
  });

  it.each([
    {
      condition: "請求メッセージがある",
      hasMessage: true,
      cancelCalls: [],
    },
    {
      condition: "請求メッセージが削除されている",
      hasMessage: false,
      cancelCalls: [
        [testEnv.DB, { id: createDueInvoice(1).id, creatorId: "100" }],
      ],
    },
  ])("[negative] 1件目の投稿に失敗して「$condition」とき、エラーを記録して請求を$cancelCalls.length件取り消し、2件目を投稿する", async ({ hasMessage, cancelCalls }) => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const error = new TypeError("network");
    const dependencies = createDependencies([
      createDueInvoice(1),
      createDueInvoice(2),
    ]);
    dependencies.createChannelMessage.mockRejectedValueOnce(error);
    dependencies.hasChannelMessage.mockResolvedValue(hasMessage);

    await remindDueInvoices(dependencies, testEnv, noonMs);

    expect(dependencies.createChannelMessage.mock.calls)
      .toEqual(reminderCalls);
    expect(dependencies.hasChannelMessage.mock.calls)
      .toEqual([["bot-token", { channelId: "301", messageId: "901" }]]);
    expect(dependencies.cancelInvoice.mock.calls).toEqual(cancelCalls);
    expect(consoleError.mock.calls).toEqual([[error]]);
  });

  it("[negative] 1件目の投稿と請求メッセージの確認に失敗したとき、両方のエラーを記録し、請求を取り消さずに2件目を投稿する", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const postError = new TypeError("post");
    const getError = new TypeError("get");
    const dependencies = createDependencies([
      createDueInvoice(1),
      createDueInvoice(2),
    ]);
    dependencies.createChannelMessage.mockRejectedValueOnce(postError);
    dependencies.hasChannelMessage.mockRejectedValue(getError);

    await remindDueInvoices(dependencies, testEnv, noonMs);

    expect(dependencies.createChannelMessage.mock.calls)
      .toEqual(reminderCalls);
    expect(dependencies.cancelInvoice.mock.calls).toEqual([]);
    expect(consoleError.mock.calls).toEqual([[postError], [getError]]);
  });
});
