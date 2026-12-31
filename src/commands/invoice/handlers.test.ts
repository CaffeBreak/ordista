import type {
  APIChatInputApplicationCommandInteraction,
  APIInteractionGuildMember,
  APIModalSubmitInteraction,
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
  TextInputStyle,
} from "discord-api-types/v10";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";

import type * as invoiceStore from "../../db/invoices.ts";
import type * as paymentMethodStore from "../../db/payment-methods.ts";

import { createDraftModalHandler, createShowModalHandler } from "./handlers.ts";

type InvoiceStore = typeof invoiceStore;
type PaymentMethodStore = typeof paymentMethodStore;

const executionCtx: ExecutionContext = {
  waitUntil: () => {},
  passThroughOnException: () => {},
  props: {},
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
  token: "token",
  version: 1,
  app_permissions: "0",
  entitlements: [],
  authorizing_integration_owners: {},
  attachment_size_limit: 0,
  locale: Locale.Japanese,
  channel: { id: "300", type: ChannelType.GuildText },
  channel_id: "301",
  guild_id: "200",
  member,
};

const commandInteraction: APIChatInputApplicationCommandInteraction = {
  ...invocation,
  type: InteractionType.ApplicationCommand,
  data: {
    id: "4",
    type: ApplicationCommandType.ChatInput,
    name: "invoice",
    options: [
      { type: ApplicationCommandOptionType.Subcommand, name: "create" },
    ],
  },
};

const createModalInteraction = (
  values: Record<string, string>,
): APIModalSubmitInteraction => ({
  ...invocation,
  type: InteractionType.ModalSubmit,
  data: {
    custom_id: "invoice create",
    components: Object.entries(values).map(([customId, value], index) => ({
      type: ComponentType.Label,
      id: (index * 2) + 1,
      component: {
        type: ComponentType.TextInput,
        id: (index * 2) + 2,
        custom_id: customId,
        value,
      },
    })),
  },
});

const values = {
  title: " 忘年会の会費 ",
  description: "12月の忘年会の会費です",
  amount: " 5000 ",
  "due-date": "2027/1/15",
};

// NOTE: 16進文字列で「0199」から始まるUUIDバージョン7のID
const id = new Uint8Array([
  0x01, 0x99, 0x00, 0x0A, 0x0B, 0x0C, 0x70, 0x0D,
  0x80, 0x0E, 0x0F, 0x10, 0xAB, 0xCD, 0xEF, 0x00,
]);

const createStore = () => ({
  insertDraftInvoice: vi.fn<InvoiceStore["insertDraftInvoice"]>()
    .mockResolvedValue(id),
});

const createPaymentMethodStore = (names: string[]) => ({
  selectPaymentMethodNames: vi
    .fn<PaymentMethodStore["selectPaymentMethodNames"]>()
    .mockResolvedValue(names),
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime("2026-12-31T03:00:00Z");
});

afterEach(() => {
  vi.useRealTimers();
});

describe("createShowModalHandler", () => {
  it("[positive] 自分の支払い方法がある人がコマンドを実行したとき、入力欄が4つのモーダルを返す", async () => {
    const store = createPaymentMethodStore(["現金"]);
    const handler = createShowModalHandler(store);

    const response = await handler({
      interaction: commandInteraction,
      env,
      executionCtx,
    });

    expect(response).toEqual({
      type: InteractionResponseType.Modal,
      data: {
        custom_id: "invoice create",
        title: "請求を作成",
        components: [
          {
            type: ComponentType.Label,
            label: "タイトル",
            component: {
              type: ComponentType.TextInput,
              custom_id: "title",
              style: TextInputStyle.Short,
              required: true,
              max_length: 2000,
            },
          },
          {
            type: ComponentType.Label,
            label: "説明",
            component: {
              type: ComponentType.TextInput,
              custom_id: "description",
              style: TextInputStyle.Paragraph,
              required: false,
              max_length: 2000,
            },
          },
          {
            type: ComponentType.Label,
            label: "金額（円）",
            component: {
              type: ComponentType.TextInput,
              custom_id: "amount",
              style: TextInputStyle.Short,
              required: true,
              max_length: 16,
              placeholder: "5000",
            },
          },
          {
            type: ComponentType.Label,
            label: "期日",
            component: {
              type: ComponentType.TextInput,
              custom_id: "due-date",
              style: TextInputStyle.Short,
              required: true,
              min_length: 8,
              max_length: 10,
              placeholder: "YYYY-MM-DD",
            },
          },
        ],
      },
    });
    expect(store.selectPaymentMethodNames.mock.calls).toEqual([
      [env.DB, { guildId: "200", userId: "100" }],
    ]);
  });

  it.each<{
    condition: string;
    interaction: APIChatInputApplicationCommandInteraction;
    names: string[];
  }>([
    {
      condition: "実行した場所がプライベートスレッド",
      interaction: {
        ...commandInteraction,
        channel: { id: "300", type: ChannelType.PrivateThread },
      },
      names: ["現金"],
    },
    {
      condition: "自分の支払い方法が0件",
      interaction: commandInteraction,
      names: [],
    },
  ])("[negative] 「$condition」とき、モーダルを開かずに本人だけに表示するメッセージを返す", async ({ interaction, names }) => {
    const handler = createShowModalHandler(createPaymentMethodStore(names));

    const response = await handler({ interaction, env, executionCtx });

    expect(response).toEqual({
      type: InteractionResponseType.ChannelMessageWithSource,
      data: {
        content: expect.any(String),
        flags: MessageFlags.Ephemeral,
        allowed_mentions: { parse: [] },
      },
    });
  });
});

