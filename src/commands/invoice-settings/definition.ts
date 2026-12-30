import type { RESTPostAPIChatInputApplicationCommandsJSONBody } from "discord-api-types/v10";

import {
  ApplicationCommandOptionType,
  ApplicationIntegrationType,
  InteractionContextType,
  PermissionFlagsBits,
} from "discord-api-types/v10";

import { maxPaymentMethodNameLength } from "../payment-method-name.ts";

export const registerPaymentMethodCustomId = "invoice-settings payment-method register";

export const registerNamesCustomId = "names";

export const invoiceSettingsCommand = {
  name: "invoice-settings",
  description: "サーバーの請求の設定を管理する",
  contexts: [InteractionContextType.Guild],
  integration_types: [ApplicationIntegrationType.GuildInstall],
  default_member_permissions: PermissionFlagsBits.ManageGuild.toString(),
  options: [
    {
      type: ApplicationCommandOptionType.SubcommandGroup,
      name: "payment-method",
      description: "サーバーの支払い方法を管理する",
      options: [
        {
          type: ApplicationCommandOptionType.Subcommand,
          name: "add",
          description: "サーバーの支払い方法を追加する",
          options: [
            {
              type: ApplicationCommandOptionType.String,
              name: "name",
              description: "追加する名前",
              required: true,
              min_length: 1,
              max_length: maxPaymentMethodNameLength,
            },
          ],
        },
        {
          type: ApplicationCommandOptionType.Subcommand,
          name: "remove",
          description: "サーバーの支払い方法を削除する",
          options: [
            {
              type: ApplicationCommandOptionType.String,
              name: "name",
              description: "削除する名前",
              required: true,
              autocomplete: true,
              min_length: 1,
              max_length: maxPaymentMethodNameLength,
            },
          ],
        },
        {
          type: ApplicationCommandOptionType.Subcommand,
          name: "edit",
          description: "サーバーの支払い方法の名前を変更する",
          options: [
            {
              type: ApplicationCommandOptionType.String,
              name: "name",
              description: "変更前の名前",
              required: true,
              autocomplete: true,
              min_length: 1,
              max_length: maxPaymentMethodNameLength,
            },
            {
              type: ApplicationCommandOptionType.String,
              name: "new-name",
              description: "変更後の名前",
              required: true,
              min_length: 1,
              max_length: maxPaymentMethodNameLength,
            },
          ],
        },
        {
          type: ApplicationCommandOptionType.Subcommand,
          name: "list",
          description: "サーバーの支払い方法の一覧を表示する",
        },
      ],
    },
  ],
} satisfies RESTPostAPIChatInputApplicationCommandsJSONBody;
