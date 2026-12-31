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
import type {
  ViewerInvoice,
  ViewerInvoiceTarget,
} from "../../db/viewer-invoices.ts";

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

const createTarget = (
  userId: string,
  state: ViewerInvoiceTarget["state"],
  paidMethodName: string | null = null,
): ViewerInvoiceTarget => ({
  userId,
  displayName: `名前${userId}`,
  state,
  paidMethodName,
});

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
  targets: [createTarget("201", "unpaid")],
  ...override,
});

const createdInvoice = createInvoice(1, {
  title: "忘年会の会費",
  description: "12月の忘年会の会費です",
  targets: [
    createTarget("201", "unpaid"),
    createTarget("202", "paid", "PayPay"),
    createTarget("203", "unpaid"),
    createTarget("204", "paid", "現金"),
    createTarget("205", "paid", "PayPay"),
    createTarget("206", "confirmed", "現金"),
    createTarget("207", "confirmed", "PayPay"),
  ],
});

const targetedInvoice = createInvoice(2, {
  creatorId: "101",
  title: "旅行のバス代",
  amount: 3000,
  groupName: "旅行",
  targets: [
    createTarget(viewerId, "unpaid"),
    createTarget("201", "paid", "現金"),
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
  const cancelButton = {
    type: ComponentType.Button,
    style: ButtonStyle.Danger,
    label: "請求を取り消す",
    custom_id: `invoice cancel:${createHexId(1)}`,
  };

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

  it("[positive] 自分が作った請求に支払い済みの人がいるとき、全員の支払い状況と「確認済みにする」「差し戻す」「請求を取り消す」ボタンを表示する", async () => {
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
      {
        type: ComponentType.ActionRow,
        components: [
          {
            type: ComponentType.Button,
            style: ButtonStyle.Primary,
            label: "確認済みにする",
            custom_id: `invoice confirm:${createHexId(1)}`,
          },
          {
            type: ComponentType.Button,
            style: ButtonStyle.Secondary,
            label: "差し戻す",
            custom_id: `invoice reject:${createHexId(1)}`,
          },
          cancelButton,
        ],
      },
    ]));
    expect(calls).toEqual([
      [env.DB, { id: createdInvoice.id, userId: viewerId }],
    ]);
  });

  it("[positive] 自分が作った請求に支払い済みの人がいないとき、「請求を取り消す」ボタンだけを表示する", async () => {
    const { response } = await select(createInvoice(1, {
      targets: [
        createTarget("201", "unpaid"),
        createTarget("202", "confirmed", "現金"),
      ],
    }));

    expect(response).toEqual(createResponse([
      {
        type: ComponentType.TextDisplay,
        content: [
          "タイトル：請求1",
          "金額：5,000円",
          "期日：2027-01-15",
          "グループ：忘年会",
          "",
          "未払い：<@201>",
          "確認済み（現金）：<@202>",
        ].join("\n"),
      },
      { type: ComponentType.ActionRow, components: [cancelButton] },
    ]));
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
        createTarget(viewerId, state, "現金"),
        createTarget("201", "unpaid"),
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
