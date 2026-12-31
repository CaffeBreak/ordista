import type {
  APIInteractionGuildMember,
  APIMessageComponentInteraction,
} from "discord-api-types/v10";

import { DiscordAPIError } from "@discordjs/rest";
import { env } from "cloudflare:workers";
import {
  ButtonStyle,
  ChannelType,
  ComponentType,
  GuildMemberFlags,
  InteractionResponseType,
  InteractionType,
  Locale,
  MessageFlags,
  MessageType,
  RESTJSONErrorCodes,
} from "discord-api-types/v10";
import { afterEach, describe, expect, it, vi } from "vitest";

import type * as invoiceTargetStore from "../../db/invoice-targets.ts";
import type * as invoiceStore from "../../db/invoices.ts";
import type * as viewerInvoiceStore from "../../db/viewer-invoices.ts";
import type { ViewerInvoice } from "../../db/viewer-invoices.ts";
import type * as discordMessages from "../../discord/messages.ts";
import type * as discordThreads from "../../discord/threads.ts";
import type { ComponentHandler } from "../../interactions/dispatch.ts";

import {
  createCancelButtonHandler,
  createConfirmCancellationButtonHandler,
  createDismissCancellationButtonHandler,
} from "./cancel-handlers.ts";

type ViewerInvoiceStore = typeof viewerInvoiceStore;

const testEnv: Env = { ...env, DISCORD_TOKEN: "bot-token" };

const hexId = "0199000a0b0c700d800e0f10abcdef00";

const id = Uint8Array.fromHex(hexId);

const creatorId = "100";

const invoice: ViewerInvoice = {
  id,
  status: "active",
  guildId: "200",
  channelId: "300",
  messageId: "900",
  creatorId,
  title: "忘年会の会費",
  description: "12月の忘年会の会費です",
  amount: 5000,
  dueDate: "2027-01-15",
  groupName: "2026忘年会",
  targets: [
    {
      userId: "201",
      displayName: "佐藤",
      state: "unpaid",
      paidMethodName: null,
    },
    {
      userId: "202",
      displayName: "鈴木",
      state: "confirmed",
      paidMethodName: "現金",
    },
  ],
};

const member: APIInteractionGuildMember = {
  user: {
    id: creatorId,
    username: "user",
    discriminator: "0",
    global_name: null,
    avatar: null,
  },
  roles: [],
  joined_at: "2026-12-30T00:00:00.000000+00:00",
  deaf: false,
  mute: false,
  flags: GuildMemberFlags.None,
  permissions: "0",
};

const interaction: APIMessageComponentInteraction = {
  id: "1",
  application_id: "2",
  type: InteractionType.MessageComponent,
  token: "interaction-token",
  version: 1,
  app_permissions: "0",
  entitlements: [],
  authorizing_integration_owners: {},
  attachment_size_limit: 0,
  locale: Locale.Japanese,
  channel: { id: "301", type: ChannelType.GuildText, name: "一覧" },
  channel_id: "301",
  guild_id: "200",
  member,
  data: {
    component_type: ComponentType.Button,
    custom_id: `invoice cancel:${hexId}`,
  },
  message: {
    id: "5",
    channel_id: "301",
    author: member.user,
    content: "",
    timestamp: "2026-12-30T00:00:00.000000+00:00",
    edited_timestamp: null,
    tts: false,
    mention_everyone: false,
    mentions: [],
    mention_roles: [],
    attachments: [],
    embeds: [],
    pinned: false,
    type: MessageType.Default,
  },
};

const createDiscordError = (code: number) => new DiscordAPIError(
  { code, message: "error" },
  code,
  400,
  "PATCH",
  "https://discord.com/api/v10/channels/300/messages/900",
  { body: undefined, files: undefined },
);

const createDependencies = () => ({
  selectViewerInvoice: vi.fn<ViewerInvoiceStore["selectViewerInvoice"]>()
    .mockResolvedValue(invoice),
  selectInvoicePaymentMethodNames: vi
    .fn<typeof invoiceTargetStore.selectInvoicePaymentMethodNames>()
    .mockResolvedValue(["現金", "銀行振込"]),
  cancelInvoice: vi.fn<typeof invoiceStore.cancelInvoice>()
    .mockResolvedValue(true),
  updateChannelMessage: vi.fn<typeof discordMessages.updateChannelMessage>()
    .mockResolvedValue(),
  unarchiveThread: vi.fn<typeof discordThreads.unarchiveThread>()
    .mockResolvedValue(),
});

