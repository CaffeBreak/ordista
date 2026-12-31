import { verifyKey } from "discord-interactions";
import { Hono } from "hono";

import type { InteractionHandlers } from "./interactions/dispatch.ts";

import { dispatchInteraction } from "./interactions/dispatch.ts";
import { isInteraction } from "./interactions/schema.ts";

export const createApp = (
  handlers: InteractionHandlers,
): Hono<{ Bindings: Env; }> => {
  const app = new Hono<{ Bindings: Env; }>();

  app.post("/interactions", async (c) => {
    const signature = c.req.header("X-Signature-Ed25519");
    const timestamp = c.req.header("X-Signature-Timestamp");
    if (signature === undefined || timestamp === undefined) {
      return c.body(null, 401);
    }

    const isVerified = await verifyKey(
      await c.req.arrayBuffer(),
      signature,
      timestamp,
      c.env.DISCORD_PUBLIC_KEY,
    );
    if (!isVerified) {
      return c.body(null, 401);
    }

    const interaction: unknown = await c.req.json().catch(() => undefined);
    if (!isInteraction(interaction)) {
      return c.body(null, 400);
    }

    const response = await dispatchInteraction(
      { interaction, env: c.env, executionCtx: c.executionCtx },
      handlers,
    );

    return response === undefined ? c.notFound() : c.json(response);
  });

  return app;
};
