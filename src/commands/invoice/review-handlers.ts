import type {
  APIInteractionResponseUpdateMessage,
  APIModalInteractionResponse,
} from "discord-api-types/v10";

import {
  ComponentType,
  InteractionResponseType,
  MessageFlags,
} from "discord-api-types/v10";

import type * as invoiceTargetStore from "../../db/invoice-targets.ts";
import type { ReviewedState } from "../../db/invoice-targets.ts";
import type * as viewerInvoiceStore from "../../db/viewer-invoices.ts";
import type {
  ViewerInvoice,
  ViewerInvoiceTarget,
} from "../../db/viewer-invoices.ts";
import type {
  ComponentHandler,
  ModalHandler,
} from "../../interactions/dispatch.ts";

import {
  confirmPaymentCustomId,
  rejectPaymentCustomId,
  targetsCustomId,
} from "./definition.ts";
import { createInvoiceComponents } from "./detail-message.ts";
import {
  invoiceIdSchema,
  memberInteractionSchema,
  reviewModalDataSchema,
} from "./interaction.ts";
import { cancelledInvoiceText, createStatusMessage } from "./message.ts";

interface Review {
  customId: string;
  reviewedState: ReviewedState;
  title: string;
  targetsLabel: string;
  resultSuffix: string;
}

type ReviewAction = "confirm" | "reject";

type ViewerInvoiceStore = Pick<typeof viewerInvoiceStore, "selectViewerInvoice">;

type InvoiceTargetStore = Pick<typeof invoiceTargetStore, "updatePaidTargets">;

const reviews = {
  confirm: {
    customId: confirmPaymentCustomId,
    reviewedState: "confirmed",
    title: "支払いを確認済みにする",
    targetsLabel: "確認済みにする請求先",
    resultSuffix: "人を確認済みにしました",
  },
  reject: {
    customId: rejectPaymentCustomId,
    reviewedState: "unpaid",
    title: "支払いの報告を差し戻す",
    targetsLabel: "未払いに戻す請求先",
    resultSuffix: "人の報告を差し戻しました",
  },
} satisfies Record<ReviewAction, Review>;

const createReviewModal = (
  { customId, title, targetsLabel }: Review,
  id: Uint8Array,
  paidTargets: ViewerInvoiceTarget[],
): APIModalInteractionResponse => ({
  type: InteractionResponseType.Modal,
  data: {
    custom_id: `${customId}:${id.toHex()}`,
    title,
    components: [
      {
        type: ComponentType.Label,
        label: targetsLabel,
        component: {
          type: ComponentType.StringSelect,
          custom_id: targetsCustomId,
          required: true,
          min_values: 1,
          max_values: paidTargets.length,
          options: paidTargets.map(
            ({ userId, displayName, paidMethodName }) => ({
              label: displayName,
              value: userId,
              ...(paidMethodName === null
                ? {}
                : { description: paidMethodName }),
            }),
          ),
        },
      },
    ],
  },
});

const createUpdateResponse = (
  invoice: ViewerInvoice | undefined,
  creatorId: string,
  resultText?: string,
): APIInteractionResponseUpdateMessage => {
  // NOTE: 確認・差し戻しのボタンは有効な請求だけに表示するため、見つからない場合は取り消し済みとして扱う
  if (invoice === undefined) {
    return {
      type: InteractionResponseType.UpdateMessage,
      data: createStatusMessage(cancelledInvoiceText),
    };
  }

  return {
    type: InteractionResponseType.UpdateMessage,
    data: {
      components: [
        ...(resultText === undefined
          ? []
          : [{
            type: ComponentType.TextDisplay,
            content: resultText,
          } as const]),
        ...createInvoiceComponents(invoice, creatorId),
      ],
      flags: MessageFlags.IsComponentsV2,
      allowed_mentions: { parse: [] },
    },
  };
};

const createResultText = (
  { resultSuffix }: Review,
  updatedCount: number,
  unchangedCount: number,
): string => [
  ...(updatedCount > 0 ? [`${updatedCount}${resultSuffix}`] : []),
  ...(unchangedCount > 0
    ? [`${unchangedCount}人は支払い状況が変わっていたため、変更しませんでした`]
    : []),
].join("\n");

export const createReviewButtonHandler = (
  { selectViewerInvoice }: ViewerInvoiceStore,
  action: ReviewAction,
): ComponentHandler => async ({ interaction, env, argument }) => {
  const id = invoiceIdSchema.parse(argument);
  const { creatorId } = memberInteractionSchema.parse(interaction);

  const invoice = await selectViewerInvoice(env.DB, { id, userId: creatorId });
  const paidTargets = (invoice?.targets ?? []).filter(
    ({ state }) => state === "paid",
  );
  if (paidTargets.length === 0) {
    return createUpdateResponse(invoice, creatorId);
  }

  return createReviewModal(reviews[action], id, paidTargets);
};

export const createReviewModalHandler = (
  { selectViewerInvoice, updatePaidTargets }: ViewerInvoiceStore
    & InvoiceTargetStore,
  action: ReviewAction,
): ModalHandler => async ({ interaction, env, argument }) => {
  const id = invoiceIdSchema.parse(argument);
  const { creatorId } = memberInteractionSchema.parse(interaction);
  const userIds = reviewModalDataSchema.parse(interaction.data);
  const review = reviews[action];

  const updatedCount = await updatePaidTargets(env.DB, {
    invoiceId: id,
    creatorId,
    userIds,
    state: review.reviewedState,
  });
  const invoice = await selectViewerInvoice(env.DB, { id, userId: creatorId });

  return createUpdateResponse(
    invoice,
    creatorId,
    createResultText(review, updatedCount, userIds.length - updatedCount),
  );
};
