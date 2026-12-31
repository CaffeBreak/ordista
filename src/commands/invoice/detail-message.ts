import type {
  APIButtonComponentWithCustomId,
  APIMessageTopLevelComponent,
  APITextDisplayComponent,
} from "discord-api-types/v10";

import { ButtonStyle, ComponentType } from "discord-api-types/v10";

import type { ViewerInvoice } from "../../db/viewer-invoices.ts";

import {
  cancelInvoiceCustomId,
  confirmPaymentCustomId,
  rejectPaymentCustomId,
  reportInvoiceCustomId,
} from "./definition.ts";
import { createInvoiceText } from "./message.ts";
import { createTargetLines, createViewerLines } from "./state-text.ts";

const createButtons = (
  { id, creatorId, targets }: ViewerInvoice,
  viewerId: string,
): APIButtonComponentWithCustomId[] => {
  if (creatorId === viewerId) {
    const hasPaidTarget = targets.some(({ state }) => state === "paid");

    const reviewButtons: APIButtonComponentWithCustomId[] = [
      {
        type: ComponentType.Button,
        style: ButtonStyle.Primary,
        label: "確認済みにする",
        custom_id: `${confirmPaymentCustomId}:${id.toHex()}`,
      },
      {
        type: ComponentType.Button,
        style: ButtonStyle.Secondary,
        label: "差し戻す",
        custom_id: `${rejectPaymentCustomId}:${id.toHex()}`,
      },
    ];

    return [
      ...(hasPaidTarget ? reviewButtons : []),
      {
        type: ComponentType.Button,
        style: ButtonStyle.Danger,
        label: "請求を取り消す",
        custom_id: `${cancelInvoiceCustomId}:${id.toHex()}`,
      },
    ];
  }

  const isReportable = targets.some(
    ({ userId, state }) => userId === viewerId && state === "unpaid",
  );

  return isReportable
    ? [
      {
        type: ComponentType.Button,
        style: ButtonStyle.Primary,
        label: "支払いを報告",
        custom_id: `${reportInvoiceCustomId}:${id.toHex()}`,
      },
    ]
    : [];
};

export const createInvoiceTextDisplay = (
  invoice: ViewerInvoice,
  viewerId: string,
): APITextDisplayComponent => {
  const { creatorId, groupName, targets } = invoice;
  const stateLines = creatorId === viewerId
    ? [
      ...createTargetLines(targets, "unpaid"),
      ...createTargetLines(targets, "paid"),
      ...createTargetLines(targets, "confirmed"),
    ]
    : createViewerLines(invoice, viewerId);

  return {
    type: ComponentType.TextDisplay,
    content: [
      createInvoiceText(invoice),
      `グループ：${groupName}`,
      "",
      ...stateLines,
    ].join("\n"),
  };
};

export const createInvoiceComponents = (
  invoice: ViewerInvoice,
  viewerId: string,
): APIMessageTopLevelComponent[] => {
  const text = createInvoiceTextDisplay(invoice, viewerId);
  const buttons = createButtons(invoice, viewerId);

  return buttons.length === 0
    ? [text]
    : [text, { type: ComponentType.ActionRow, components: buttons }];
};
