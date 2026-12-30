import type {
  APIChatInputApplicationCommandInteraction,
  APIInteractionGuildMember,
  APIInteractionResponse,
  APIMessageComponentInteraction,
  APIMessageTopLevelComponent,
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
  MessageType,
} from "discord-api-types/v10";
import { describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";

import type * as guildPaymentMethodStore from "../../db/guild-payment-methods.ts";
import type * as paymentMethodStore from "../../db/payment-methods.ts";
import type { PaymentMethodInsertion } from "../../db/payment-methods.ts";

import {
  createListHandler,
  createRegisterButtonHandler,
  createRegisterModalHandler,
} from "./list-handlers.ts";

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

const listInteraction: APIChatInputApplicationCommandInteraction = {
  ...invocation,
  type: InteractionType.ApplicationCommand,
  data: {
    id: "4",
    type: ApplicationCommandType.ChatInput,
    name: "invoice-settings",
    options: [
      {
        type: ApplicationCommandOptionType.SubcommandGroup,
        name: "payment-method",
        options: [
          { type: ApplicationCommandOptionType.Subcommand, name: "list" },
        ],
      },
    ],
  },
};

const buttonInteraction: APIMessageComponentInteraction = {
  ...invocation,
  channel_id: "3",
  channel: { id: "3", type: ChannelType.GuildText },
  type: InteractionType.MessageComponent,
  message: {
    id: "5",
    channel_id: "3",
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
  data: {
    component_type: ComponentType.Button,
    custom_id: "invoice-settings payment-method register",
  },
};

const createModalInteraction = (
  values: string[],
): APIModalSubmitInteraction => ({
  ...invocation,
  type: InteractionType.ModalSubmit,
  data: {
    custom_id: "invoice-settings payment-method register",
    components: [
      {
        type: ComponentType.Label,
        id: 1,
        component: {
          type: ComponentType.StringSelect,
          id: 2,
          custom_id: "names",
          values,
        },
      },
    ],
  },
});

const createTextDisplay = (content: string): APIMessageTopLevelComponent => ({
  type: ComponentType.TextDisplay,
  content,
});

const registerButtonRow: APIMessageTopLevelComponent = {
  type: ComponentType.ActionRow,
  components: [
    {
      type: ComponentType.Button,
      style: ButtonStyle.Primary,
      label: "支払い方法を登録",
      custom_id: "invoice-settings payment-method register",
    },
  ],
};

const createUpdateResponse = (
  ...components: APIMessageTopLevelComponent[]
): APIInteractionResponse => ({
  type: InteractionResponseType.UpdateMessage,
  data: {
    components,
    flags: MessageFlags.IsComponentsV2,
    allowed_mentions: { parse: [] },
  },
});

const createStore = (
  guildNames: string[],
  ownNames: string[],
  insertions: PaymentMethodInsertion[] = [],
) => ({
  selectGuildPaymentMethodNames: vi.fn<GuildPaymentMethodStore["selectGuildPaymentMethodNames"]>()
    .mockResolvedValue(guildNames),
  selectPaymentMethodNames: vi.fn<PaymentMethodStore["selectPaymentMethodNames"]>()
    .mockResolvedValue(ownNames),
  insertPaymentMethods: vi.fn<PaymentMethodStore["insertPaymentMethods"]>()
    .mockResolvedValue(insertions),
});

const toCalls = (store: ReturnType<typeof createStore>) => ({
  insert: store.insertPaymentMethods.mock.calls,
  guild: store.selectGuildPaymentMethodNames.mock.calls,
  own: store.selectPaymentMethodNames.mock.calls,
});

const selectCalls = {
  guild: [[env.DB, guildId]],
  own: [[env.DB, { guildId, userId }]],
};

describe("createListHandler", () => {
  it.each([
    {
      condition: "0件",
      guildNames: [],
      ownNames: [],
      components: [createTextDisplay("支払い方法\n登録されていません。")],
    },
    {
      condition: "2件で未登録が0件",
      guildNames: ["現金", "銀行振込"],
      ownNames: ["現金", "銀行振込"],
      components: [createTextDisplay("支払い方法\n- 現金\n- 銀行振込")],
    },
    {
      condition: "2件で未登録が1件",
      guildNames: ["現金", "銀行振込"],
      ownNames: ["現金"],
      components: [
        createTextDisplay("支払い方法\n- 現金\n- 銀行振込"),
        registerButtonRow,
      ],
    },
  ])("[positive] サーバーの支払い方法が「$condition」のとき、一覧と未登録がある場合のボタンを返す", async ({ guildNames, ownNames, components }) => {
    const store = createStore(guildNames, ownNames);
    const handler = createListHandler(store);

    const response = await handler({
      interaction: listInteraction,
      env,
      executionCtx,
    });

    expect(response).toEqual({
      type: InteractionResponseType.ChannelMessageWithSource,
      data: {
        components,
        flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
        allowed_mentions: { parse: [] },
      },
    });
    expect(toCalls(store)).toEqual({ insert: [], ...selectCalls });
  });
});

describe("createRegisterButtonHandler", () => {
  it("[positive] 未登録の支払い方法があるとき、未登録の名前を選択肢にしたモーダルを返す", async () => {
    const store = createStore(["PayPay", "現金", "銀行振込"], ["現金"]);
    const handler = createRegisterButtonHandler(store);

    const response = await handler({
      interaction: buttonInteraction,
      env,
      executionCtx,
      argument: undefined,
    });

    expect(response).toEqual({
      type: InteractionResponseType.Modal,
      data: {
        custom_id: "invoice-settings payment-method register",
        title: "支払い方法を登録",
        components: [
          {
            type: ComponentType.Label,
            label: "登録する支払い方法",
            component: {
              type: ComponentType.StringSelect,
              custom_id: "names",
              options: [
                { label: "PayPay", value: "PayPay" },
                { label: "銀行振込", value: "銀行振込" },
              ],
              min_values: 1,
              max_values: 2,
            },
          },
        ],
      },
    });
    expect(toCalls(store)).toEqual({ insert: [], ...selectCalls });
  });

  it("[positive] 未登録の支払い方法がないとき、ボタンのない現在の一覧でメッセージを更新する", async () => {
    const store = createStore(["現金"], ["現金"]);
    const handler = createRegisterButtonHandler(store);

    const response = await handler({
      interaction: buttonInteraction,
      env,
      executionCtx,
      argument: undefined,
    });

    expect(response).toEqual(
      createUpdateResponse(createTextDisplay("支払い方法\n- 現金")),
    );
    expect(toCalls(store)).toEqual({ insert: [], ...selectCalls });
  });
});

describe("createRegisterModalHandler", () => {
  // NOTE: 一覧が2580字になり、結果と合わせて4000字を超える25件の名前
  const longNames = Array.from(
    { length: 25 },
    (_, index) => `${String(index).padStart(2, "0")}${"あ".repeat(98)}`,
  );
  const quote = (names: string[]): string => names
    .map((name) => `「${name}」`)
    .join("");

  it.each<{
    condition: string;
    insertions: PaymentMethodInsertion[];
    guildNames: string[];
    ownNames: string[];
    resultText: string;
    listText: string;
    buttons: APIMessageTopLevelComponent[];
  }>([
    {
      condition: "3種類の結果が混ざり、未登録が残る",
      insertions: [
        { name: "D", result: "notRegisteredInGuild" },
        { name: "C", result: "alreadyRegistered" },
        { name: "A", result: "inserted" },
        { name: "B", result: "inserted" },
      ],
      guildNames: ["A", "B", "C", "E"],
      ownNames: ["A", "B", "C"],
      resultText: "支払い方法「A」「B」を登録しました。\n支払い方法「C」はすでに登録されています。\n支払い方法「D」は支払い方法に登録されていません。",
      listText: "支払い方法\n- A\n- B\n- C\n- E",
      buttons: [registerButtonRow],
    },
    {
      condition: "登録だけで、未登録が残らない",
      insertions: [{ name: "A", result: "inserted" }],
      guildNames: ["A"],
      ownNames: ["A"],
      resultText: "支払い方法「A」を登録しました。",
      listText: "支払い方法\n- A",
      buttons: [],
    },
    {
      condition: "すべての名前を並べると4000字を超える",
      insertions: longNames.map((name): PaymentMethodInsertion => ({
        name,
        result: "inserted",
      })),
      guildNames: longNames,
      ownNames: longNames,
      resultText: `支払い方法${quote(longNames.slice(0, 13))}ほか12件を登録しました。`,
      listText: `支払い方法\n${longNames.map((name) => `- ${name}`).join("\n")}`,
      buttons: [],
    },
    {
      condition: "2種類の結果を並べると4000字を超える",
      insertions: longNames.map((name, index): PaymentMethodInsertion => ({
        name,
        result: index < 20 ? "inserted" : "alreadyRegistered",
      })),
      guildNames: longNames,
      ownNames: longNames,
      resultText: `支払い方法${quote(longNames.slice(0, 8))}ほか12件を登録しました。\n支払い方法${quote(longNames.slice(20))}はすでに登録されています。`,
      listText: `支払い方法\n${longNames.map((name) => `- ${name}`).join("\n")}`,
      buttons: [],
    },
  ])("[positive] 「$condition」とき、登録の結果と現在の一覧でメッセージを更新する", async ({ insertions, guildNames, ownNames, resultText, listText, buttons }) => {
    const store = createStore(guildNames, ownNames, insertions);
    const handler = createRegisterModalHandler(store);
    const values = insertions.map(({ name }) => name);

    const response = await handler({
      interaction: createModalInteraction(values),
      env,
      executionCtx,
      argument: undefined,
    });

    expect(response).toEqual(createUpdateResponse(
      createTextDisplay(resultText),
      createTextDisplay(listText),
      ...buttons,
    ));
    expect(toCalls(store)).toEqual({
      insert: [[env.DB, { guildId, userId, names: values }]],
      ...selectCalls,
    });
  });

  it.each([
    {
      condition: "すべての名前を並べて4000字",
      nameCount: 2,
      resultFrame: "支払い方法「」「」を登録しました。",
      resultLength: 4000,
      shownCount: 2,
      omittedText: "",
    },
    {
      condition: "すべての名前を並べて4001字",
      nameCount: 2,
      resultFrame: "支払い方法「」「」を登録しました。",
      resultLength: 4001,
      shownCount: 1,
      omittedText: "ほか1件",
    },
    {
      condition: "3件のうち2件の名前と省略件数で4000字",
      nameCount: 3,
      resultFrame: "支払い方法「」「」ほか1件を登録しました。",
      resultLength: 4000,
      shownCount: 2,
      omittedText: "ほか1件",
    },
  ])("[positive] 「$condition」のとき、全体が4000字以下になる件数の名前を並べる", async ({
    nameCount,
    resultFrame,
    resultLength,
    shownCount,
    omittedText,
  }) => {
    const names = ["a", "b", "c"].slice(0, nameCount)
      .map((character) => character.repeat(100));
    // NOTE: 結果と一覧の字数の合計がresultLengthになる長さの名前の一覧
    const listName = "d".repeat(
      resultLength - "支払い方法\n- ".length - resultFrame.length - 200,
    );
    const store = createStore(
      [listName],
      [listName],
      names.map((name): PaymentMethodInsertion => ({
        name,
        result: "inserted",
      })),
    );
    const handler = createRegisterModalHandler(store);

    const response = await handler({
      interaction: createModalInteraction(names),
      env,
      executionCtx,
      argument: undefined,
    });

    expect(response).toEqual(createUpdateResponse(
      createTextDisplay(`支払い方法${quote(names.slice(0, shownCount))}${omittedText}を登録しました。`),
      createTextDisplay(`支払い方法\n- ${listName}`),
    ));
    expect(toCalls(store)).toEqual({
      insert: [[env.DB, { guildId, userId, names }]],
      ...selectCalls,
    });
  });

  it.each<{
    condition: string;
    interaction: APIModalSubmitInteraction;
  }>([
    { condition: "選ばれた値が0件", interaction: createModalInteraction([]) },
    {
      condition: "選択メニューのcustom_idが異なる",
      interaction: {
        ...createModalInteraction(["A"]),
        data: {
          custom_id: "invoice-settings payment-method register",
          components: [
            {
              type: ComponentType.Label,
              id: 1,
              component: {
                type: ComponentType.StringSelect,
                id: 2,
                custom_id: "other",
                values: ["A"],
              },
            },
          ],
        },
      },
    },
    {
      condition: "選択メニューがない",
      interaction: {
        ...createModalInteraction([]),
        data: {
          custom_id: "invoice-settings payment-method register",
          components: [],
        },
      },
    },
    {
      condition: "guild_idがない",
      interaction: { ...createModalInteraction(["A"]), guild_id: undefined },
    },
    {
      condition: "利用者がない",
      interaction: { ...createModalInteraction(["A"]), member: undefined },
    },
  ])("[negative] 「$condition」とき、ZodErrorになる", async ({ interaction }) => {
    const handler = createRegisterModalHandler(createStore([], []));

    const response = async () => handler({
      interaction,
      env,
      executionCtx,
      argument: undefined,
    });

    await expect(response).rejects.toThrow(ZodError);
  });
});
