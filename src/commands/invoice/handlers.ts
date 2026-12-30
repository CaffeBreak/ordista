import type { APIModalInteractionResponse } from "discord-api-types/v10";

import {
  ButtonStyle,
  ChannelType,
  ComponentType,
  InteractionResponseType,
  TextInputStyle,
} from "discord-api-types/v10";

import type * as invoiceStore from "../../db/invoices.ts";
import type * as paymentMethodStore from "../../db/payment-methods.ts";
import type {
  CommandHandler,
  ModalHandler,
} from "../../interactions/dispatch.ts";

import {
  createEphemeralComponentsMessage,
  createEphemeralMessage,
} from "../../interactions/ephemeral-message.ts";

import {
  amountCustomId,
  continueInvoiceCustomId,
  createInvoiceCustomId,
  descriptionCustomId,
  dueDateCustomId,
  titleCustomId,
} from "./definition.ts";
import { maxInvoiceTextLength, parseDraftInput } from "./input.ts";
import {
  draftModalDataSchema,
  memberInteractionSchema,
} from "./interaction.ts";
import {
  createDraftText,
  createInputErrorText,
  noPaymentMethodText,
} from "./message.ts";

const maxAmountInputLength = String(Number.MAX_SAFE_INTEGER).length;

// NOTE: 最短の表記「2027/1/1」と最長の表記「2027-01-15」の字数
const minDueDateInputLength = 8;
const maxDueDateInputLength = 10;

type InvoiceStore = typeof invoiceStore;

type PaymentMethodStore = typeof paymentMethodStore;

const createDraftModal = (): APIModalInteractionResponse => ({
  type: InteractionResponseType.Modal,
  data: {
    custom_id: createInvoiceCustomId,
    title: "請求を作成",
    components: [
      {
        type: ComponentType.Label,
        label: "タイトル",
        component: {
          type: ComponentType.TextInput,
          custom_id: titleCustomId,
          style: TextInputStyle.Short,
          required: true,
          max_length: maxInvoiceTextLength,
        },
      },
      {
        type: ComponentType.Label,
        label: "説明",
        component: {
          type: ComponentType.TextInput,
          custom_id: descriptionCustomId,
          style: TextInputStyle.Paragraph,
          required: false,
          max_length: maxInvoiceTextLength,
        },
      },
      {
        type: ComponentType.Label,
        label: "金額（円）",
        component: {
          type: ComponentType.TextInput,
          custom_id: amountCustomId,
          style: TextInputStyle.Short,
          required: true,
          max_length: maxAmountInputLength,
          placeholder: "5000",
        },
      },
      {
        type: ComponentType.Label,
        label: "期日",
        component: {
          type: ComponentType.TextInput,
          custom_id: dueDateCustomId,
          style: TextInputStyle.Short,
          required: true,
          min_length: minDueDateInputLength,
          max_length: maxDueDateInputLength,
          placeholder: "YYYY-MM-DD",
        },
      },
    ],
  },
});

export const createShowModalHandler = (
  { selectPaymentMethodNames }: Pick<PaymentMethodStore, "selectPaymentMethodNames">,
): CommandHandler => async ({ interaction, env }) => {
  const { guildId, creatorId } = memberInteractionSchema.parse(interaction);
  if (interaction.channel.type === ChannelType.PrivateThread) {
    return createEphemeralMessage({
      content: "プライベートスレッドでは請求を作成できません",
    });
  }

  const names = await selectPaymentMethodNames(env.DB, {
    guildId,
    userId: creatorId,
  });
  if (names.length === 0) {
    return createEphemeralMessage({ content: noPaymentMethodText });
  }

  return createDraftModal();
};

export const createDraftModalHandler = (
  { insertDraftInvoice }: Pick<InvoiceStore, "insertDraftInvoice">,
): ModalHandler => async ({ interaction, env }) => {
  const member = memberInteractionSchema.parse(interaction);
  const input = draftModalDataSchema.parse(interaction.data);

  const result = parseDraftInput(input);
  if (!result.success) {
    return createEphemeralMessage({
      content: createInputErrorText(result.errors),
    });
  }

  const id = await insertDraftInvoice(env.DB, { ...member, ...result.content });

  return createEphemeralComponentsMessage([
    {
      type: ComponentType.TextDisplay,
      content: createDraftText(result.content),
    },
    {
      type: ComponentType.ActionRow,
      components: [
        {
          type: ComponentType.Button,
          style: ButtonStyle.Primary,
          label: "続ける",
          custom_id: `${continueInvoiceCustomId}:${id.toHex()}`,
        },
      ],
    },
  ]);
};
