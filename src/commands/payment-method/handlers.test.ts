import type {
  APIApplicationCommandAutocompleteInteraction,
  APIChatInputApplicationCommandInteraction,
  APIInteractionGuildMember,
  APIInteractionResponse,
} from "discord-api-types/v10";
import type { ExecutionContext } from "hono";

import { env } from "cloudflare:workers";
import {
  ApplicationCommandOptionType,
  ApplicationCommandType,
  ChannelType,
  ComponentType,
  GuildMemberFlags,
  InteractionResponseType,
  InteractionType,
  Locale,
  MessageFlags,
} from "discord-api-types/v10";
import { describe, expect, it, vi } from "vitest";

import type * as guildPaymentMethodStore from "../../db/guild-payment-methods.ts";
import type * as paymentMethodStore from "../../db/payment-methods.ts";

import {
  createAddAutocompleteHandler,
  createAddHandler,
  createListHandler,
  createRemoveAutocompleteHandler,
  createRemoveHandler,
} from "./handlers.ts";

type GuildPaymentMethodStore = typeof guildPaymentMethodStore;
type PaymentMethodStore = typeof paymentMethodStore;

const userId = "100";
const guildId = "200";

const executionCtx: ExecutionContext = {
  waitUntil: () => {},
  passThroughOnException: () => {},
  props: {},
};

