import type { RESTPostAPIChatInputApplicationCommandsJSONBody } from "discord-api-types/v10";

import {
  ApplicationCommandOptionType,
  ApplicationIntegrationType,
  InteractionContextType,
} from "discord-api-types/v10";

import { maxPaymentMethodNameLength } from "../payment-method-name.ts";

export const paymentMethodCommand = {
  name: "payment-method",
  description: "自分の支払い方法を管理する",
  contexts: [InteractionContextType.Guild],
  integration_types: [ApplicationIntegrationType.GuildInstall],
  options: [
    {
      type: ApplicationCommandOptionType.Subcommand,
      name: "add",
      description: "自分の支払い方法を登録する",
      options: [
        {
          type: ApplicationCommandOptionType.String,
          name: "name",
          description: "登録する名前",
          required: true,
          autocomplete: true,
          min_length: 1,
          max_length: maxPaymentMethodNameLength,
        },
      ],
    },
    {
      type: ApplicationCommandOptionType.Subcommand,
      name: "remove",
      description: "自分の支払い方法を削除する",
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
      name: "list",
      description: "自分の支払い方法を表示する",
    },
  ],
} satisfies RESTPostAPIChatInputApplicationCommandsJSONBody;