const press = async (handler: ComponentHandler) => {
  const promises: Promise<unknown>[] = [];

  const response = await handler({
    interaction,
    env: testEnv,
    executionCtx: {
      waitUntil: (promise) => {
        promises.push(promise);
      },
      passThroughOnException: () => {},
      props: {},
    },
    argument: hexId,
  });
  await Promise.all(promises);

  return response;
};

const createText = (content: unknown) => ({
  type: ComponentType.TextDisplay,
  content,
});

const createUpdate = (components: unknown[]) => ({
  type: InteractionResponseType.UpdateMessage,
  data: {
    components,
    flags: MessageFlags.IsComponentsV2,
    allowed_mentions: { parse: [] },
  },
});

const invoiceText = createText([
  "タイトル：忘年会の会費",
  "説明：12月の忘年会の会費です",
  "金額：5,000円",
  "期日：2027-01-15",
  "グループ：2026忘年会",
  "",
  "未払い：<@201>",
  "確認済み（現金）：<@202>",
].join("\n"));

const cancelledUpdate = createUpdate([
  createText("この請求は取り消し済みです"),
]);

afterEach(() => {
  vi.restoreAllMocks();
});

describe("createCancelButtonHandler", () => {
  it("[positive] 有効な請求を指定したとき、請求の内容と「取り消す」「戻る」ボタンで元のメッセージを更新する", async () => {
    const dependencies = createDependencies();

    const response = await press(createCancelButtonHandler(dependencies));

    expect(response).toEqual(createUpdate([
      createText("この請求を取り消しますか。取り消した請求は元に戻せません"),
      invoiceText,
      {
        type: ComponentType.ActionRow,
        components: [
          {
            type: ComponentType.Button,
            style: ButtonStyle.Danger,
            label: "取り消す",
            custom_id: `invoice cancel confirm:${hexId}`,
          },
          {
            type: ComponentType.Button,
            style: ButtonStyle.Secondary,
            label: "戻る",
            custom_id: `invoice cancel dismiss:${hexId}`,
          },
        ],
      },
    ]));
    expect(dependencies.selectViewerInvoice.mock.calls)
      .toEqual([[testEnv.DB, { id, userId: creatorId }]]);
  });

  it("[positive] 請求が見つからないとき、取り消し済みであることを表示する", async () => {
    const dependencies = createDependencies();
    dependencies.selectViewerInvoice.mockResolvedValue(undefined);

    const response = await press(createCancelButtonHandler(dependencies));

    expect(response).toEqual(cancelledUpdate);
  });
});

describe("createDismissCancellationButtonHandler", () => {
  it("[positive] 有効な請求を指定したとき、請求の内容と操作のボタンの表示に戻す", async () => {
    const dependencies = createDependencies();

    const response = await press(
      createDismissCancellationButtonHandler(dependencies),
    );

    expect(response).toEqual(createUpdate([
      invoiceText,
      {
        type: ComponentType.ActionRow,
        components: [
          {
            type: ComponentType.Button,
            style: ButtonStyle.Danger,
            label: "請求を取り消す",
            custom_id: `invoice cancel:${hexId}`,
          },
        ],
      },
    ]));
    expect(dependencies.selectViewerInvoice.mock.calls)
      .toEqual([[testEnv.DB, { id, userId: creatorId }]]);
  });
});

