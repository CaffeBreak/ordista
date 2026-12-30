import { Hono } from "hono";

const app = new Hono<{ Bindings: Env; }>();

export default {
  fetch: app.fetch,
  scheduled(): void {},
} satisfies ExportedHandler<Env>;
