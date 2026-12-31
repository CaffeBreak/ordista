import type {
  APIInteractionResponseUpdateMessage,
  APIMessageTopLevelComponent,
} from "discord-api-types/v10";

import {
  ComponentType,
  InteractionResponseType,
  MessageFlags,
} from "discord-api-types/v10";

import type { ViewerInvoice } from "../../db/viewer-invoices.ts";

import { createInvoiceComponents } from "./detail-message.ts";
import { cancelledInvoiceText } from "./message.ts";

export const createUpdateResponse = (
  components: APIMessageTopLevelComponent[],
): APIInteractionResponseUpdateMessage => ({
  type: InteractionResponseType.UpdateMessage,
  data: {
    components,
    flags: MessageFlags.IsComponentsV2,
    allowed_mentions: { parse: [] },
  },
});

export const createTextUpdateResponse = (
  content: string,
): APIInteractionResponseUpdateMessage => createUpdateResponse([
  { type: ComponentType.TextDisplay, content },
]);

export const createInvoiceUpdateResponse = (
  invoice: ViewerInvoice | undefined,
  viewerId: string,
  resultText?: string,
): APIInteractionResponseUpdateMessage => {
  // NOTE: 操作のボタンは有効な請求だけに表示するため、見つからない場合は取り消し済みとして扱う
  if (invoice === undefined) {
    return createTextUpdateResponse(cancelledInvoiceText);
  }

  return createUpdateResponse([
    ...(resultText === undefined
      ? []
      : [{ type: ComponentType.TextDisplay, content: resultText } as const]),
    ...createInvoiceComponents(invoice, viewerId),
  ]);
};