describe("createConfirmCancellationButtonHandler", () => {
  const messageUpdate = [
    "bot-token",
    {
      channelId: "300",
      messageId: "900",
      message: {
        content: null,
        embeds: [],
        components: [
          createText([
            "この請求は取り消し済みです",
            "",
            "<@201> <@202>",
            "",
            "タイトル：忘年会の会費",
            "説明：12月の忘年会の会費です",
            "金額：5,000円",
            "期日：2027-01-15",
            "請求者：<@100>",
            "グループ：2026忘年会",
            "支払い方法：現金 / 銀行振込",
          ].join("\n")),
        ],
        flags: MessageFlags.IsComponentsV2,
        allowed_mentions: { parse: [] },
      },
    },
  ];

  it("[positive] 有効な請求を指定したとき、請求を取り消して請求メッセージを取り消し済みの表示に書き換える", async () => {
    const dependencies = createDependencies();

    const response = await press(
      createConfirmCancellationButtonHandler(dependencies),
    );

    expect(response)
      .toEqual(createUpdate([createText("請求を取り消しました")]));
    expect(dependencies.selectViewerInvoice.mock.calls)
      .toEqual([[testEnv.DB, { id, userId: creatorId }]]);
    expect(dependencies.selectInvoicePaymentMethodNames.mock.calls)
      .toEqual([[testEnv.DB, id]]);
    expect(dependencies.cancelInvoice.mock.calls)
      .toEqual([[testEnv.DB, { id, creatorId }]]);
    expect(dependencies.updateChannelMessage.mock.calls)
      .toEqual([messageUpdate]);
    expect(dependencies.unarchiveThread.mock.calls).toEqual([]);
  });

  it("[positive] 請求メッセージのスレッドがアーカイブ済みのとき、アーカイブを解除してからもう1度書き換える", async () => {
    const dependencies = createDependencies();
    dependencies.updateChannelMessage.mockRejectedValueOnce(
      createDiscordError(RESTJSONErrorCodes.InvalidActionOnArchivedThread),
    );

    const response = await press(
      createConfirmCancellationButtonHandler(dependencies),
    );

    expect(response)
      .toEqual(createUpdate([createText("請求を取り消しました")]));
    expect(dependencies.unarchiveThread.mock.calls)
      .toEqual([["bot-token", "300"]]);
    expect(dependencies.updateChannelMessage.mock.calls)
      .toEqual([messageUpdate, messageUpdate]);
  });

  it.each([
    { condition: "請求が見つからない", foundInvoice: undefined },
    {
      condition: "請求を取得した後にほかの操作が取り消した",
      foundInvoice: invoice,
    },
  ])("[positive] 「$condition」とき、請求メッセージを書き換えずに取り消し済みであることを表示する", async ({ foundInvoice }) => {
    const dependencies = createDependencies();
    dependencies.selectViewerInvoice.mockResolvedValue(foundInvoice);
    dependencies.cancelInvoice.mockResolvedValue(false);

    const response = await press(
      createConfirmCancellationButtonHandler(dependencies),
    );

    expect(response).toEqual(cancelledUpdate);
    expect(dependencies.updateChannelMessage.mock.calls).toEqual([]);
  });

  it("[negative] アーカイブの解除に失敗したとき、エラーを記録して請求を取り消したことを表示する", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const error = createDiscordError(RESTJSONErrorCodes.MissingPermissions);
    const dependencies = createDependencies();
    dependencies.updateChannelMessage.mockRejectedValue(
      createDiscordError(RESTJSONErrorCodes.InvalidActionOnArchivedThread),
    );
    dependencies.unarchiveThread.mockRejectedValue(error);

    const response = await press(
      createConfirmCancellationButtonHandler(dependencies),
    );

    expect(response)
      .toEqual(createUpdate([createText("請求を取り消しました")]));
    expect(dependencies.updateChannelMessage.mock.calls)
      .toEqual([messageUpdate]);
    expect(consoleError.mock.calls).toEqual([[error]]);
  });

  it.each([
    {
      condition: "DiscordAPIError",
      error: createDiscordError(RESTJSONErrorCodes.UnknownMessage),
    },
    { condition: "DiscordAPIError以外", error: new TypeError("network") },
  ])("[negative] 請求メッセージの書き換えが「$condition」で失敗したとき、エラーを記録して請求を取り消したことを表示する", async ({ error }) => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const dependencies = createDependencies();
    dependencies.updateChannelMessage.mockRejectedValue(error);

    const response = await press(
      createConfirmCancellationButtonHandler(dependencies),
    );

    expect(response)
      .toEqual(createUpdate([createText("請求を取り消しました")]));
    expect(dependencies.updateChannelMessage.mock.calls)
      .toEqual([messageUpdate]);
    expect(dependencies.unarchiveThread.mock.calls).toEqual([]);
    expect(consoleError.mock.calls).toEqual([[error]]);
  });
});