describe("createDraftModalHandler", () => {
  it.each([
    {
      condition: "説明がある",
      description: "12月の忘年会の会費です",
      savedDescription: "12月の忘年会の会費です",
      text: "「続ける」を押して請求先と支払い方法を入力してください。\n\nタイトル：忘年会の会費\n説明：12月の忘年会の会費です\n金額：5,000円\n期日：2027-01-15",
    },
    {
      condition: "説明が空",
      description: "",
      savedDescription: null,
      text: "「続ける」を押して請求先と支払い方法を入力してください。\n\nタイトル：忘年会の会費\n金額：5,000円\n期日：2027-01-15",
    },
  ])("[positive] 入力がすべて合い「$condition」とき、請求を保存して「続ける」ボタンを返す", async ({ description, savedDescription, text }) => {
    const store = createStore();
    const handler = createDraftModalHandler(store);

    const response = await handler({
      interaction: createModalInteraction({ ...values, description }),
      env,
      executionCtx,
      argument: undefined,
    });

    expect(response).toEqual({
      type: InteractionResponseType.ChannelMessageWithSource,
      data: {
        components: [
          { type: ComponentType.TextDisplay, content: text },
          {
            type: ComponentType.ActionRow,
            components: [
              {
                type: ComponentType.Button,
                style: ButtonStyle.Primary,
                label: "続ける",
                custom_id: "invoice create continue:0199000a0b0c700d800e0f10abcdef00",
              },
            ],
          },
        ],
        flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
        allowed_mentions: { parse: [] },
      },
    });
    expect(store.insertDraftInvoice.mock.calls).toEqual([
      [env.DB, {
        guildId: "200",
        channelId: "300",
        creatorId: "100",
        title: "忘年会の会費",
        description: savedDescription,
        amount: 5000,
        dueDate: "2027-01-15",
      }],
    ]);
  });

  it("[negative] 入力が合わないとき、請求を保存せずに本人だけに表示するメッセージを返す", async () => {
    const store = createStore();
    const handler = createDraftModalHandler(store);

    const response = await handler({
      interaction: createModalInteraction({ ...values, amount: "0" }),
      env,
      executionCtx,
      argument: undefined,
    });

    expect(response).toEqual({
      type: InteractionResponseType.ChannelMessageWithSource,
      data: {
        content: expect.any(String),
        flags: MessageFlags.Ephemeral,
        allowed_mentions: { parse: [] },
      },
    });
    expect(store.insertDraftInvoice.mock.calls).toEqual([]);
  });

  it.each<{
    condition: string;
    interaction: APIModalSubmitInteraction;
  }>([
    {
      condition: "入力欄の並びが異なる",
      interaction: createModalInteraction({
        description: "",
        title: "会費",
        amount: "5000",
        "due-date": "2027-01-15",
      }),
    },
    {
      condition: "入力欄が足りない",
      interaction: createModalInteraction({ title: "会費" }),
    },
    {
      condition: "guild_idがない",
      interaction: { ...createModalInteraction(values), guild_id: undefined },
    },
    {
      condition: "channelがない",
      interaction: { ...createModalInteraction(values), channel: undefined },
    },
    {
      condition: "利用者がない",
      interaction: { ...createModalInteraction(values), member: undefined },
    },
  ])("[negative] 「$condition」とき、ZodErrorになる", async ({ interaction }) => {
    const handler = createDraftModalHandler(createStore());

    const response = async () => handler({
      interaction,
      env,
      executionCtx,
      argument: undefined,
    });

    await expect(response).rejects.toThrow(ZodError);
  });
});
