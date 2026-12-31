import { ComponentType } from "discord-api-types/v10";
import { z } from "zod";

import {
  amountCustomId,
  descriptionCustomId,
  dueDateCustomId,
  titleCustomId,
} from "./definition.ts";

const createTextInputLabelSchema = <CustomId extends string>(
  customId: CustomId,
) => z.object({
  type: z.literal(ComponentType.Label),
  component: z.object({
    type: z.literal(ComponentType.TextInput),
    custom_id: z.literal(customId),
    value: z.string(),
  }),
});

export const memberInteractionSchema = z.object({
  guild_id: z.string(),
  channel: z.object({ id: z.string() }),
  member: z.object({ user: z.object({ id: z.string() }) }),
}).transform(({ guild_id: guildId, channel, member }) => ({
  guildId,
  channelId: channel.id,
  creatorId: member.user.id,
}));

export const draftModalDataSchema = z.object({
  components: z.tuple([
    createTextInputLabelSchema(titleCustomId),
    createTextInputLabelSchema(descriptionCustomId),
    createTextInputLabelSchema(amountCustomId),
    createTextInputLabelSchema(dueDateCustomId),
  ]),
}).transform(({ components: [title, description, amount, dueDate] }) => ({
  title: title.component.value,
  description: description.component.value,
  amount: amount.component.value,
  dueDate: dueDate.component.value,
}));
