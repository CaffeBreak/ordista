import { ComponentType } from "discord-api-types/v10";
import { z } from "zod";

import type { TargetState, ViewerRole } from "../../db/viewer-invoices.ts";

import {
  completedOptionName,
  roleOptionName,
  stateOptionName,
} from "./definition.ts";
import { invoiceIdSchema } from "./interaction.ts";

const viewerSchema = z.object({
  guild_id: z.string(),
  member: z.object({ user: z.object({ id: z.string() }) }),
});

const roleSchema = z.enum(["creator", "target"])
  .optional()
  .transform((role): ViewerRole[] => (
    role === undefined ? ["creator", "target"] : [role]
  ));

const statesByOption = {
  unconfirmed: ["unpaid", "paid"],
  unpaid: ["unpaid"],
  paid: ["paid"],
  confirmed: ["confirmed"],
} satisfies Record<string, TargetState[]>;

const stateSchema = z.enum(["unconfirmed", "unpaid", "paid", "confirmed"])
  .optional()
  .transform((state): TargetState[] => (
    state === undefined
      ? ["unpaid", "paid", "confirmed"]
      : statesByOption[state]
  ));

const completedSchema = z.enum(["exclude", "include"])
  .optional()
  .transform((completed) => completed === "include");

export const listInteractionSchema = viewerSchema.extend({
  data: z.object({
    options: z.tuple([
      z.object({
        options: z.array(z.object({ name: z.string(), value: z.string() }))
          .default([])
          .transform((options) => Object.fromEntries(
            options.map(({ name, value }) => [name, value]),
          ))
          .pipe(z.object({
            [roleOptionName]: roleSchema,
            [stateOptionName]: stateSchema,
            [completedOptionName]: completedSchema,
          })),
      }),
    ]),
  }),
}).transform(({ guild_id: guildId, member, data: { options: [list] } }) => ({
  guildId,
  userId: member.user.id,
  roles: list.options.role,
  states: list.options.state,
  includesCompleted: list.options.completed,
}));

export const viewInteractionSchema = viewerSchema.extend({
  data: z.object({
    component_type: z.literal(ComponentType.StringSelect),
    values: z.tuple([invoiceIdSchema]),
  }),
}).transform(({ member, data }) => ({
  userId: member.user.id,
  id: data.values[0],
}));
