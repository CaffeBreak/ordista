import type {
  APIChatInputApplicationCommandInteraction,
  APIInteractionGuildMember,
  APIMessageComponentInteraction,
  APIModalSubmitInteraction,
} from "discord-api-types/v10";
import type { ExecutionContext } from "hono";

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
  PermissionFlagsBits,
  RESTJSONErrorCodes,
} from "discord-api-types/v10";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";

import type * as invoiceStore from "../../db/invoices.ts";
import type * as paymentMethodStore from "../../db/payment-methods.ts";
import type * as discordMessages from "../../discord/messages.ts";
import type * as discordThreads from "../../discord/threads.ts";

import {
  createContinueButtonHandler,
  createSelectionModalHandler,
} from "./selection-handlers.ts";

type InvoiceStore = typeof invoiceStore;
type PaymentMethodStore = typeof paymentMethodStore;
type DiscordMessages = typeof discordMessages;
type DiscordThreads = typeof discordThreads;

const testEnv: Env = {
  ...env,
  DISCORD_TOKEN: "bot-token",
  DISCORD_APPLICATION_ID: "2",
};

const hexId = "0199000a0b0c700d800e0f10abcdef00";

const id = Uint8Array.fromHex(hexId);

const draft: NonNullable<
  Awaited<ReturnType<InvoiceStore["selectDraftInvoice"]>>
> = {
  id,
  status: "draft",
  guildId: "200",
  channelId: "300",
  messageId: null,
  creatorId: "100",
  title: "忘年会の会費",
  description: "12月の忘年会の会費です",
  amount: 5000,
  dueDate: "2027-01-15",
  groupName: null,
};

