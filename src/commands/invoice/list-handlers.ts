import type * as viewerInvoiceStore from "../../db/viewer-invoices.ts";
import type {
  CommandHandler,
  ComponentHandler,
} from "../../interactions/dispatch.ts";

import {
  createEphemeralComponentsMessage,
  createEphemeralMessage,
} from "../../interactions/ephemeral-message.ts";

import { createInvoiceComponents } from "./detail-message.ts";
import {
  listInteractionSchema,
  viewInteractionSchema,
} from "./list-interaction.ts";
import {
  createInvoiceListComponents,
  maxListedInvoices,
} from "./list-message.ts";
import { cancelledInvoiceText } from "./message.ts";

type ViewerInvoiceStore = typeof viewerInvoiceStore;

export const createListHandler = (
  { selectViewerInvoices }: Pick<ViewerInvoiceStore, "selectViewerInvoices">,
): CommandHandler => async ({ interaction, env }) => {
  const filter = listInteractionSchema.parse(interaction);

  const invoices = await selectViewerInvoices(env.DB, {
    ...filter,
    // NOTE: 上限を超える請求の有無を判定するため1件多く取得
    limit: maxListedInvoices + 1,
  });

  return createEphemeralComponentsMessage(
    createInvoiceListComponents(invoices, filter.userId),
  );
};

export const createViewSelectHandler = (
  { selectViewerInvoice }: Pick<ViewerInvoiceStore, "selectViewerInvoice">,
): ComponentHandler => async ({ interaction, env }) => {
  const viewer = viewInteractionSchema.parse(interaction);

  const invoice = await selectViewerInvoice(env.DB, viewer);
  // NOTE: 一覧には有効な請求だけがあるため、見つからない請求は取り消し済み
  if (invoice === undefined) {
    return createEphemeralMessage({ content: cancelledInvoiceText });
  }

  return createEphemeralComponentsMessage(
    createInvoiceComponents(invoice, viewer.userId),
  );
};
