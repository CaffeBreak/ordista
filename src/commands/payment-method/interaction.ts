import { z } from "zod";

const memberInteractionSchema = z.object({
  guild_id: z.string(),
  member: z.object({ user: z.object({ id: z.string() }) }),
});

const nameOptionSchema = z.object({
  name: z.literal("name"),
  value: z.string().trim(),
});

const focusedNameOptionSchema = nameOptionSchema.extend({
  focused: z.literal(true),
});

export const nameInteractionSchema = memberInteractionSchema.extend({
  data: z.object({
    options: z.tuple([
      z.object({ options: z.tuple([nameOptionSchema]) }),
    ]),
  }),
}).transform(({
  guild_id: guildId,
  member,
  data: { options: [subcommand] },
}) => ({
  guildId,
  userId: member.user.id,
  name: subcommand.options[0].value,
}));

export const focusedNameInteractionSchema = memberInteractionSchema.extend({
  data: z.object({
    options: z.tuple([
      z.object({ options: z.tuple([focusedNameOptionSchema]) }),
    ]),
  }),
}).transform(({
  guild_id: guildId,
  member,
  data: { options: [subcommand] },
}) => ({
  guildId,
  userId: member.user.id,
  partialName: subcommand.options[0].value,
}));

export const ownerInteractionSchema = memberInteractionSchema.transform(
  ({ guild_id: guildId, member }) => ({ guildId, userId: member.user.id }),
);
