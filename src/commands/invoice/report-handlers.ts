import type { APIModalInteractionResponse } from "discord-api-types/v10";

import { ComponentType, InteractionResponseType } from "discord-api-types/v10";

import type * as invoiceTargetStore from "../../db/invoice-targets.ts";
import type {
  ComponentHandler,
  ModalHandler,
} from "../../interactions/dispatch.ts";

import { createEphemeralMessage } from "../../interactions/ephemeral-message.ts";

import { paidMethodCustomId, reportInvoiceCustomId } from "./definition.ts";
import {
  invoiceIdSchema,
  reporterInteractionSchema,
  reportModalDataSchema,
} from "./interaction.ts";
import { createInvoiceTargetStateText } from "./message.ts";

type InvoiceTargetStore = typeof invoiceTargetStore;

type ReportButtonStore = Pick<
  InvoiceTargetStore,
  "selectInvoicePaymentMethodNames" | "selectInvoiceTargetState"
>;

type ReportModalStore = Pick<
  InvoiceTargetStore,
  "selectInvoiceTargetState" | "updateUnpaidTargetToPaid"
>;

const createReportModal = (
  invoiceId: Uint8Array,
  paymentMethodNames: string[],
): APIModalInteractionResponse => ({
  type: InteractionResponseType.Modal,
  data: {
    custom_id: `${reportInvoiceCustomId}:${invoiceId.toHex()}`,
    title: "支払いを報告",
    components: [
      {
        type: ComponentType.Label,
        label: "支払い方法",
        component: {
          type: ComponentType.StringSelect,
          custom_id: paidMethodCustomId,
          required: true,
          min_values: 1,
          max_values: 1,
          options: paymentMethodNames.map(
            (name) => ({ label: name, value: name }),
          ),
        },
      },
    ],
  },
});

export const createReportButtonHandler = (
  {
    selectInvoicePaymentMethodNames,
    selectInvoiceTargetState,
  }: ReportButtonStore,
): ComponentHandler => async ({ interaction, env, argument }) => {
  const invoiceId = invoiceIdSchema.parse(argument);
  const { userId } = reporterInteractionSchema.parse(interaction);

  const [state, paymentMethodNames] = await Promise.all([
    selectInvoiceTargetState(env.DB, { invoiceId, userId }),
    selectInvoicePaymentMethodNames(env.DB, invoiceId),
  ]);
  const isReportable = state?.invoiceStatus === "active"
    && state.targetState === "unpaid";
  if (!isReportable) {
    return createEphemeralMessage({
      content: createInvoiceTargetStateText(state),
    });
  }

  return createReportModal(invoiceId, paymentMethodNames);
};

export const createReportModalHandler = (
  { selectInvoiceTargetState, updateUnpaidTargetToPaid }: ReportModalStore,
): ModalHandler => async ({ interaction, env, argument }) => {
  const invoiceId = invoiceIdSchema.parse(argument);
  const { userId } = reporterInteractionSchema.parse(interaction);
  const paidMethodName = reportModalDataSchema.parse(interaction.data);

  const isUpdated = await updateUnpaidTargetToPaid(env.DB, {
    invoiceId,
    userId,
    paidMethodName,
  });
  if (!isUpdated) {
    const state = await selectInvoiceTargetState(env.DB, { invoiceId, userId });

    return createEphemeralMessage({
      content: createInvoiceTargetStateText(state),
    });
  }

  return createEphemeralMessage({
    content: `支払いを報告しました（支払い方法：${paidMethodName}）`,
  });
};
