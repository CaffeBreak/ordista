import type { APIModalInteractionResponse } from "discord-api-types/v10";

import {
  ChannelType,
  ComponentType,
  InteractionResponseType,
} from "discord-api-types/v10";

import type * as invoiceStore from "../../db/invoices.ts";
import type * as paymentMethodStore from "../../db/payment-methods.ts";
import type * as discordThreads from "../../discord/threads.ts";
import type {
  ComponentHandler,
  ModalHandler,
} from "../../interactions/dispatch.ts";

import type { PublishDependencies } from "./publish.ts";

import { isMissingPermissionError } from "../../discord/rest.ts";
import { createEphemeralMessage } from "../../interactions/ephemeral-message.ts";

import {
  continueInvoiceCustomId,
  groupCustomId,
  paymentMethodsCustomId,
  targetsCustomId,
} from "./definition.ts";
import {
  invoiceIdSchema,
  memberInteractionSchema,
  selectionInteractionSchema,
} from "./interaction.ts";
import {
  createInvoiceMessageText,
  createSelectionErrorText,
  createStatusMessage,
  draftNotFoundText,
  missingPermissionText,
  noPaymentMethodText,
} from "./message.ts";
import { publishInvoice } from "./publish.ts";
import { findSelectionErrors } from "./selection.ts";

// NOTE: User Selectで選択できる人数の上限
const maxTargets = 25;

type InvoiceStore = typeof invoiceStore;

type PaymentMethodStore = typeof paymentMethodStore;

type ContinueStore = & Pick<InvoiceStore, "selectDraftInvoice" | "selectGroupNames">
  & Pick<PaymentMethodStore, "selectPaymentMethodNames">;

type SelectionDependencies = & Pick<InvoiceStore, "selectDraftInvoice">
  & Pick<typeof discordThreads, "getThreadMemberIds">
  & PublishDependencies;

const toOptions = (names: string[]) => names.map(
  (name) => ({ label: name, value: name }),
);

const createSelectionModal = (
  { customId, isPrivateThread, paymentMethodNames, groupNames }: {
    customId: string;
    isPrivateThread: boolean;
    paymentMethodNames: string[];
    groupNames: string[];
  },
): APIModalInteractionResponse => {
  const groupLabel = {
    type: ComponentType.Label,
    label: "グループ",
    description: "選択しない場合はチャンネル名がグループになります",
    component: {
      type: ComponentType.StringSelect,
      custom_id: groupCustomId,
      required: false,
      min_values: 0,
      max_values: 1,
      options: toOptions(groupNames),
    },
  } as const;

  return {
    type: InteractionResponseType.Modal,
    data: {
      custom_id: customId,
      title: "請求先と支払い方法を入力",
      components: [
        {
          type: ComponentType.Label,
          label: "請求先",
          description: isPrivateThread
            ? "このスレッドの参加者だけを指定できます"
            : "この場所を閲覧できる人だけを指定できます",
          component: {
            type: ComponentType.UserSelect,
            custom_id: targetsCustomId,
            required: true,
            min_values: 1,
            max_values: maxTargets,
          },
        },
        {
          type: ComponentType.Label,
          label: "支払い方法",
          component: {
            type: ComponentType.StringSelect,
            custom_id: paymentMethodsCustomId,
            required: true,
            min_values: 1,
            max_values: paymentMethodNames.length,
            options: toOptions(paymentMethodNames),
          },
        },
        ...(groupNames.length > 0 ? [groupLabel] : []),
      ],
    },
  };
};

export const createContinueButtonHandler = (
  {
    selectDraftInvoice,
    selectPaymentMethodNames,
    selectGroupNames,
  }: ContinueStore,
): ComponentHandler => async ({ interaction, env, argument }) => {
  const id = invoiceIdSchema.parse(argument);
  const { guildId, creatorId } = memberInteractionSchema.parse(interaction);

  const [draft, paymentMethodNames, groupNames] = await Promise.all([
    selectDraftInvoice(env.DB, id),
    selectPaymentMethodNames(env.DB, { guildId, userId: creatorId }),
    selectGroupNames(env.DB, guildId),
  ]);
  if (draft === undefined) {
    return createEphemeralMessage({ content: draftNotFoundText });
  }
  if (paymentMethodNames.length === 0) {
    return createEphemeralMessage({ content: noPaymentMethodText });
  }

  return createSelectionModal({
    customId: `${continueInvoiceCustomId}:${id.toHex()}`,
    isPrivateThread: interaction.channel.type === ChannelType.PrivateThread,
    paymentMethodNames,
    groupNames,
  });
};

export const createSelectionModalHandler = (
  dependencies: SelectionDependencies,
): ModalHandler => async ({ interaction, env, executionCtx, argument }) => {
  const id = invoiceIdSchema.parse(argument);
  const { creatorId } = memberInteractionSchema.parse(interaction);
  const selection = selectionInteractionSchema.parse(interaction);
  const {
    channelId,
    isPrivateThread,
    groupName,
    paymentMethodNames,
    targets,
  } = selection;

  const draft = await dependencies.selectDraftInvoice(env.DB, id);
  if (draft === undefined) {
    return createEphemeralMessage({ content: draftNotFoundText });
  }

  let threadMemberIds: ReadonlySet<string> | undefined;
  if (isPrivateThread) {
    try {
      threadMemberIds = await dependencies
        .getThreadMemberIds(env.DISCORD_TOKEN, channelId);
    } catch (error) {
      if (!isMissingPermissionError(error)) {
        throw error;
      }

      console.error(error);

      return createEphemeralMessage({ content: missingPermissionText });
    }
  }

  const messageText = createInvoiceMessageText({
    content: draft,
    creatorId,
    groupName,
    paymentMethodNames,
    targetIds: targets.map(({ userId }) => userId),
  });
  const errors = findSelectionErrors({
    creatorId,
    targets,
    messageText,
    threadMemberIds,
  });
  if (errors.length > 0) {
    return createEphemeralMessage({
      content: createSelectionErrorText(errors),
    });
  }

  // NOTE: Discordは3秒以内の応答を求めるため請求メッセージの投稿は応答の後に実行
  executionCtx.waitUntil(publishInvoice(dependencies, env, {
    id,
    channelId,
    interactionToken: interaction.token,
    messageText,
    groupName,
    paymentMethodNames,
    targets: targets.map(({ userId, displayName }) => ({
      userId,
      displayName,
    })),
  }));

  return {
    type: InteractionResponseType.UpdateMessage,
    data: createStatusMessage("請求を作成しています"),
  };
};
