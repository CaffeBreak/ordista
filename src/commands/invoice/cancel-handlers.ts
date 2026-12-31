import type { RESTPatchAPIChannelMessageJSONBody } from "discord-api-types/v10";

import {
  ButtonStyle,
  ComponentType,
  MessageFlags,
} from "discord-api-types/v10";

import type * as invoiceTargetStore from "../../db/invoice-targets.ts";
import type * as invoiceStore from "../../db/invoices.ts";
import type * as viewerInvoiceStore from "../../db/viewer-invoices.ts";
import type { ViewerInvoice } from "../../db/viewer-invoices.ts";
import type * as discordMessages from "../../discord/messages.ts";
import type * as discordThreads from "../../discord/threads.ts";
import type { ComponentHandler } from "../../interactions/dispatch.ts";

import { isArchivedThreadError } from "../../discord/rest.ts";

import {
  confirmCancellationCustomId,
  dismissCancellationCustomId,
} from "./definition.ts";
import { createInvoiceTextDisplay } from "./detail-message.ts";
import { invoiceIdSchema, memberInteractionSchema } from "./interaction.ts";
import { cancelledInvoiceText, createInvoiceMessageText } from "./message.ts";
import {
  createInvoiceUpdateResponse,
  createTextUpdateResponse,
  createUpdateResponse,
} from "./update-response.ts";

type ViewerInvoiceStore = Pick<typeof viewerInvoiceStore, "selectViewerInvoice">;

type RewriteDependencies = & Pick<typeof discordMessages, "updateChannelMessage">
  & Pick<typeof discordThreads, "unarchiveThread">;

type CancelDependencies = & ViewerInvoiceStore
  & Pick<typeof invoiceStore, "cancelInvoice">
  & Pick<typeof invoiceTargetStore, "selectInvoicePaymentMethodNames">
  & RewriteDependencies;

const createCancelledMessage = (
  invoice: ViewerInvoice,
  paymentMethodNames: string[],
): RESTPatchAPIChannelMessageJSONBody => {
  const { creatorId, groupName, targets } = invoice;
  const messageText = createInvoiceMessageText({
    content: invoice,
    creatorId,
    groupName,
    paymentMethodNames,
    targetIds: targets.map(({ userId }) => userId),
  });

  return {
    // NOTE: 本文の上限（2000字）を超え得るため、本文を上限が4000字のText Displayへ置き換え
    content: null,
    embeds: [],
    components: [
      {
        type: ComponentType.TextDisplay,
        content: `${cancelledInvoiceText}\n\n${messageText}`,
      },
    ],
    flags: MessageFlags.IsComponentsV2,
    allowed_mentions: { parse: [] },
  };
};

const rewriteInvoiceMessage = async (
  { updateChannelMessage, unarchiveThread }: RewriteDependencies,
  botToken: string,
  update: Parameters<RewriteDependencies["updateChannelMessage"]>[1],
): Promise<void> => {
  try {
    await updateChannelMessage(botToken, update);
  } catch (error) {
    if (!isArchivedThreadError(error)) {
      throw error;
    }

    await unarchiveThread(botToken, update.channelId);
    await updateChannelMessage(botToken, update);
  }
};

export const createCancelButtonHandler = (
  { selectViewerInvoice }: ViewerInvoiceStore,
): ComponentHandler => async ({ interaction, env, argument }) => {
  const id = invoiceIdSchema.parse(argument);
  const { creatorId } = memberInteractionSchema.parse(interaction);

  const invoice = await selectViewerInvoice(env.DB, { id, userId: creatorId });
  if (invoice === undefined) {
    return createInvoiceUpdateResponse(invoice, creatorId);
  }

  return createUpdateResponse([
    {
      type: ComponentType.TextDisplay,
      content: "この請求を取り消しますか。取り消した請求は元に戻せません",
    },
    createInvoiceTextDisplay(invoice, creatorId),
    {
      type: ComponentType.ActionRow,
      components: [
        {
          type: ComponentType.Button,
          style: ButtonStyle.Danger,
          label: "取り消す",
          custom_id: `${confirmCancellationCustomId}:${id.toHex()}`,
        },
        {
          type: ComponentType.Button,
          style: ButtonStyle.Secondary,
          label: "戻る",
          custom_id: `${dismissCancellationCustomId}:${id.toHex()}`,
        },
      ],
    },
  ]);
};

export const createDismissCancellationButtonHandler = (
  { selectViewerInvoice }: ViewerInvoiceStore,
): ComponentHandler => async ({ interaction, env, argument }) => {
  const id = invoiceIdSchema.parse(argument);
  const { creatorId } = memberInteractionSchema.parse(interaction);

  return createInvoiceUpdateResponse(
    await selectViewerInvoice(env.DB, { id, userId: creatorId }),
    creatorId,
  );
};

export const createConfirmCancellationButtonHandler = (
  dependencies: CancelDependencies,
): ComponentHandler => async (
  { interaction, env, executionCtx, argument },
) => {
  const id = invoiceIdSchema.parse(argument);
  const { creatorId } = memberInteractionSchema.parse(interaction);

  const [invoice, paymentMethodNames] = await Promise.all([
    dependencies.selectViewerInvoice(env.DB, { id, userId: creatorId }),
    dependencies.selectInvoicePaymentMethodNames(env.DB, id),
  ]);
  const isCancelled = await dependencies
    .cancelInvoice(env.DB, { id, creatorId });
  if (invoice === undefined || !isCancelled) {
    return createTextUpdateResponse(cancelledInvoiceText);
  }

  // NOTE: 請求メッセージの書き換えに失敗しても取り消しは有効なため、エラーの記録だけを実行
  executionCtx.waitUntil(
    rewriteInvoiceMessage(dependencies, env.DISCORD_TOKEN, {
      channelId: invoice.channelId,
      messageId: invoice.messageId,
      message: createCancelledMessage(invoice, paymentMethodNames),
    }).catch((error: unknown) => {
      console.error(error);
    }),
  );

  return createTextUpdateResponse("請求を取り消しました");
};
