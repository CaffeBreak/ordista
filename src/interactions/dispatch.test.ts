import type {
  APIApplicationCommandAutocompleteInteraction,
  APIApplicationCommandInteractionDataOption,
  APIChatInputApplicationCommandInteraction,
  APIInteraction,
  APIInteractionResponse,
  APIMessageComponentInteraction,
  APIModalSubmitInteraction,
  APIPingInteraction,
  APIUserApplicationCommandInteraction,
} from "discord-api-types/v10";
import type { ExecutionContext } from "hono";

import { env } from "cloudflare:workers";
import {
  ApplicationCommandOptionType,
  ApplicationCommandType,
  ChannelType,
  ComponentType,
  InteractionResponseType,
  InteractionType,
  Locale,
  MessageType,
} from "discord-api-types/v10";
import { describe, expect, it, vi } from "vitest";

import type {
  AutocompleteHandler,
  CommandHandler,
  ComponentHandler,
  InteractionHandlers,
  ModalHandler,
} from "./dispatch.ts";

import { dispatchInteraction } from "./dispatch.ts";

const executionCtx: ExecutionContext = {
  waitUntil: () => {},
  passThroughOnException: () => {},
  props: {},
};

const response: APIInteractionResponse = {
  type: InteractionResponseType.ChannelMessageWithSource,
  data: { content: "応答" },
};

const respond = (): APIInteractionResponse => response;

const emptyHandlers: InteractionHandlers = {
  commands: {},
  autocompletes: {},
  components: {},
  modals: {},
};

const user = {
  id: "100",
  username: "user",
  discriminator: "0",
  global_name: null,
  avatar: null,
};

const pingInteraction: APIPingInteraction = {
  id: "1",
  application_id: "2",
  type: InteractionType.Ping,
  token: "token",
  version: 1,
  app_permissions: "0",
  entitlements: [],
  authorizing_integration_owners: {},
  attachment_size_limit: 0,
};

const invocation = {
  ...pingInteraction,
  locale: Locale.Japanese,
  channel: { id: "3", type: ChannelType.GuildText },
  channel_id: "3",
} as const;

const createCommandInteraction = (
  name: string,
  options?: APIApplicationCommandInteractionDataOption<
    InteractionType.ApplicationCommand
  >[],
): APIChatInputApplicationCommandInteraction => ({
  ...invocation,
  type: InteractionType.ApplicationCommand,
  data: { id: "4", type: ApplicationCommandType.ChatInput, name, options },
});

const createAutocompleteInteraction = (
  name: string,
  options: APIApplicationCommandInteractionDataOption<
    InteractionType.ApplicationCommandAutocomplete
  >[],
): APIApplicationCommandAutocompleteInteraction => ({
  ...invocation,
  type: InteractionType.ApplicationCommandAutocomplete,
  data: { id: "4", type: ApplicationCommandType.ChatInput, name, options },
});

