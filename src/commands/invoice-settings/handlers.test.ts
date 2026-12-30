import type {
  APIApplicationCommandAutocompleteInteraction,
  APIApplicationCommandInteractionDataStringOption,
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

import {
  createAddHandler,
  createEditHandler,
  createListHandler,
  createNameAutocompleteHandler,
  createRemoveHandler,
} from "./handlers.ts";

type GuildPaymentMethodStore = typeof guildPaymentMethodStore;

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

const createStringOption = (
  name: string,
  value: string,
): APIApplicationCommandInteractionDataStringOption => ({
  type: ApplicationCommandOptionType.String,
  name,
  value,
});

const createCommandData = (
  subcommandName: string,
  options: APIApplicationCommandInteractionDataStringOption[],
): APIChatInputApplicationCommandInteraction["data"]
  & APIApplicationCommandAutocompleteInteraction["data"] => ({
  id: "4",
  type: ApplicationCommandType.ChatInput,
  name: "invoice-settings",
  options: [
    {
      type: ApplicationCommandOptionType.SubcommandGroup,
      name: "payment-method",
      options: [
        {
          type: ApplicationCommandOptionType.Subcommand,
          name: subcommandName,
          options,
        },
      ],
    },
  ],
});

const createCommandInteraction = (
  subcommandName: string,
  options: APIApplicationCommandInteractionDataStringOption[],
): APIChatInputApplicationCommandInteraction => ({
  ...invocation,
  type: InteractionType.ApplicationCommand,
  data: createCommandData(subcommandName, options),
});

const createAutocompleteInteraction = (
  subcommandName: string,
  options: APIApplicationCommandInteractionDataStringOption[],
): APIApplicationCommandAutocompleteInteraction => ({
  ...invocation,
  type: InteractionType.ApplicationCommandAutocomplete,
  data: createCommandData(subcommandName, options),
});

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
    { condition: "1字", input: "現", name: "現" },
    { condition: "前後に空白がある", input: " 　銀行 振込　 ", name: "銀行 振込" },
    {
      condition: "前後の空白を除いて100字",
      input: ` ${"あ".repeat(100)} `,
      name: "あ".repeat(100),
    },
  ])("[positive] 名前が「$condition」のとき、前後の空白を除いた名前を追加し、追加した名前を応答する", async ({ input, name }) => {
    const insertGuildPaymentMethod = vi.fn<GuildPaymentMethodStore["insertGuildPaymentMethod"]>()
      .mockResolvedValue("inserted");
    const handler = createAddHandler({ insertGuildPaymentMethod });

    const response = await handler({
      interaction: createCommandInteraction("add", [
        createStringOption("name", input),
      ]),
      env,
      executionCtx,
    });

    expect(response).toEqual(
      createTextResponse(`支払い方法「${name}」を追加しました。`),
    );
    expect(insertGuildPaymentMethod.mock.calls).toEqual([
      [env.DB, { guildId, name }],
    ]);
  });

  it.each([
    { condition: "空白だけ", input: " 　 " },
    { condition: "101字", input: "あ".repeat(101) },
    {
      condition: "UTF-16で2コード単位の文字を含む101字",
      input: `${"𠮷".repeat(50)}あ`,
    },
  ])("[negative] 名前が「$condition」のとき、追加しない", async ({ input }) => {
    const insertGuildPaymentMethod = vi.fn<GuildPaymentMethodStore["insertGuildPaymentMethod"]>();
    const handler = createAddHandler({ insertGuildPaymentMethod });

    await handler({
      interaction: createCommandInteraction("add", [
        createStringOption("name", input),
      ]),
      env,
      executionCtx,
    });

    expect(insertGuildPaymentMethod.mock.calls).toEqual([]);
  });
});

describe("createRemoveHandler", () => {
  it("[positive] 名前が登録済みのとき、前後の空白を除いた名前を削除し、削除した名前を応答する", async () => {
    const deleteGuildPaymentMethod = vi.fn<GuildPaymentMethodStore["deleteGuildPaymentMethod"]>()
      .mockResolvedValue(true);
    const handler = createRemoveHandler({ deleteGuildPaymentMethod });

    const response = await handler({
      interaction: createCommandInteraction("remove", [
        createStringOption("name", " 現金 "),
      ]),
      env,
      executionCtx,
    });

    expect(response).toEqual(
      createTextResponse("支払い方法「現金」を削除しました。"),
    );
    expect(deleteGuildPaymentMethod.mock.calls).toEqual([
      [env.DB, { guildId, name: "現金" }],
    ]);
  });

  it.each([
    { condition: "空白だけ", input: " 　 " },
    { condition: "101字", input: "あ".repeat(101) },
    {
      condition: "UTF-16で2コード単位の文字を含む101字",
      input: `${"𠮷".repeat(50)}あ`,
    },
  ])("[negative] 名前が「$condition」のとき、削除しない", async ({ input }) => {
    const deleteGuildPaymentMethod = vi.fn<GuildPaymentMethodStore["deleteGuildPaymentMethod"]>();
    const handler = createRemoveHandler({ deleteGuildPaymentMethod });

    await handler({
      interaction: createCommandInteraction("remove", [
        createStringOption("name", input),
      ]),
      env,
      executionCtx,
    });

    expect(deleteGuildPaymentMethod.mock.calls).toEqual([]);
  });
});

