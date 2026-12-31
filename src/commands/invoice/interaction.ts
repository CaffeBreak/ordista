import { ChannelType, ComponentType } from "discord-api-types/v10";
import { z } from "zod";

import {
  amountCustomId,
  descriptionCustomId,
  dueDateCustomId,
  groupCustomId,
  paidMethodCustomId,
  paymentMethodsCustomId,
  targetsCustomId,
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

export const reporterInteractionSchema = z.object({
  member: z.object({ user: z.object({ id: z.string() }) }),
}).transform(({ member }) => ({ userId: member.user.id }));

const userSchema = z.object({
  username: z.string(),
  global_name: z.string().nullable(),
  bot: z.boolean().optional(),
});

const memberSchema = z.object({
  nick: z.string().nullish(),
  permissions: z.coerce.bigint(),
});

const targetSchema = z.object({
  userId: z.string(),
  user: userSchema,
  member: memberSchema.extend({ permissions: z.bigint() }).nullable(),
}).transform(({ userId, user, member }) => ({
  userId,
  displayName: member?.nick ?? user.global_name ?? user.username,
  isBot: user.bot === true,
  permissions: member?.permissions,
}));

const groupLabelSchema = z.object({
  type: z.literal(ComponentType.Label),
  component: z.object({
    type: z.literal(ComponentType.StringSelect),
    custom_id: z.literal(groupCustomId),
    values: z.array(z.string()).max(1),
  }),
});

export const selectionInteractionSchema = z.object({
  channel: z.object({ id: z.string(), name: z.string(), type: z.number() }),
  data: z.object({
    components: z.tuple([
      z.object({
        type: z.literal(ComponentType.Label),
        component: z.object({
          type: z.literal(ComponentType.UserSelect),
          custom_id: z.literal(targetsCustomId),
          values: z.array(z.string()).min(1),
        }),
      }),
      z.object({
        type: z.literal(ComponentType.Label),
        component: z.object({
          type: z.literal(ComponentType.StringSelect),
          custom_id: z.literal(paymentMethodsCustomId),
          values: z.tuple([z.string()], z.string()),
        }),
      }),
      groupLabelSchema.optional(),
    ]),
    resolved: z.object({
      users: z.record(z.string(), userSchema),
      members: z.record(z.string(), memberSchema).optional(),
    }),
  }),
}).transform(({ channel, data: { components, resolved } }) => {
  const [targets, paymentMethods, group] = components;

  return {
    channelId: channel.id,
    isPrivateThread: channel.type === ChannelType.PrivateThread,
    groupName: group?.component.values[0] ?? channel.name,
    paymentMethodNames: paymentMethods.component.values,
    targets: targets.component.values.map((userId) => ({
      userId,
      user: resolved.users[userId],
      // NOTE: サーバーのメンバーでない人はmembersに含まれない
      member: resolved.members?.[userId] ?? null,
    })),
  };
}).pipe(z.object({
  channelId: z.string(),
  isPrivateThread: z.boolean(),
  groupName: z.string(),
  paymentMethodNames: z.tuple([z.string()], z.string()),
  targets: z.array(targetSchema),
}));

export const invoiceIdSchema = z.hex()
  .length(32)
  .transform((value) => Uint8Array.fromHex(value));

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

export const reportModalDataSchema = z.object({
  components: z.tuple([
    z.object({
      type: z.literal(ComponentType.Label),
      component: z.object({
        type: z.literal(ComponentType.StringSelect),
        custom_id: z.literal(paidMethodCustomId),
        values: z.tuple([z.string()]),
      }),
    }),
  ]),
}).transform(({ components: [label] }) => label.component.values[0]);

export const reviewModalDataSchema = z.object({
  components: z.tuple([
    z.object({
      type: z.literal(ComponentType.Label),
      component: z.object({
        type: z.literal(ComponentType.StringSelect),
        custom_id: z.literal(targetsCustomId),
        values: z.array(z.string()).min(1),
      }),
    }),
  ]),
}).transform(({ components: [label] }) => label.component.values);