const member: APIInteractionGuildMember = {
  user: {
    id: "100",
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

const invocation: Omit<
  APIChatInputApplicationCommandInteraction,
  "data" | "type"
> = {
  id: "1",
  application_id: "2",
  token: "interaction-token",
  version: 1,
  app_permissions: "0",
  entitlements: [],
  authorizing_integration_owners: {},
  attachment_size_limit: 0,
  locale: Locale.Japanese,
  channel: { id: "300", type: ChannelType.GuildText, name: "雑談" },
  channel_id: "300",
  guild_id: "200",
  member,
};

const buttonInteraction: APIMessageComponentInteraction = {
  ...invocation,
  type: InteractionType.MessageComponent,
  data: {
    component_type: ComponentType.Button,
    custom_id: `invoice create continue:${hexId}`,
  },
  message: {
    id: "5",
    channel_id: "300",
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

// NOTE: 表示名がニックネーム・グローバル名・ユーザー名になる3人
const selectedUsers = [
  { id: "201", username: "sato", globalName: "佐藤", nick: "さとう" },
  { id: "202", username: "suzuki", globalName: "鈴木", nick: null },
  { id: "203", username: "tanaka", globalName: null, nick: null },
];

const resolvedUsers = [
  ...selectedUsers,
  { id: "100", username: "user", globalName: null, nick: null },
];

const createModalInteraction = (
  { groupNames, userIds = ["201", "202", "203"] }: {
    groupNames?: string[];
    userIds?: string[];
  } = {},
): APIModalSubmitInteraction => ({
  ...invocation,
  type: InteractionType.ModalSubmit,
  data: {
    custom_id: `invoice create continue:${hexId}`,
    components: [
      {
        type: ComponentType.Label,
        id: 1,
        component: {
          type: ComponentType.UserSelect,
          id: 2,
          custom_id: "targets",
          values: userIds,
        },
      },
      {
        type: ComponentType.Label,
        id: 3,
        component: {
          type: ComponentType.StringSelect,
          id: 4,
          custom_id: "payment-methods",
          values: ["銀行振込", "現金"],
        },
      },
      ...(groupNames === undefined
        ? []
        : [{
          type: ComponentType.Label,
          id: 5,
          component: {
            type: ComponentType.StringSelect,
            id: 6,
            custom_id: "group",
            values: groupNames,
          },
        } as const]),
    ],
    resolved: {
      users: Object.fromEntries(resolvedUsers.map((user) => [user.id, {
        id: user.id,
        username: user.username,
        global_name: user.globalName,
        discriminator: "0",
        avatar: null,
      }])),
      members: Object.fromEntries(resolvedUsers.map((user) => [user.id, {
        nick: user.nick,
        roles: [],
        joined_at: "2026-12-30T00:00:00.000000+00:00",
        flags: GuildMemberFlags.None,
        permissions: String(PermissionFlagsBits.ViewChannel),
      }])),
    },
  },
});

const createPrivateThreadInteraction = (): APIModalSubmitInteraction => ({
  ...createModalInteraction(),
  channel: { id: "300", type: ChannelType.PrivateThread, name: "雑談" },
});

const createMessageText = (groupName: string): string => [
  "<@201> <@202> <@203>",
  "",
  "タイトル：忘年会の会費",
  "説明：12月の忘年会の会費です",
  "金額：5,000円",
  "期日：2027-01-15",
  "請求者：<@100>",
  `グループ：${groupName}`,
  "支払い方法：銀行振込 / 現金",
].join("\n");

const createStatus = (content: string) => ({
  components: [{ type: ComponentType.TextDisplay, content }],
  flags: MessageFlags.IsComponentsV2,
  allowed_mentions: { parse: [] },
});

const createDiscordError = (
  code: number,
  status: number,
) => new DiscordAPIError(
  { code, message: "error" },
  code,
  status,
  "POST",
  "https://discord.com/api/v10/channels/300/messages",
  { body: undefined, files: undefined },
);

const createDependencies = () => ({
  selectDraftInvoice: vi.fn<InvoiceStore["selectDraftInvoice"]>()
    .mockResolvedValue(draft),
  selectGroupNames: vi.fn<InvoiceStore["selectGroupNames"]>()
    .mockResolvedValue(["2026忘年会", "旅行"]),
  selectPaymentMethodNames: vi
    .fn<PaymentMethodStore["selectPaymentMethodNames"]>()
    .mockResolvedValue(["現金", "銀行振込"]),
  getThreadMemberIds: vi.fn<DiscordThreads["getThreadMemberIds"]>()
    .mockResolvedValue(new Set(["100", "201", "202", "203"])),
  activateInvoice: vi.fn<InvoiceStore["activateInvoice"]>()
    .mockResolvedValue(undefined),
  selectInvoiceStatus: vi.fn<InvoiceStore["selectInvoiceStatus"]>()
    .mockResolvedValue("draft"),
  createChannelMessage: vi.fn<DiscordMessages["createChannelMessage"]>()
    .mockResolvedValue({ id: "900" }),
  deleteChannelMessage: vi.fn<DiscordMessages["deleteChannelMessage"]>()
    .mockResolvedValue(undefined),
  updateOriginalResponse: vi.fn<DiscordMessages["updateOriginalResponse"]>()
    .mockResolvedValue(undefined),
});

const createExecutionContext = () => {
  const promises: Promise<unknown>[] = [];
  const executionCtx: ExecutionContext = {
    waitUntil: (promise) => {
      promises.push(promise);
    },
    passThroughOnException: () => {},
    props: {},
  };

  return { executionCtx, promises };
};

const pressContinue = async (
  dependencies: ReturnType<typeof createDependencies>,
  argument: string | undefined = hexId,
) => createContinueButtonHandler(dependencies)({
  interaction: buttonInteraction,
  env: testEnv,
  executionCtx: createExecutionContext().executionCtx,
  argument,
});

const submit = async (
  dependencies: ReturnType<typeof createDependencies>,
  interaction: APIModalSubmitInteraction,
) => {
  const { executionCtx, promises } = createExecutionContext();

  const response = await createSelectionModalHandler(dependencies)({
    interaction,
    env: testEnv,
    executionCtx,
    argument: hexId,
  });
  await Promise.all(promises);

  return response;
};

const ephemeralResponse = {
  type: InteractionResponseType.ChannelMessageWithSource,
  data: {
    content: expect.any(String),
    flags: MessageFlags.Ephemeral,
    allowed_mentions: { parse: [] },
  },
};

const statusCall = (content: string) => [
  { applicationId: "2", interactionToken: "interaction-token" },
  createStatus(content),
];

const retryText = "請求を作成できませんでした。/invoice createを実行して、最初から入力してください";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("createContinueButtonHandler", () => {
  const userSelectLabel = {
    type: ComponentType.Label,
    label: "請求先",
    description: "この場所を閲覧できる人だけを指定できます",
    component: {
      type: ComponentType.UserSelect,
      custom_id: "targets",
      required: true,
      min_values: 1,
      max_values: 25,
    },
  };

  const paymentMethodLabel = {
    type: ComponentType.Label,
    label: "支払い方法",
    component: {
      type: ComponentType.StringSelect,
      custom_id: "payment-methods",
      required: true,
      min_values: 1,
      max_values: 2,
      options: [
        { label: "現金", value: "現金" },
        { label: "銀行振込", value: "銀行振込" },
      ],
    },
  };

  const groupLabel = {
    type: ComponentType.Label,
    label: "グループ",
    description: "選択しない場合はチャンネル名がグループになります",
    component: {
      type: ComponentType.StringSelect,
      custom_id: "group",
      required: false,
      min_values: 0,
      max_values: 1,
      options: [
        { label: "2026忘年会", value: "2026忘年会" },
        { label: "旅行", value: "旅行" },
      ],
    },
  };

  it.each([
    {
      condition: "グループの名前がある",
      groupNames: ["2026忘年会", "旅行"],
      components: [userSelectLabel, paymentMethodLabel, groupLabel],
    },
    {
      condition: "グループの名前が0件",
      groupNames: [],
      components: [userSelectLabel, paymentMethodLabel],
    },
  ])("[positive] 「$condition」とき、2枚目のモーダルを返す", async ({ groupNames, components }) => {
    const dependencies = createDependencies();
    dependencies.selectGroupNames.mockResolvedValue(groupNames);

    const response = await pressContinue(dependencies);

    expect(response).toEqual({
      type: InteractionResponseType.Modal,
      data: {
        custom_id: `invoice create continue:${hexId}`,
        title: "請求先と支払い方法を入力",
        components,
      },
    });
    expect(dependencies.selectDraftInvoice.mock.calls)
      .toEqual([[testEnv.DB, id]]);
    expect(dependencies.selectPaymentMethodNames.mock.calls)
      .toEqual([[testEnv.DB, { guildId: "200", userId: "100" }]]);
    expect(dependencies.selectGroupNames.mock.calls)
      .toEqual([[testEnv.DB, "200"]]);
  });

  it("[positive] プライベートスレッドで押したとき、請求先の説明がスレッドの参加者についての文になる", async () => {
    const handler = createContinueButtonHandler(createDependencies());

    const response = await handler({
      interaction: {
        ...buttonInteraction,
        channel: { id: "300", type: ChannelType.PrivateThread, name: "雑談" },
      },
      env: testEnv,
      executionCtx: createExecutionContext().executionCtx,
      argument: hexId,
    });

    expect(response).toEqual({
      type: InteractionResponseType.Modal,
      data: {
        custom_id: `invoice create continue:${hexId}`,
        title: "請求先と支払い方法を入力",
        components: [
          {
            ...userSelectLabel,
            description: "このスレッドの参加者だけを指定できます",
          },
          paymentMethodLabel,
          groupLabel,
        ],
      },
    });
  });

  it.each([
    { condition: "入力中の請求が無い", invoice: undefined, names: ["現金"] },
    { condition: "自分の支払い方法が0件", invoice: draft, names: [] },
  ])("[negative] 「$condition」とき、本人だけに表示するメッセージを返す", async ({ invoice, names }) => {
    const dependencies = createDependencies();
    dependencies.selectDraftInvoice.mockResolvedValue(invoice);
    dependencies.selectPaymentMethodNames.mockResolvedValue(names);

    const response = await pressContinue(dependencies);

    expect(response).toEqual(ephemeralResponse);
  });

  it.each(["", "0199", `${hexId}00`, "z".repeat(32)])("[negative] 引数が「%s」のとき、ZodErrorになる", async (argument) => {
    const response = pressContinue(createDependencies(), argument);

    await expect(response).rejects.toThrow(ZodError);
  });
});

describe("createSelectionModalHandler", () => {
  it.each([
    { condition: "グループを選んだ", groupNames: ["旅行"], groupName: "旅行" },
    { condition: "グループを選ばない", groupNames: [], groupName: "雑談" },
    {
      condition: "グループの入力欄が無い",
      groupNames: undefined,
      groupName: "雑談",
    },
  ])("[positive] 「$condition」とき、請求を投稿して有効にし、元のメッセージを更新する", async ({ groupNames, groupName }) => {
    const dependencies = createDependencies();

    const response = await submit(
      dependencies,
      createModalInteraction({ groupNames }),
    );

    expect(response).toEqual({
      type: InteractionResponseType.UpdateMessage,
      data: createStatus("請求を作成しています"),
    });
    expect(dependencies.selectDraftInvoice.mock.calls)
      .toEqual([[testEnv.DB, id]]);
    expect(dependencies.createChannelMessage.mock.calls).toEqual([
      ["bot-token", {
        channelId: "300",
        message: {
          content: createMessageText(groupName),
          components: [
            {
              type: ComponentType.ActionRow,
              components: [
                {
                  type: ComponentType.Button,
                  style: ButtonStyle.Primary,
                  label: "支払いを報告",
                  custom_id: `invoice report:${hexId}`,
                },
              ],
            },
          ],
          allowed_mentions: { parse: [], users: ["201", "202", "203"] },
          nonce: "AZkACgsMcA2ADg8Qq83vAA",
          enforce_nonce: true,
        },
      }],
    ]);
    expect(dependencies.activateInvoice.mock.calls).toEqual([
      [testEnv.DB, {
        id,
        messageId: "900",
        groupName,
        paymentMethodNames: ["銀行振込", "現金"],
        targets: [
          { userId: "201", displayName: "さとう" },
          { userId: "202", displayName: "鈴木" },
          { userId: "203", displayName: "tanaka" },
        ],
      }],
    ]);
    expect(dependencies.getThreadMemberIds.mock.calls).toEqual([]);
    expect(dependencies.deleteChannelMessage.mock.calls).toEqual([]);
    expect(dependencies.updateOriginalResponse.mock.calls)
      .toEqual([statusCall("請求を作成しました")]);
  });

  it("[positive] プライベートスレッドで全員が参加者のとき、請求を投稿して有効にする", async () => {
    const dependencies = createDependencies();

    const response = await submit(
      dependencies,
      createPrivateThreadInteraction(),
    );

    expect(response).toEqual({
      type: InteractionResponseType.UpdateMessage,
      data: createStatus("請求を作成しています"),
    });
    expect(dependencies.getThreadMemberIds.mock.calls)
      .toEqual([["bot-token", "300"]]);
    expect(dependencies.updateOriginalResponse.mock.calls)
      .toEqual([statusCall("請求を作成しました")]);
  });

  it("[negative] プライベートスレッドで参加者でない人を選んだとき、請求を投稿せずに本人だけに表示するメッセージを返す", async () => {
    const dependencies = createDependencies();
    dependencies.getThreadMemberIds
      .mockResolvedValue(new Set(["100", "201", "202"]));

    const response = await submit(
      dependencies,
      createPrivateThreadInteraction(),
    );

    expect(response).toEqual(ephemeralResponse);
    expect(dependencies.createChannelMessage.mock.calls).toEqual([]);
  });

  it.each([
    RESTJSONErrorCodes.MissingAccess,
    RESTJSONErrorCodes.MissingPermissions,
  ])("[negative] 参加者の取得がエラーコード「%s」で失敗したとき、エラーを記録して請求を投稿せずに本人だけに表示するメッセージを返す", async (code) => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const error = createDiscordError(code, 403);
    const dependencies = createDependencies();
    dependencies.getThreadMemberIds.mockRejectedValue(error);

    const response = await submit(
      dependencies,
      createPrivateThreadInteraction(),
    );

    expect(response).toEqual(ephemeralResponse);
    expect(dependencies.createChannelMessage.mock.calls).toEqual([]);
    expect(consoleError.mock.calls).toEqual([[error]]);
  });

  it("[negative] 参加者の取得がほかのエラーで失敗したとき、同じエラーになる", async () => {
    const error = createDiscordError(RESTJSONErrorCodes.UnknownChannel, 404);
    const dependencies = createDependencies();
    dependencies.getThreadMemberIds.mockRejectedValue(error);

    const response = submit(dependencies, createPrivateThreadInteraction());

    await expect(response).rejects.toBe(error);
  });

  it.each([
    RESTJSONErrorCodes.MissingAccess,
    RESTJSONErrorCodes.MissingPermissions,
  ])("[negative] 投稿がエラーコード「%s」で失敗したとき、請求を有効にせずに権限の理由を表示する", async (code) => {
    const dependencies = createDependencies();
    dependencies.createChannelMessage
      .mockRejectedValue(createDiscordError(code, 403));

    await submit(dependencies, createModalInteraction());

    expect(dependencies.activateInvoice.mock.calls).toEqual([]);
    expect(dependencies.updateOriginalResponse.mock.calls).toEqual([
      statusCall("請求を作成できませんでした。botにこの場所を閲覧してメッセージを送信する権限がありません"),
    ]);
  });

  it.each([
    {
      condition: "ほかのエラーコード",
      error: createDiscordError(RESTJSONErrorCodes.UnknownChannel, 404),
    },
    { condition: "DiscordAPIError以外", error: new TypeError("network") },
  ])("[negative] 投稿が「$condition」で失敗したとき、請求を有効にせずにエラーを記録して入力し直しを表示する", async ({ error }) => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const dependencies = createDependencies();
    dependencies.createChannelMessage.mockRejectedValue(error);

    await submit(dependencies, createModalInteraction());

    expect(dependencies.activateInvoice.mock.calls).toEqual([]);
    expect(dependencies.updateOriginalResponse.mock.calls)
      .toEqual([statusCall(retryText)]);
    expect(consoleError.mock.calls).toEqual([[error]]);
  });

  it("[negative] 有効化が例外になり請求が入力中のままのとき、投稿したメッセージを削除して入力し直しを表示する", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const error = new Error("D1");
    const dependencies = createDependencies();
    dependencies.activateInvoice.mockRejectedValue(error);

    await submit(dependencies, createModalInteraction());

    expect(dependencies.selectInvoiceStatus.mock.calls)
      .toEqual([[testEnv.DB, id]]);
    expect(dependencies.deleteChannelMessage.mock.calls)
      .toEqual([["bot-token", { channelId: "300", messageId: "900" }]]);
    expect(dependencies.updateOriginalResponse.mock.calls)
      .toEqual([statusCall(retryText)]);
    expect(consoleError.mock.calls).toEqual([[error]]);
  });

  it("[negative] 有効化が例外になり請求が有効になっているとき、メッセージを残して作成の完了を表示する", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const error = new Error("D1");
    const dependencies = createDependencies();
    dependencies.activateInvoice.mockRejectedValue(error);
    dependencies.selectInvoiceStatus.mockResolvedValue("active");

    await submit(dependencies, createModalInteraction());

    expect(dependencies.deleteChannelMessage.mock.calls).toEqual([]);
    expect(dependencies.updateOriginalResponse.mock.calls)
      .toEqual([statusCall("請求を作成しました")]);
    expect(consoleError.mock.calls).toEqual([[error]]);
  });

  it("[negative] 有効化と請求の状態の取得が例外になるとき、メッセージを残して結果が不明なことを表示する", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const activationError = new Error("D1");
    const statusError = new Error("status");
    const dependencies = createDependencies();
    dependencies.activateInvoice.mockRejectedValue(activationError);
    dependencies.selectInvoiceStatus.mockRejectedValue(statusError);

    await submit(dependencies, createModalInteraction());

    expect(dependencies.deleteChannelMessage.mock.calls).toEqual([]);
    expect(dependencies.updateOriginalResponse.mock.calls)
      .toEqual([statusCall("請求を作成できたかを確認できませんでした")]);
    expect(consoleError.mock.calls)
      .toEqual([[activationError], [statusError]]);
  });

  it("[negative] 有効化とメッセージの削除が失敗するとき、両方のエラーを記録して入力し直しを表示する", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const activationError = new Error("D1");
    const deletionError = new Error("delete");
    const dependencies = createDependencies();
    dependencies.activateInvoice.mockRejectedValue(activationError);
    dependencies.deleteChannelMessage.mockRejectedValue(deletionError);

    await submit(dependencies, createModalInteraction());

    expect(dependencies.updateOriginalResponse.mock.calls)
      .toEqual([statusCall(retryText)]);
    expect(consoleError.mock.calls)
      .toEqual([[activationError], [deletionError]]);
  });

  it.each([
    { condition: "入力中の請求が無い", invoice: undefined, userIds: ["201"] },
    { condition: "請求先が合わない", invoice: draft, userIds: ["100"] },
  ])("[negative] 「$condition」とき、請求を投稿せずに本人だけに表示するメッセージを返す", async ({ invoice, userIds }) => {
    const dependencies = createDependencies();
    dependencies.selectDraftInvoice.mockResolvedValue(invoice);

    const response = await submit(
      dependencies,
      createModalInteraction({ userIds }),
    );

    expect(response).toEqual(ephemeralResponse);
    expect(dependencies.createChannelMessage.mock.calls).toEqual([]);
    expect(dependencies.activateInvoice.mock.calls).toEqual([]);
  });

  it("[negative] 選ばれた人がresolved.usersに無いとき、ZodErrorになる", async () => {
    const response = submit(
      createDependencies(),
      createModalInteraction({ userIds: ["999"] }),
    );

    await expect(response).rejects.toThrow(ZodError);
  });
});