describe("createEditHandler", () => {
  it.each([
    {
      condition: "name・new-nameの順で、前後に空白がある",
      options: [
        createStringOption("name", " 現金　"),
        createStringOption("new-name", "　銀行振込 "),
      ],
      name: "現金",
      newName: "銀行振込",
    },
    {
      condition: "new-name・nameの順",
      options: [
        createStringOption("new-name", "銀行振込"),
        createStringOption("name", "現金"),
      ],
      name: "現金",
      newName: "銀行振込",
    },
    {
      condition: "1字と100字",
      options: [
        createStringOption("name", "現"),
        createStringOption("new-name", "あ".repeat(100)),
      ],
      name: "現",
      newName: "あ".repeat(100),
    },
  ])("[positive] 引数が「$condition」のとき、前後の空白を除いた名前へ変更し、変更前後の名前を応答する", async ({ options, name, newName }) => {
    const updateGuildPaymentMethodName = vi.fn<GuildPaymentMethodStore["updateGuildPaymentMethodName"]>()
      .mockResolvedValue("renamed");
    const handler = createEditHandler({ updateGuildPaymentMethodName });

    const response = await handler({
      interaction: createCommandInteraction("edit", options),
      env,
      executionCtx,
    });

    expect(response).toEqual(createTextResponse(
      `支払い方法「${name}」の名前を「${newName}」へ変更しました。`,
    ));
    expect(updateGuildPaymentMethodName.mock.calls).toEqual([
      [env.DB, { guildId, name, newName }],
    ]);
  });

  it.each([
    { condition: "nameが空白だけ", name: " 　 ", newName: "銀行振込" },
    { condition: "nameが101字", name: "あ".repeat(101), newName: "銀行振込" },
    { condition: "new-nameが空白だけ", name: "現金", newName: " 　 " },
    { condition: "new-nameが101字", name: "現金", newName: "あ".repeat(101) },
    {
      condition: "new-nameがUTF-16で2コード単位の文字を含む101字",
      name: "現金",
      newName: `${"𠮷".repeat(50)}あ`,
    },
  ])("[negative] 「$condition」のとき、名前を変更しない", async ({ name, newName }) => {
    const updateGuildPaymentMethodName = vi.fn<GuildPaymentMethodStore["updateGuildPaymentMethodName"]>();
    const handler = createEditHandler({ updateGuildPaymentMethodName });

    await handler({
      interaction: createCommandInteraction("edit", [
        createStringOption("name", name),
        createStringOption("new-name", newName),
      ]),
      env,
      executionCtx,
    });

    expect(updateGuildPaymentMethodName.mock.calls).toEqual([]);
  });
});

describe("createListHandler", () => {
  it.each([
    {
      condition: "2件",
      names: ["現金", "銀行振込"],
      content: "支払い方法\n- 現金\n- 銀行振込",
    },
    { condition: "0件", names: [], content: "支払い方法\n登録されていません。" },
  ])("[positive] サーバーの支払い方法が「$condition」のとき、サーバーの一覧を文字で返す", async ({ names, content }) => {
    const selectGuildPaymentMethodNames = vi.fn<GuildPaymentMethodStore["selectGuildPaymentMethodNames"]>()
      .mockResolvedValue(names);
    const handler = createListHandler({ selectGuildPaymentMethodNames });

    const response = await handler({
      interaction: createCommandInteraction("list", []),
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
    expect(selectGuildPaymentMethodNames.mock.calls).toEqual([
      [env.DB, guildId],
    ]);
  });
});

describe("createNameAutocompleteHandler", () => {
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
  ])("[positive] removeの入力中の値が「$condition」のとき、空白を除いた値を含む登録済みの名前を選択肢として返す", async ({ partialName, choices }) => {
    const selectGuildPaymentMethodNames = vi.fn<GuildPaymentMethodStore["selectGuildPaymentMethodNames"]>()
      .mockResolvedValue(["PayPay", "ゆうちょ銀行", "現金", "銀行振込"]);
    const handler = createNameAutocompleteHandler({
      selectGuildPaymentMethodNames,
    });

    const response = await handler({
      interaction: createAutocompleteInteraction("remove", [
        { ...createStringOption("name", partialName), focused: true },
      ]),
      env,
      executionCtx,
    });

    expect(response).toEqual({
      type: InteractionResponseType.ApplicationCommandAutocompleteResult,
      data: { choices },
    });
    expect(selectGuildPaymentMethodNames.mock.calls).toEqual([
      [env.DB, guildId],
    ]);
  });

  it("[positive] editで入力済みのnew-nameがnameより前にあるとき、入力中のnameの値を含む名前を選択肢として返す", async () => {
    const selectGuildPaymentMethodNames = vi.fn<GuildPaymentMethodStore["selectGuildPaymentMethodNames"]>()
      .mockResolvedValue(["現金", "銀行振込"]);
    const handler = createNameAutocompleteHandler({
      selectGuildPaymentMethodNames,
    });

    const response = await handler({
      interaction: createAutocompleteInteraction("edit", [
        createStringOption("new-name", "現金"),
        { ...createStringOption("name", "銀行"), focused: true },
      ]),
      env,
      executionCtx,
    });

    expect(response).toEqual({
      type: InteractionResponseType.ApplicationCommandAutocompleteResult,
      data: { choices: [{ name: "銀行振込", value: "銀行振込" }] },
    });
    expect(selectGuildPaymentMethodNames.mock.calls).toEqual([
      [env.DB, guildId],
    ]);
  });
});
