import type { RESTPostAPIChatInputApplicationCommandsJSONBody } from "discord-api-types/v10";

import {
  ApplicationCommandOptionType,
  ApplicationIntegrationType,
  InteractionContextType,
} from "discord-api-types/v10";

export const createInvoiceCustomId = "invoice create";

export const continueInvoiceCustomId = "invoice create continue";

export const reportInvoiceCustomId = "invoice report";

export const titleCustomId = "title";

export const descriptionCustomId = "description";

export const amountCustomId = "amount";

export const dueDateCustomId = "due-date";

export const targetsCustomId = "targets";

export const paymentMethodsCustomId = "payment-methods";

export const groupCustomId = "group";

export const paidMethodCustomId = "paid-method";

export const invoiceCommand = {
  name: "invoice",
  description: "請求を管理する",
  contexts: [InteractionContextType.Guild],
  integration_types: [ApplicationIntegrationType.GuildInstall],
  options: [
    {
      type: ApplicationCommandOptionType.Subcommand,
      name: "create",
      description: "請求を作成する",
    },
  ],
} satisfies RESTPostAPIChatInputApplicationCommandsJSONBody;
