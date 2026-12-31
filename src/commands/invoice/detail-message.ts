import type { APIMessageTopLevelComponent } from "discord-api-types/v10";

import { ButtonStyle, ComponentType } from "discord-api-types/v10";

import type { ViewerInvoice } from "../../db/viewer-invoices.ts";

import { reportInvoiceCustomId } from "./definition.ts";
import { createInvoiceText } from "./message.ts";
import { createTargetLines, createViewerLines } from "./state-text.ts";

export const createInvoiceComponents = (
  invoice: ViewerInvoice,
  viewerId: string,
): APIMessageTopLevelComponent[] => {
  const { id, creatorId, groupName, targets } = invoice;
  const isCreator = creatorId === viewerId;
  const isReportable = targets.some(
    ({ userId, state }) => userId === viewerId && state === "unpaid",
  );
  const stateLines = isCreator
    ? [
      ...createTargetLines(targets, "unpaid"),
      ...createTargetLines(targets, "paid"),
      ...createTargetLines(targets, "confirmed"),
    ]
    : createViewerLines(invoice, viewerId);
  const text: APIMessageTopLevelComponent = {
    type: ComponentType.TextDisplay,
    content: [
      createInvoiceText(invoice),
      `グループ：${groupName}`,
      "",
      ...stateLines,
    ].join("\n"),
  };
  if (!isReportable) {
    return [text];
  }

  return [
    text,
    {
      type: ComponentType.ActionRow,
      components: [
        {
          type: ComponentType.Button,
          style: ButtonStyle.Primary,
          label: "支払いを報告",
          custom_id: `${reportInvoiceCustomId}:${id.toHex()}`,
        },
      ],
    },
  ];
};
