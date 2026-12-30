import { createApp } from "./app.ts";
import {
  createAddHandler,
  createEditHandler,
  createListHandler,
  createNameAutocompleteHandler,
  createRemoveHandler,
} from "./commands/invoice-settings/handlers.ts";
import * as guildPaymentMethodStore from "./db/guild-payment-methods.ts";

const nameAutocompleteHandler = createNameAutocompleteHandler(
  guildPaymentMethodStore,
);

const app = createApp({
  commands: {
    "invoice-settings payment-method add": createAddHandler(
      guildPaymentMethodStore,
    ),
    "invoice-settings payment-method remove": createRemoveHandler(
      guildPaymentMethodStore,
    ),
    "invoice-settings payment-method edit": createEditHandler(
      guildPaymentMethodStore,
    ),
    "invoice-settings payment-method list": createListHandler(
      guildPaymentMethodStore,
    ),
  },
  autocompletes: {
    "invoice-settings payment-method remove": nameAutocompleteHandler,
    "invoice-settings payment-method edit": nameAutocompleteHandler,
  },
  components: {},
  modals: {},
});

export default {
  fetch: app.fetch,
  scheduled(): void {},
} satisfies ExportedHandler<Env>;
