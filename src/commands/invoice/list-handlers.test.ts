import type {
  APIApplicationCommandInteractionDataBasicOption,
  APIChatInputApplicationCommandInteraction,
  APIInteractionGuildMember,
  APIMessageComponentInteraction,
} from "discord-api-types/v10";
import type { ExecutionContext } from "hono";

import { env } from "cloudflare:workers";
import {
  ApplicationCommandOptionType,
  ApplicationCommandType,
  ButtonStyle,
  ChannelType,
  ComponentType,
  GuildMemberFlags,
  InteractionResponseType,
  InteractionType,
  Locale,
  MessageFlags,
  MessageType,
} from "discord-api-types/v10";
import { describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";

import type * as viewerInvoiceStore from "../../db/viewer-invoices.ts";
import type { ViewerInvoice } from "../../db/viewer-invoices.ts";

import { createListHandler, createViewSelectHandler } from "./list-handlers.ts";

type ViewerInvoiceStore = typeof viewerInvoiceStore;

const viewerId = "100";

const member: APIInteractionGuildMember = {
  user: {
    id: viewerId,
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

const executionCtx: ExecutionContext = {
  waitUntil: () => {},
  passThroughOnException: () => {},
  props: {},
};

const createHexId = (order: number): string => (
  `0199000a0b0c700d800e0f10${order.toString(16).padStart(8, "0")}`
);

const createInvoice = (
  order: number,
  override: Partial<ViewerInvoice> = {},
): ViewerInvoice => ({
  id: Uint8Array.fromHex(createHexId(order)),
  status: "active",
  guildId: "200",
  channelId: "300",
  messageId: `90${order}`,
  creatorId: viewerId,
  title: `請求${order}`,
  description: null,
  amount: 5000,
  dueDate: "2027-01-15",
  groupName: "忘年会",
  targets: [{ userId: "201", state: "unpaid", paidMethodName: null }],
  ...override,
});

const createdInvoice = createInvoice(1, {
  title: "忘年会の会費",
  description: "12月の忘年会の会費です",
  targets: [
    { userId: "201", state: "unpaid", paidMethodName: null },
    { userId: "202", state: "paid", paidMethodName: "PayPay" },
    { userId: "203", state: "unpaid", paidMethodName: null },
    { userId: "204", state: "paid", paidMethodName: "現金" },
    { userId: "205", state: "paid", paidMethodName: "PayPay" },
    { userId: "206", state: "confirmed", paidMethodName: "現金" },
    { userId: "207", state: "confirmed", paidMethodName: "PayPay" },
  ],
});

const targetedInvoice = createInvoice(2, {
  creatorId: "101",
  title: "旅行のバス代",
  amount: 3000,
  groupName: "旅行",
  targets: [
    { userId: viewerId, state: "unpaid", paidMethodName: null },
    { userId: "201", state: "paid", paidMethodName: "現金" },
  ],
});

const createListInteraction = (
  parameters: Record<string, string> | undefined,
): APIChatInputApplicationCommandInteraction => {
  const options = parameters === undefined
    ? undefined
    : Object.entries(parameters).map(
      ([name, value]): APIApplicationCommandInteractionDataBasicOption => ({
        type: ApplicationCommandOptionType.String,
        name,
        value,
      }),
    );

  return {
    ...invocation,
    type: InteractionType.ApplicationCommand,
    data: {
      id: "3",
      type: ApplicationCommandType.ChatInput,
      name: "invoice",
      options: [
        {
          type: ApplicationCommandOptionType.Subcommand,
          name: "list",
          ...(options === undefined ? {} : { options }),
        },
      ],
    },
  };
};

const createSelectInteraction = (
  values: string[],
): APIMessageComponentInteraction => ({
  ...invocation,
  type: InteractionType.MessageComponent,
  data: {
    component_type: ComponentType.StringSelect,
    custom_id: "invoice view",
    values,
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
});

const createResponse = (components: unknown[]) => ({
  type: InteractionResponseType.ChannelMessageWithSource,
  data: {
    components,
    flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
    allowed_mentions: { parse: [] },
  },
});

const createSelectRow = (options: unknown[]) => ({
  type: ComponentType.ActionRow,
  components: [
    {
      type: ComponentType.StringSelect,
      custom_id: "invoice view",
      placeholder: "請求を選択",
      options,
    },
  ],
});

const executeList = async (
  invoices: ViewerInvoice[],
  parameters?: Record<string, string>,
) => {
  const selectViewerInvoices = vi
    .fn<ViewerInvoiceStore["selectViewerInvoices"]>()
    .mockResolvedValue(invoices);

  const response = await createListHandler({ selectViewerInvoices })({
    interaction: createListInteraction(parameters),
    env,
    executionCtx,
  });

  return { response, calls: selectViewerInvoices.mock.calls };
};

const createItemText = (order: number, title: string): string => [
  `- ${title}`,
  "  - 金額：5,000円",
  "  - 期日：2027-01-15",
  "  - 未払い：<@201>",
  `  - 請求メッセージ：https://discord.com/channels/200/300/90${order}`,
].join("\n");

describe("createListHandler", () => {
  it("[positive] 自分が作った請求と自分宛ての請求があるとき、2つに分けて支払い状況と選択メニューを本人だけに表示する", async () => {
    const { response } = await executeList([targetedInvoice, createdInvoice]);

    expect(response).toEqual(createResponse([
      {
        type: ComponentType.TextDisplay,
        content: [
          "自分が作った請求",
          "- 忘年会の会費",
          "  - 金額：5,000円",
          "  - 期日：2027-01-15",
          "  - 未払い：<@201> <@203>",
          "  - 支払い済み（PayPay）：<@202> <@205>",
          "  - 支払い済み（現金）：<@204>",
          "  - 確認済み：2人",
          "  - 請求メッセージ：https://discord.com/channels/200/300/901",
          "",
          "自分宛ての請求",
          "- 旅行のバス代",
          "  - 金額：3,000円",
          "  - 期日：2027-01-15",
          "  - 請求者：<@101>",
          "  - 支払い状況：未払い",
          "  - 請求メッセージ：https://discord.com/channels/200/300/902",
        ].join("\n"),
      },
      createSelectRow([
        {
          label: "旅行のバス代",
          value: createHexId(2),
          description: "金額：3,000円・期日：2027-01-15",
        },
        {
          label: "忘年会の会費",
          value: createHexId(1),
          description: "金額：5,000円・期日：2027-01-15",
        },
      ]),
    ]));
  });

  it("[positive] 該当する請求が無いとき、請求が無いことを本人だけに表示する", async () => {
    const { response } = await executeList([]);

    expect(response).toEqual(createResponse([
      { type: ComponentType.TextDisplay, content: "該当する請求はありません" },
    ]));
  });

  it.each<{
    parameters: Record<string, string> | undefined;
    filter: Pick<
      Parameters<ViewerInvoiceStore["selectViewerInvoices"]>[1],
      "includesCompleted" | "roles" | "states"
    >;
  }>([
    {
      parameters: undefined,
      filter: {
        roles: ["creator", "target"],
        states: ["unpaid", "paid", "confirmed"],
        includesCompleted: false,
      },
    },
    {
      parameters: { role: "creator", state: "unconfirmed" },
      filter: {
        roles: ["creator"],
        states: ["unpaid", "paid"],
        includesCompleted: false,
      },
    },
    {
      parameters: { role: "target", state: "unpaid", completed: "exclude" },
      filter: {
        roles: ["target"],
        states: ["unpaid"],
        includesCompleted: false,
      },
    },
    {
      parameters: { state: "paid" },
      filter: {
        roles: ["creator", "target"],
        states: ["paid"],
        includesCompleted: false,
      },
    },
    {
      parameters: { state: "confirmed", completed: "include" },
      filter: {
        roles: ["creator", "target"],
        states: ["confirmed"],
        includesCompleted: true,
      },
    },
  ])("[positive] 引数が「$parameters」のとき、「$filter」の条件で26件まで取得する", async ({ parameters, filter }) => {
    const { calls } = await executeList([], parameters);

    expect(calls).toEqual([
      [env.DB, { guildId: "200", userId: viewerId, ...filter, limit: 26 }],
    ]);
  });

  it("[positive] 請求が26件あるとき、新しい25件だけを表示することを知らせる", async () => {
    const orders = Array.from({ length: 26 }, (_, index) => 26 - index);
    const listedOrders = orders.slice(0, 25);

    const { response } = await executeList(
      orders.map((order) => createInvoice(order)),
    );

    expect(response).toEqual(createResponse([
      {
        type: ComponentType.TextDisplay,
        content: [
          "請求が多いため、新しい順に25件だけを表示しています",
          "",
          "自分が作った請求",
          ...listedOrders.map(
            (order) => createItemText(order, `請求${order}`),
          ),
        ].join("\n"),
      },
      createSelectRow(listedOrders.map((order) => ({
        label: `請求${order}`,
        value: createHexId(order),
        description: "金額：5,000円・期日：2027-01-15",
      }))),
    ]));
  });

  it.each([
    // NOTE: 一覧の本文が4000字ちょうどになるタイトルの字数と、1字超える字数
    { titleLength: 1893, listedCount: 2 },
    { titleLength: 1894, listedCount: 1 },
  ])("[positive] 2件の請求のタイトルが「$titleLength」字と1893字のとき、4000字に収まる「$listedCount」件を表示する", async ({ titleLength, listedCount }) => {
    const titles = ["あ".repeat(1893), "あ".repeat(titleLength)];
    const invoices = titles.map(
      (title, index) => createInvoice(2 - index, { title }),
    );
    const items = titles.map(
      (title, index) => createItemText(2 - index, title),
    );

    const { response } = await executeList(invoices);

    expect(response).toEqual(createResponse([
      {
        type: ComponentType.TextDisplay,
        content: [
          ...(listedCount < 2
            ? ["請求が多いため、新しい順に1件だけを表示しています", ""]
            : []),
          "自分が作った請求",
          ...items.slice(0, listedCount),
        ].join("\n"),
      },
      createSelectRow([2, 1].slice(0, listedCount).map((order) => ({
        label: `${"あ".repeat(99)}…`,
        value: createHexId(order),
        description: "金額：5,000円・期日：2027-01-15",
      }))),
    ]));
  });

  it.each([
    { title: "あ".repeat(100), label: "あ".repeat(100) },
    { title: "あ".repeat(101), label: `${"あ".repeat(99)}…` },
    { title: "𠮷".repeat(51), label: `${"𠮷".repeat(49)}…` },
  ])("[positive] タイトルが「$title」のとき、選択肢の名前が100字以下の「$label」になる", async ({ title, label }) => {
    const { response } = await executeList([createInvoice(1, { title })]);

    expect(response).toEqual(createResponse([
      {
        type: ComponentType.TextDisplay,
        content: `自分が作った請求\n${createItemText(1, title)}`,
      },
      createSelectRow([
        {
          label,
          value: createHexId(1),
          description: "金額：5,000円・期日：2027-01-15",
        },
      ]),
    ]));
  });

  it("[negative] 引数の値が選択肢に無いとき、ZodErrorになる", async () => {
    const result = executeList([], { role: "admin" });

    await expect(result).rejects.toBeInstanceOf(ZodError);
  });
});

describe("createViewSelectHandler", () => {
  const select = async (
    invoice: ViewerInvoice | undefined,
    values: string[] = [createHexId(1)],
  ) => {
    const selectViewerInvoice = vi
      .fn<ViewerInvoiceStore["selectViewerInvoice"]>()
      .mockResolvedValue(invoice);

    const response = await createViewSelectHandler({ selectViewerInvoice })({
      interaction: createSelectInteraction(values),
      env,
      executionCtx,
      argument: undefined,
    });

    return { response, calls: selectViewerInvoice.mock.calls };
  };

  it("[positive] 自分が作った請求を選んだとき、内容と全員の支払い状況を本人だけに表示する", async () => {
    const { response, calls } = await select(createdInvoice);

    expect(response).toEqual(createResponse([
      {
        type: ComponentType.TextDisplay,
        content: [
          "タイトル：忘年会の会費",
          "説明：12月の忘年会の会費です",
          "金額：5,000円",
          "期日：2027-01-15",
          "グループ：忘年会",
          "",
          "未払い：<@201> <@203>",
          "支払い済み（PayPay）：<@202> <@205>",
          "支払い済み（現金）：<@204>",
          "確認済み（現金）：<@206>",
          "確認済み（PayPay）：<@207>",
        ].join("\n"),
      },
    ]));
    expect(calls).toEqual([
      [env.DB, { id: createdInvoice.id, userId: viewerId }],
    ]);
  });

  it("[positive] 自分宛ての未払いの請求を選んだとき、自分の支払い状況と「支払いを報告」ボタンを表示する", async () => {
    const { response } = await select(targetedInvoice);

    expect(response).toEqual(createResponse([
      {
        type: ComponentType.TextDisplay,
        content: [
          "タイトル：旅行のバス代",
          "金額：3,000円",
          "期日：2027-01-15",
          "グループ：旅行",
          "",
          "請求者：<@101>",
          "支払い状況：未払い",
        ].join("\n"),
      },
      {
        type: ComponentType.ActionRow,
        components: [
          {
            type: ComponentType.Button,
            style: ButtonStyle.Primary,
            label: "支払いを報告",
            custom_id: `invoice report:${createHexId(2)}`,
          },
        ],
      },
    ]));
  });

  it.each([
    { state: "paid", text: "支払い済み（現金）" },
    { state: "confirmed", text: "確認済み（現金）" },
  ] as const)("[positive] 自分宛ての請求の状況が「$state」のとき、ボタンを付けずに「$text」と表示する", async ({ state, text }) => {
    const { response } = await select({
      ...targetedInvoice,
      targets: [
        { userId: viewerId, state, paidMethodName: "現金" },
        { userId: "201", state: "unpaid", paidMethodName: null },
      ],
    });

    expect(response).toEqual(createResponse([
      {
        type: ComponentType.TextDisplay,
        content: [
          "タイトル：旅行のバス代",
          "金額：3,000円",
          "期日：2027-01-15",
          "グループ：旅行",
          "",
          "請求者：<@101>",
          `支払い状況：${text}`,
        ].join("\n"),
      },
    ]));
  });

  it("[negative] 選んだ請求が見つからないとき、本人だけに表示するメッセージを返す", async () => {
    const { response } = await select(undefined);

    expect(response).toEqual({
      type: InteractionResponseType.ChannelMessageWithSource,
      data: {
        content: expect.any(String),
        flags: MessageFlags.Ephemeral,
        allowed_mentions: { parse: [] },
      },
    });
  });

  it.each([
    { values: [] },
    { values: ["0199"] },
    { values: [createHexId(1), createHexId(2)] },
  ])("[negative] 選ばれた値が「$values」のとき、ZodErrorになる", async ({ values }) => {
    const result = select(createdInvoice, values);

    await expect(result).rejects.toBeInstanceOf(ZodError);
  });
});
