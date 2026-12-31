import type { RESTPostAPIChatInputApplicationCommandsJSONBody } from "discord-api-types/v10";

import {
  ApplicationCommandOptionType,
  ApplicationIntegrationType,
  InteractionContextType,
} from "discord-api-types/v10";

export const createInvoiceCustomId = "invoice create";

export const continueInvoiceCustomId = "invoice create continue";

export const reportInvoiceCustomId = "invoice report";

export const viewInvoiceCustomId = "invoice view";

export const confirmPaymentCustomId = "invoice confirm";

export const rejectPaymentCustomId = "invoice reject";

export const cancelInvoiceCustomId = "invoice cancel";

export const confirmCancellationCustomId = "invoice cancel confirm";

export const dismissCancellationCustomId = "invoice cancel dismiss";

export const titleCustomId = "title";

export const descriptionCustomId = "description";

export const amountCustomId = "amount";

export const dueDateCustomId = "due-date";

export const targetsCustomId = "targets";

export const paymentMethodsCustomId = "payment-methods";

export const groupCustomId = "group";

export const paidMethodCustomId = "paid-method";

export const roleOptionName = "role";

export const stateOptionName = "state";

export const completedOptionName = "completed";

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
    {
      type: ApplicationCommandOptionType.Subcommand,
      name: "list",
      description: "自分が作った請求と自分宛ての請求の一覧を表示する",
      options: [
        {
          type: ApplicationCommandOptionType.String,
          name: roleOptionName,
          description: "自分の立場（省略した場合は両方）",
          choices: [
            { name: "請求者", value: "creator" },
            { name: "被請求者", value: "target" },
          ],
        },
        {
          type: ApplicationCommandOptionType.String,
          name: stateOptionName,
          description: "支払い状況（省略した場合はすべて）",
          choices: [
            { name: "確認済み以外", value: "unconfirmed" },
            { name: "未払い", value: "unpaid" },
            { name: "支払い済み", value: "paid" },
            { name: "確認済み", value: "confirmed" },
          ],
        },
        {
          type: ApplicationCommandOptionType.String,
          name: completedOptionName,
          description: "全員が確認済みになった請求を含めるか（省略した場合は含めない）",
          choices: [
            { name: "含めない", value: "exclude" },
            { name: "含める", value: "include" },
          ],
        },
      ],
    },
  ],
} satisfies RESTPostAPIChatInputApplicationCommandsJSONBody;
