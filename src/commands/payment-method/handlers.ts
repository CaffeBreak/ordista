import type {
  APIApplicationCommandAutocompleteResponse,
} from "discord-api-types/v10";

import {
  ComponentType,
  InteractionResponseType,
} from "discord-api-types/v10";

import type * as guildPaymentMethodStore from "../../db/guild-payment-methods.ts";
import type * as paymentMethodStore from "../../db/payment-methods.ts";
import type { PaymentMethodInsertResult } from "../../db/payment-methods.ts";
import type {
  AutocompleteHandler,
  CommandHandler,
} from "../../interactions/dispatch.ts";

import {
  createEphemeralComponentsMessage,
  createEphemeralMessage,
} from "../../interactions/ephemeral-message.ts";

import {
  focusedNameInteractionSchema,
  nameInteractionSchema,
  ownerInteractionSchema,
} from "./interaction.ts";

type GuildPaymentMethodStore = typeof guildPaymentMethodStore;

type PaymentMethodStore = typeof paymentMethodStore;

const toInsertResultText = (
  result: PaymentMethodInsertResult,
  name: string,
): string => {
  switch (result) {
    case "inserted":
      return `支払い方法「${name}」を登録しました。`;
    case "alreadyRegistered":
      return `支払い方法「${name}」はすでに登録されています。`;
    case "notRegisteredInGuild":
      return `支払い方法「${name}」は支払い方法に登録されていません。`;
  }
};

const createNameChoicesResponse = (
  names: string[],
  partialName: string,
): APIApplicationCommandAutocompleteResponse => ({
  type: InteractionResponseType.ApplicationCommandAutocompleteResult,
  data: {
    choices: names
      .filter((name) => name.includes(partialName))
      .map((name) => ({ name, value: name })),
  },
});

const createNameListText = (title: string, names: string[]): string => {
  const lines = names.length === 0
    ? ["登録されていません。"]
    : names.map((name) => `- ${name}`);

  return [title, ...lines].join("\n");
};

export const createAddHandler = (
  { insertPaymentMethod }: Pick<PaymentMethodStore, "insertPaymentMethod">,
): CommandHandler => async ({ interaction, env }) => {
  const paymentMethod = nameInteractionSchema.parse(interaction);

  const result = await insertPaymentMethod(env.DB, paymentMethod);

  return createEphemeralMessage({
    content: toInsertResultText(result, paymentMethod.name),
  });
};

export const createRemoveHandler = (
  { deletePaymentMethod }: Pick<PaymentMethodStore, "deletePaymentMethod">,
): CommandHandler => async ({ interaction, env }) => {
  const paymentMethod = nameInteractionSchema.parse(interaction);

  const isDeleted = await deletePaymentMethod(env.DB, paymentMethod);

  return createEphemeralMessage({
    content: isDeleted
      ? `支払い方法「${paymentMethod.name}」を削除しました。`
      : `支払い方法「${paymentMethod.name}」は登録されていません。`,
  });
};

export const createAddAutocompleteHandler = (
  { selectGuildPaymentMethodNames, selectPaymentMethodNames }:
    & Pick<GuildPaymentMethodStore, "selectGuildPaymentMethodNames">
    & Pick<PaymentMethodStore, "selectPaymentMethodNames">,
): AutocompleteHandler => async ({ interaction, env }) => {
  const { guildId, userId, partialName } = focusedNameInteractionSchema.parse(
    interaction,
  );

  const [guildNames, ownNames] = await Promise.all([
    selectGuildPaymentMethodNames(env.DB, guildId),
    selectPaymentMethodNames(env.DB, { guildId, userId }),
  ]);
  const unregisteredNames = guildNames.filter(
    (name) => !ownNames.includes(name),
  );

  return createNameChoicesResponse(unregisteredNames, partialName);
};

export const createRemoveAutocompleteHandler = (
  { selectPaymentMethodNames }: Pick<
    PaymentMethodStore,
    "selectPaymentMethodNames"
  >,
): AutocompleteHandler => async ({ interaction, env }) => {
  const { guildId, userId, partialName } = focusedNameInteractionSchema.parse(
    interaction,
  );

  const names = await selectPaymentMethodNames(env.DB, { guildId, userId });

  return createNameChoicesResponse(names, partialName);
};

export const createListHandler = (
  { selectPaymentMethodNames }: Pick<
    PaymentMethodStore,
    "selectPaymentMethodNames"
  >,
): CommandHandler => async ({ interaction, env }) => {
  const { guildId, userId } = ownerInteractionSchema.parse(interaction);

  const names = await selectPaymentMethodNames(env.DB, { guildId, userId });

  return createEphemeralComponentsMessage([
    { type: ComponentType.TextDisplay, content: createNameListText("自分の支払い方法", names) },
  ]);
};