const createComponentInteraction = (
  customId: string,
): APIMessageComponentInteraction => ({
  ...invocation,
  type: InteractionType.MessageComponent,
  data: { custom_id: customId, component_type: ComponentType.Button },
  message: {
    id: "5",
    channel_id: "3",
    author: user,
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

const createModalInteraction = (
  customId: string,
): APIModalSubmitInteraction => ({
  ...invocation,
  type: InteractionType.ModalSubmit,
  data: { custom_id: customId, components: [] },
});

const userCommandInteraction: APIUserApplicationCommandInteraction = {
  ...invocation,
  type: InteractionType.ApplicationCommand,
  data: {
    id: "4",
    type: ApplicationCommandType.User,
    name: "invoice",
    target_id: user.id,
    resolved: { users: { [user.id]: user } },
  },
};

describe("dispatchInteraction", () => {
  it("[positive] PINGのときPONGを返す", () => {
    const result = dispatchInteraction(
      { interaction: pingInteraction, env, executionCtx },
      emptyHandlers,
    );

    expect(result).toEqual({ type: InteractionResponseType.Pong });
  });

  it.each([
    {
      path: "invoice",
      interaction: createCommandInteraction("invoice"),
    },
    {
      path: "remind",
      interaction: createCommandInteraction("remind", [
        {
          type: ApplicationCommandOptionType.String,
          name: "message",
          value: "期日",
        },
      ]),
    },
    {
      path: "payment-method add",
      interaction: createCommandInteraction("payment-method", [
        {
          type: ApplicationCommandOptionType.Subcommand,
          name: "add",
          options: [
            {
              type: ApplicationCommandOptionType.String,
              name: "name",
              value: "現金",
            },
          ],
        },
      ]),
    },
    {
      path: "invoice-settings payment-method add",
      interaction: createCommandInteraction("invoice-settings", [
        {
          type: ApplicationCommandOptionType.SubcommandGroup,
          name: "payment-method",
          options: [
            { type: ApplicationCommandOptionType.Subcommand, name: "add" },
          ],
        },
      ]),
    },
  ])("[positive] 経路「$path」のコマンドのとき、登録された処理の応答を返す", ({ path, interaction }) => {
    const handler = vi.fn<CommandHandler>(() => response);

    const result = dispatchInteraction(
      { interaction, env, executionCtx },
      { ...emptyHandlers, commands: { [path]: handler } },
    );

    expect(result).toEqual(response);
    expect(handler.mock.calls).toEqual([[{ interaction, env, executionCtx }]]);
  });

  it("[positive] コマンドの引数のオートコンプリートのとき、経路に登録された処理の応答を返す", () => {
    const interaction = createAutocompleteInteraction("payment-method", [
      {
        type: ApplicationCommandOptionType.Subcommand,
        name: "remove",
        options: [
          {
            type: ApplicationCommandOptionType.String,
            name: "name",
            value: "現",
            focused: true,
          },
        ],
      },
    ]);
    const choices: APIInteractionResponse = {
      type: InteractionResponseType.ApplicationCommandAutocompleteResult,
      data: { choices: [{ name: "現金", value: "現金" }] },
    };
    const handler = vi.fn<AutocompleteHandler>(() => choices);

    const result = dispatchInteraction(
      { interaction, env, executionCtx },
      {
        ...emptyHandlers,
        autocompletes: { "payment-method remove": handler },
      },
    );

    expect(result).toEqual(choices);
    expect(handler.mock.calls).toEqual([[{ interaction, env, executionCtx }]]);
  });

  it.each([
    { customId: "report", argument: undefined },
    { customId: "report:", argument: "" },
    { customId: "report:0123", argument: "0123" },
    { customId: "report:0123:45", argument: "0123:45" },
  ])("[positive] custom_idが「$customId」のボタンのとき、引数「$argument」を処理へ渡して応答を返す", ({ customId, argument }) => {
    const interaction = createComponentInteraction(customId);
    const handler = vi.fn<ComponentHandler>(() => response);

    const result = dispatchInteraction(
      { interaction, env, executionCtx },
      { ...emptyHandlers, components: { report: handler } },
    );

    expect(result).toEqual(response);
    expect(handler.mock.calls).toStrictEqual([
      [{ interaction, env, executionCtx, argument }],
    ]);
  });

  it("[positive] 入力画面の送信のとき、引数を処理へ渡して応答を返す", () => {
    const interaction = createModalInteraction("draft:0123");
    const handler = vi.fn<ModalHandler>(() => response);

    const result = dispatchInteraction(
      { interaction, env, executionCtx },
      { ...emptyHandlers, modals: { draft: handler } },
    );

    expect(result).toEqual(response);
    expect(handler.mock.calls).toEqual([
      [{ interaction, env, executionCtx, argument: "0123" }],
    ]);
  });

  it.each<{
    condition: string;
    interaction: APIInteraction;
    handlers: Partial<InteractionHandlers>;
  }>([
    {
      condition: "コマンドの経路が未登録",
      interaction: createCommandInteraction("invoice", [
        { type: ApplicationCommandOptionType.Subcommand, name: "create" },
      ]),
      handlers: {
        commands: { invoice: respond },
        autocompletes: { "invoice create": respond },
      },
    },
    {
      condition: "オートコンプリートの経路が未登録",
      interaction: createAutocompleteInteraction("invoice", []),
      handlers: { commands: { invoice: respond } },
    },
    {
      condition: "ボタンの名前が未登録",
      interaction: createComponentInteraction("report"),
      handlers: { modals: { report: respond } },
    },
    {
      condition: "入力画面の名前が未登録",
      interaction: createModalInteraction("report"),
      handlers: { components: { report: respond } },
    },
    {
      condition: "名前がObject.prototypeのプロパティと同じで未登録",
      interaction: createComponentInteraction("constructor"),
      handlers: {},
    },
    {
      condition: "コマンドがスラッシュコマンド以外",
      interaction: userCommandInteraction,
      handlers: { commands: { invoice: respond } },
    },
    {
      condition: "Interactionの種類が未知",
      interaction: { ...pingInteraction, type: 99 as InteractionType.Ping },
      handlers: {},
    },
  ])("[negative] 「$condition」のとき、undefinedを返す", ({ interaction, handlers }) => {
    const result = dispatchInteraction(
      { interaction, env, executionCtx },
      { ...emptyHandlers, ...handlers },
    );

    expect(result).toBeUndefined();
  });
});
