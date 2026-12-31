import { createApp } from "./app.ts";
import {
  registerPaymentMethodCustomId,
} from "./commands/invoice-settings/definition.ts";
import * as invoiceSettings from "./commands/invoice-settings/handlers.ts";
import * as invoiceSettingsList from "./commands/invoice-settings/list-handlers.ts";
import * as invoiceCancel from "./commands/invoice/cancel-handlers.ts";
import {
  cancelInvoiceCustomId,
  confirmCancellationCustomId,
  confirmPaymentCustomId,
  continueInvoiceCustomId,
  createInvoiceCustomId,
  dismissCancellationCustomId,
  rejectPaymentCustomId,
  reportInvoiceCustomId,
  viewInvoiceCustomId,
} from "./commands/invoice/definition.ts";
import * as invoice from "./commands/invoice/handlers.ts";
import * as invoiceList from "./commands/invoice/list-handlers.ts";
import * as invoiceReport from "./commands/invoice/report-handlers.ts";
import * as invoiceReview from "./commands/invoice/review-handlers.ts";
import * as invoiceSelection from "./commands/invoice/selection-handlers.ts";
import * as paymentMethod from "./commands/payment-method/handlers.ts";
import * as dueInvoiceStore from "./db/due-invoices.ts";
import * as guildPaymentMethodStore from "./db/guild-payment-methods.ts";
import * as invoiceTargetStore from "./db/invoice-targets.ts";
import * as invoiceStore from "./db/invoices.ts";
import * as paymentMethodStore from "./db/payment-methods.ts";
import * as viewerInvoiceStore from "./db/viewer-invoices.ts";
import * as discordMessages from "./discord/messages.ts";
import * as discordThreads from "./discord/threads.ts";
import { createScheduledHandler } from "./scheduled.ts";

const stores = {
  ...guildPaymentMethodStore,
  ...invoiceStore,
  ...invoiceTargetStore,
  ...paymentMethodStore,
  ...viewerInvoiceStore,
};

const guildNameAutocompleteHandler = invoiceSettings
  .createNameAutocompleteHandler(stores);

const app = createApp({
  commands: {
    "invoice create": invoice.createShowModalHandler(stores),
    "invoice list": invoiceList.createListHandler(stores),
    "invoice-settings payment-method add": invoiceSettings.createAddHandler(
      stores,
    ),
    "invoice-settings payment-method remove": invoiceSettings
      .createRemoveHandler(stores),
    "invoice-settings payment-method edit": invoiceSettings.createEditHandler(
      stores,
    ),
    "invoice-settings payment-method list": invoiceSettingsList
      .createListHandler(stores),
    "payment-method add": paymentMethod.createAddHandler(stores),
    "payment-method remove": paymentMethod.createRemoveHandler(stores),
    "payment-method list": paymentMethod.createListHandler(stores),
  },
  autocompletes: {
    "invoice-settings payment-method remove": guildNameAutocompleteHandler,
    "invoice-settings payment-method edit": guildNameAutocompleteHandler,
    "payment-method add": paymentMethod.createAddAutocompleteHandler(stores),
    "payment-method remove": paymentMethod.createRemoveAutocompleteHandler(
      stores,
    ),
  },
  components: {
    [cancelInvoiceCustomId]: invoiceCancel.createCancelButtonHandler(stores),
    [confirmCancellationCustomId]: invoiceCancel
      .createConfirmCancellationButtonHandler({
        ...stores,
        ...discordMessages,
        ...discordThreads,
      }),
    [confirmPaymentCustomId]: invoiceReview.createReviewButtonHandler(
      stores,
      "confirm",
    ),
    [continueInvoiceCustomId]: invoiceSelection
      .createContinueButtonHandler(stores),
    [dismissCancellationCustomId]: invoiceCancel
      .createDismissCancellationButtonHandler(stores),
    [rejectPaymentCustomId]: invoiceReview.createReviewButtonHandler(
      stores,
      "reject",
    ),
    [reportInvoiceCustomId]: invoiceReport.createReportButtonHandler(stores),
    [viewInvoiceCustomId]: invoiceList.createViewSelectHandler(stores),
    [registerPaymentMethodCustomId]: invoiceSettingsList
      .createRegisterButtonHandler(stores),
  },
  modals: {
    [confirmPaymentCustomId]: invoiceReview.createReviewModalHandler(
      stores,
      "confirm",
    ),
    [continueInvoiceCustomId]: invoiceSelection.createSelectionModalHandler({
      ...stores,
      ...discordMessages,
      ...discordThreads,
    }),
    [createInvoiceCustomId]: invoice.createDraftModalHandler(stores),
    [rejectPaymentCustomId]: invoiceReview.createReviewModalHandler(
      stores,
      "reject",
    ),
    [reportInvoiceCustomId]: invoiceReport.createReportModalHandler(stores),
    [registerPaymentMethodCustomId]: invoiceSettingsList
      .createRegisterModalHandler(stores),
  },
});

export default {
  fetch: app.fetch,
  scheduled: createScheduledHandler({
    ...stores,
    ...dueInvoiceStore,
    ...discordMessages,
  }),
} satisfies ExportedHandler<Env>;
