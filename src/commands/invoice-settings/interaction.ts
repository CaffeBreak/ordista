import { z } from "zod";

const optionSchema = z.object({
  name: z.string(),
  value: z.string().trim(),
  focused: z.boolean().optional(),
});

const createSubcommandInteractionSchema = <Options extends z.ZodType>(
  optionsSchema: Options,
) => z.object({
  guild_id: z.string(),
  data: z.object({
    options: z.tuple([
      z.object({
        options: z.tuple([z.object({ options: optionsSchema })]),
      }),
    ]),
  }),
});

export const nameInteractionSchema = createSubcommandInteractionSchema(
  z.tuple([optionSchema.extend({ name: z.literal("name") })]),
).transform(({ guild_id: guildId, data: { options: [group] } }) => ({
  guildId,
  name: group.options[0].options[0].value,
}));

export const renameInteractionSchema = createSubcommandInteractionSchema(
  z.array(optionSchema)
    .transform((options) => Object.fromEntries(
      options.map(({ name, value }) => [name, value]),
    ))
    .pipe(z.object({ name: z.string(), "new-name": z.string() })),
).transform(({ guild_id: guildId, data: { options: [group] } }) => ({
  guildId,
  name: group.options[0].options.name,
  newName: group.options[0].options["new-name"],
}));

export const focusedNameInteractionSchema = createSubcommandInteractionSchema(
  z.array(optionSchema)
    .transform((options) => options.find(
      ({ name, focused }) => name === "name" && focused === true,
    ))
    .pipe(optionSchema),
).transform(({ guild_id: guildId, data: { options: [group] } }) => ({
  guildId,
  partialName: group.options[0].options.value,
}));

export const guildInteractionSchema = z.object({
  guild_id: z.string(),
}).transform(({ guild_id: guildId }) => ({ guildId }));
