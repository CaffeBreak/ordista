import { createApp } from "./app.ts";
import * as invoiceSettings from "./commands/invoice-settings/handlers.ts";
import * as paymentMethod from "./commands/payment-method/handlers.ts";
import * as guildPaymentMethodStore from "./db/guild-payment-methods.ts";
import * as paymentMethodStore from "./db/payment-methods.ts";

const stores = { ...guildPaymentMethodStore, ...paymentMethodStore };

const guildNameAutocompleteHandler = invoiceSettings
  .createNameAutocompleteHandler(stores);

const app = createApp({
  commands: {
    "invoice-settings payment-method add": invoiceSettings.createAddHandler(
      stores,
    ),
    "invoice-settings payment-method remove": invoiceSettings
      .createRemoveHandler(stores),
    "invoice-settings payment-method edit": invoiceSettings.createEditHandler(
      stores,
    ),
    "invoice-settings payment-method list": invoiceSettings.createListHandler(
      stores,
    ),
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
  components: {},
  modals: {},
});

export default {
  fetch: app.fetch,
  scheduled(): void {},
} satisfies ExportedHandler<Env>;
