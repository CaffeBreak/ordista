import type { APIInteractionResponse } from "discord-api-types/v10";

import {
  ComponentType,
  InteractionResponseType,
} from "discord-api-types/v10";
import { z } from "zod";

import type * as guildPaymentMethodStore from "../../db/guild-payment-methods.ts";
import type {
  GuildPaymentMethodInsertResult,
  GuildPaymentMethodRenameResult,
} from "../../db/guild-payment-methods.ts";
import type {
  AutocompleteHandler,
  CommandHandler,
} from "../../interactions/dispatch.ts";

import { maxPaymentMethodCount } from "../../db/guild-payment-methods.ts";
import {
  createEphemeralComponentsMessage,
  createEphemeralMessage,
} from "../../interactions/ephemeral-message.ts";
import { maxPaymentMethodNameLength } from "../payment-method-name.ts";

import {
  focusedNameInteractionSchema,
  guildInteractionSchema,
  nameInteractionSchema,
  renameInteractionSchema,
} from "./interaction.ts";

// NOTE: zodの文字列の長さの検証はコードポイント数で数えるため、UTF-16のコード単位数を検証
const nameLengthSchema = z.int().min(1).max(maxPaymentMethodNameLength);

type GuildPaymentMethodStore = typeof guildPaymentMethodStore;

const createInvalidNameMessage = (
  name: string,
): APIInteractionResponse => createEphemeralMessage({
  content: `支払い方法の名前は、前後の空白を除いて1字以上${maxPaymentMethodNameLength}字以下です。入力された名前は${name.length}字です。`,
});

const toAlreadyRegisteredText = (name: string): string => {
  return `支払い方法「${name}」はすでに登録されています。`;
};

const toNotRegisteredText = (name: string): string => {
  return `支払い方法「${name}」は登録されていません。`;
};

const toInsertResultText = (
  result: GuildPaymentMethodInsertResult,
  name: string,
): string => {
  switch (result) {
    case "inserted":
      return `支払い方法「${name}」を追加しました。`;
    case "alreadyRegistered":
      return toAlreadyRegisteredText(name);
    case "limitReached":
      return `支払い方法は${maxPaymentMethodCount}件まで登録できます。すでに${maxPaymentMethodCount}件が登録されています。`;
  }
};

const toRenameResultText = (
  result: GuildPaymentMethodRenameResult,
  { name, newName }: { name: string; newName: string; },
): string => {
  switch (result) {
    case "renamed":
      return `支払い方法「${name}」の名前を「${newName}」へ変更しました。`;
    case "notRegistered":
      return toNotRegisteredText(name);
    case "newNameAlreadyRegistered":
      return toAlreadyRegisteredText(newName);
  }
};

const createNameListText = (title: string, names: string[]): string => {
  const lines = names.length === 0
    ? ["登録されていません。"]
    : names.map((name) => `- ${name}`);

  return [title, ...lines].join("\n");
};

export const createAddHandler = (
  { insertGuildPaymentMethod }: Pick<
    GuildPaymentMethodStore,
    "insertGuildPaymentMethod"
  >,
): CommandHandler => async ({ interaction, env }) => {
  const { guildId, name } = nameInteractionSchema.parse(interaction);
  if (!nameLengthSchema.validate(name.length)) {
    return createInvalidNameMessage(name);
  }

  const result = await insertGuildPaymentMethod(env.DB, { guildId, name });

  return createEphemeralMessage({ content: toInsertResultText(result, name) });
};

export const createRemoveHandler = (
  { deleteGuildPaymentMethod }: Pick<
    GuildPaymentMethodStore,
    "deleteGuildPaymentMethod"
  >,
): CommandHandler => async ({ interaction, env }) => {
  const { guildId, name } = nameInteractionSchema.parse(interaction);
  if (!nameLengthSchema.validate(name.length)) {
    return createInvalidNameMessage(name);
  }

  const isDeleted = await deleteGuildPaymentMethod(env.DB, { guildId, name });

  return createEphemeralMessage({
    content: isDeleted
      ? `支払い方法「${name}」を削除しました。`
      : toNotRegisteredText(name),
  });
};

export const createEditHandler = (
  { updateGuildPaymentMethodName }: Pick<
    GuildPaymentMethodStore,
    "updateGuildPaymentMethodName"
  >,
): CommandHandler => async ({ interaction, env }) => {
  const { guildId, name, newName } = renameInteractionSchema.parse(interaction);
  const invalidName = [name, newName].find(
    (value) => !nameLengthSchema.validate(value.length),
  );
  if (invalidName !== undefined) {
    return createInvalidNameMessage(invalidName);
  }

  const result = await updateGuildPaymentMethodName(env.DB, {
    guildId,
    name,
    newName,
  });

  return createEphemeralMessage({
    content: toRenameResultText(result, { name, newName }),
  });
};

export const createListHandler = (
  { selectGuildPaymentMethodNames }: Pick<
    GuildPaymentMethodStore,
    "selectGuildPaymentMethodNames"
  >,
): CommandHandler => async ({ interaction, env }) => {
  const { guildId } = guildInteractionSchema.parse(interaction);

  const names = await selectGuildPaymentMethodNames(env.DB, guildId);

  return createEphemeralComponentsMessage([
    { type: ComponentType.TextDisplay, content: createNameListText("支払い方法", names) },
  ]);
};

export const createNameAutocompleteHandler = (
  { selectGuildPaymentMethodNames }: Pick<
    GuildPaymentMethodStore,
    "selectGuildPaymentMethodNames"
  >,
): AutocompleteHandler => async ({ interaction, env }) => {
  const { guildId, partialName } = focusedNameInteractionSchema.parse(
    interaction,
  );

  const names = await selectGuildPaymentMethodNames(env.DB, guildId);

  return {
    type: InteractionResponseType.ApplicationCommandAutocompleteResult,
    data: {
      choices: names
        .filter((name) => name.includes(partialName))
        .map((name) => ({ name, value: name })),
    },
  };
};
