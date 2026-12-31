import { createApp } from "./app.ts";

const app = createApp({
  commands: {},
  autocompletes: {},
  components: {},
  modals: {},
});

export default {
  fetch: app.fetch,
  scheduled(): void {},
} satisfies ExportedHandler<Env>;
