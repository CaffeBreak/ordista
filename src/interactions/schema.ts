import type { APIInteraction } from "discord-api-types/v10";

import {
  ApplicationCommandOptionType,
  InteractionType,
} from "discord-api-types/v10";
import { z } from "zod";

const subcommandSchema = z.object({
  type: z.literal(ApplicationCommandOptionType.Subcommand),
  name: z.string(),
});

const subcommandGroupSchema = z.object({
  type: z.literal(ApplicationCommandOptionType.SubcommandGroup),
  name: z.string(),
  options: z.array(subcommandSchema),
});

const subcommandTypeSchema = z.union([
  subcommandSchema.shape.type,
  subcommandGroupSchema.shape.type,
]);

const parameterSchema = z.object({
  type: z.int().refine((type) => !subcommandTypeSchema.validate(type)),
});

const commandInteractionSchema = z.object({
  type: z.literal([
    InteractionType.ApplicationCommand,
    InteractionType.ApplicationCommandAutocomplete,
  ]),
  data: z.object({
    type: z.int(),
    name: z.string(),
    options: z.array(
      z.union([subcommandSchema, subcommandGroupSchema, parameterSchema]),
    ).optional(),
  }),
});

const customIdInteractionSchema = z.object({
  type: z.literal([
    InteractionType.MessageComponent,
    InteractionType.ModalSubmit,
  ]),
  data: z.object({ custom_id: z.string() }),
});

const typeWithDataSchema = z.union([
  commandInteractionSchema.shape.type,
  customIdInteractionSchema.shape.type,
]);

const typeOnlyInteractionSchema = z.object({
  type: z.int().refine((type) => !typeWithDataSchema.validate(type)),
});

const interactionSchema = z.union([
  commandInteractionSchema,
  customIdInteractionSchema,
  typeOnlyInteractionSchema,
]);

export const isInteraction = (value: unknown): value is APIInteraction => {
  return interactionSchema.validate(value);
};