const member: APIInteractionGuildMember = {
  user: {
    id: userId,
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
  channel: { id: "3", type: ChannelType.GuildText },
  channel_id: "3",
  guild_id: guildId,
  member,
};

const createAutocompleteData = (
  subcommandName: string,
  partialName: string,
): APIApplicationCommandAutocompleteInteraction["data"] => ({
  id: "4",
  type: ApplicationCommandType.ChatInput,
  name: "payment-method",
  options: [
    {
      type: ApplicationCommandOptionType.Subcommand,
      name: subcommandName,
      options: [
        {
          type: ApplicationCommandOptionType.String,
          name: "name",
          value: partialName,
          focused: true,
        },
      ],
    },
  ],
});

const createNameCommandInteraction = (
  subcommandName: string,
  name: string,
): APIChatInputApplicationCommandInteraction => ({
  ...invocation,
  type: InteractionType.ApplicationCommand,
  data: {
    id: "4",
    type: ApplicationCommandType.ChatInput,
    name: "payment-method",
    options: [
      {
        type: ApplicationCommandOptionType.Subcommand,
        name: subcommandName,
        options: [
          {
            type: ApplicationCommandOptionType.String,
            name: "name",
            value: name,
          },
        ],
      },
    ],
  },
});

const createAutocompleteInteraction = (
  subcommandName: string,
  partialName: string,
): APIApplicationCommandAutocompleteInteraction => ({
  ...invocation,
  type: InteractionType.ApplicationCommandAutocomplete,
  data: createAutocompleteData(subcommandName, partialName),
});

const listInteraction: APIChatInputApplicationCommandInteraction = {
  ...invocation,
  type: InteractionType.ApplicationCommand,
  data: {
    id: "4",
    type: ApplicationCommandType.ChatInput,
    name: "payment-method",
    options: [{ type: ApplicationCommandOptionType.Subcommand, name: "list" }],
  },
};

const createTextResponse = (content: string): APIInteractionResponse => ({
  type: InteractionResponseType.ChannelMessageWithSource,
  data: {
    content,
    flags: MessageFlags.Ephemeral,
    allowed_mentions: { parse: [] },
  },
});

describe("createAddHandler", () => {
  it.each([
    { condition: "前後に空白がない", input: "銀行 振込" },
    { condition: "前後に空白がある", input: " 　銀行 振込　 " },
  ])("[positive] 名前が「$condition」のとき、前後の空白を除いた名前を登録し、登録した名前を応答する", async ({ input }) => {
    const insertPaymentMethod = vi.fn<PaymentMethodStore["insertPaymentMethod"]>()
      .mockResolvedValue("inserted");
    const handler = createAddHandler({ insertPaymentMethod });

    const response = await handler({
      interaction: createNameCommandInteraction("add", input),
      env,
      executionCtx,
    });

    expect(response).toEqual(
      createTextResponse("支払い方法「銀行 振込」を登録しました。"),
    );
    expect(insertPaymentMethod.mock.calls).toEqual([
      [env.DB, { guildId, userId, name: "銀行 振込" }],
    ]);
  });
});

describe("createRemoveHandler", () => {
  it.each([
    { condition: "前後に空白がない", input: "銀行 振込" },
    { condition: "前後に空白がある", input: " 　銀行 振込　 " },
  ])("[positive] 名前が「$condition」のとき、前後の空白を除いた名前を削除し、削除した名前を応答する", async ({ input }) => {
    const deletePaymentMethod = vi.fn<PaymentMethodStore["deletePaymentMethod"]>()
      .mockResolvedValue(true);
    const handler = createRemoveHandler({ deletePaymentMethod });

    const response = await handler({
      interaction: createNameCommandInteraction("remove", input),
      env,
      executionCtx,
    });

    expect(response).toEqual(
      createTextResponse("支払い方法「銀行 振込」を削除しました。"),
    );
    expect(deletePaymentMethod.mock.calls).toEqual([
      [env.DB, { guildId, userId, name: "銀行 振込" }],
    ]);
  });
});

describe("createAddAutocompleteHandler", () => {
  it.each([
    {
      condition: "空文字列",
      partialName: "",
      choices: [
        { name: "PayPay", value: "PayPay" },
        { name: "ゆうちょ銀行", value: "ゆうちょ銀行" },
        { name: "銀行振込", value: "銀行振込" },
      ],
    },
    {
      condition: "空白だけ",
      partialName: " 　",
      choices: [
        { name: "PayPay", value: "PayPay" },
        { name: "ゆうちょ銀行", value: "ゆうちょ銀行" },
        { name: "銀行振込", value: "銀行振込" },
      ],
    },
    {
      condition: "前後に空白がある、2件に含まれる文字列",
      partialName: " 銀行　",
      choices: [
        { name: "ゆうちょ銀行", value: "ゆうちょ銀行" },
        { name: "銀行振込", value: "銀行振込" },
      ],
    },
    {
      condition: "登録済みの名前だけに含まれる文字列",
      partialName: "現金",
      choices: [],
    },
    {
      condition: "大文字と小文字だけが異なる文字列",
      partialName: "paypay",
      choices: [],
    },
  ])("[positive] 入力中の値が「$condition」のとき、空白を除いた値を含む未登録のサーバーの支払い方法を選択肢として返す", async ({ partialName, choices }) => {
    const selectGuildPaymentMethodNames = vi.fn<GuildPaymentMethodStore["selectGuildPaymentMethodNames"]>()
      .mockResolvedValue(["PayPay", "ゆうちょ銀行", "現金", "銀行振込"]);
    const selectPaymentMethodNames = vi.fn<PaymentMethodStore["selectPaymentMethodNames"]>()
      .mockResolvedValue(["現金"]);
    const handler = createAddAutocompleteHandler({
      selectGuildPaymentMethodNames,
      selectPaymentMethodNames,
    });

    const response = await handler({
      interaction: createAutocompleteInteraction("add", partialName),
      env,
      executionCtx,
    });

    expect(response).toEqual({
      type: InteractionResponseType.ApplicationCommandAutocompleteResult,
      data: { choices },
    });
    expect({
      guild: selectGuildPaymentMethodNames.mock.calls,
      user: selectPaymentMethodNames.mock.calls,
    }).toEqual({
      guild: [[env.DB, guildId]],
      user: [[env.DB, { guildId, userId }]],
    });
  });
});

describe("createRemoveAutocompleteHandler", () => {
  it.each([
    {
      condition: "空文字列",
      partialName: "",
      choices: [
        { name: "PayPay", value: "PayPay" },
        { name: "ゆうちょ銀行", value: "ゆうちょ銀行" },
        { name: "現金", value: "現金" },
        { name: "銀行振込", value: "銀行振込" },
      ],
    },
    {
      condition: "空白だけ",
      partialName: " 　",
      choices: [
        { name: "PayPay", value: "PayPay" },
        { name: "ゆうちょ銀行", value: "ゆうちょ銀行" },
        { name: "現金", value: "現金" },
        { name: "銀行振込", value: "銀行振込" },
      ],
    },
    {
      condition: "前後に空白がある、2件に含まれる文字列",
      partialName: " 銀行　",
      choices: [
        { name: "ゆうちょ銀行", value: "ゆうちょ銀行" },
        { name: "銀行振込", value: "銀行振込" },
      ],
    },
    {
      condition: "どの名前にも含まれない文字列",
      partialName: "カード",
      choices: [],
    },
    {
      condition: "大文字と小文字だけが異なる文字列",
      partialName: "paypay",
      choices: [],
    },
  ])("[positive] 入力中の値が「$condition」のとき、空白を除いた値を含む自分の支払い方法を選択肢として返す", async ({ partialName, choices }) => {
    const selectPaymentMethodNames = vi.fn<PaymentMethodStore["selectPaymentMethodNames"]>()
      .mockResolvedValue(["PayPay", "ゆうちょ銀行", "現金", "銀行振込"]);
    const handler = createRemoveAutocompleteHandler({
      selectPaymentMethodNames,
    });

    const response = await handler({
      interaction: createAutocompleteInteraction("remove", partialName),
      env,
      executionCtx,
    });

    expect(response).toEqual({
      type: InteractionResponseType.ApplicationCommandAutocompleteResult,
      data: { choices },
    });
    expect(selectPaymentMethodNames.mock.calls).toEqual([
      [env.DB, { guildId, userId }],
    ]);
  });
});

describe("createListHandler", () => {
  it.each([
    {
      condition: "2件",
      names: ["現金", "銀行振込"],
      content: "自分の支払い方法\n- 現金\n- 銀行振込",
    },
    { condition: "0件", names: [], content: "自分の支払い方法\n登録されていません。" },
  ])("[positive] 自分の支払い方法が「$condition」のとき、自分の一覧を文字で返す", async ({ names, content }) => {
    const selectPaymentMethodNames = vi.fn<PaymentMethodStore["selectPaymentMethodNames"]>()
      .mockResolvedValue(names);
    const handler = createListHandler({ selectPaymentMethodNames });

    const response = await handler({
      interaction: listInteraction,
      env,
      executionCtx,
    });

    expect(response).toEqual({
      type: InteractionResponseType.ChannelMessageWithSource,
      data: {
        components: [{ type: ComponentType.TextDisplay, content }],
        flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
        allowed_mentions: { parse: [] },
      },
    });
    expect(selectPaymentMethodNames.mock.calls).toEqual([
      [env.DB, { guildId, userId }],
    ]);
  });
});
