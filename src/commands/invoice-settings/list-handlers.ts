import type {
  APIInteractionResponseUpdateMessage,
  APIMessageTopLevelComponent,
} from "discord-api-types/v10";

import {
  ComponentType,
  InteractionResponseType,
  MessageFlags,
} from "discord-api-types/v10";

import type * as guildPaymentMethodStore from "../../db/guild-payment-methods.ts";
import type * as paymentMethodStore from "../../db/payment-methods.ts";
import type {
  CommandHandler,
  ComponentHandler,
  ModalHandler,
} from "../../interactions/dispatch.ts";

import {
  createEphemeralComponentsMessage,
} from "../../interactions/ephemeral-message.ts";

import {
  registerNamesCustomId,
  registerPaymentMethodCustomId,
} from "./definition.ts";
import {
  memberInteractionSchema,
  registerModalDataSchema,
} from "./interaction.ts";
import {
  createListComponents,
  createRegisteredComponents,
  selectUnregisteredNames,
} from "./list-message.ts";

type GuildPaymentMethodStore = typeof guildPaymentMethodStore;

type PaymentMethodStore = typeof paymentMethodStore;

type ListStore = & Pick<GuildPaymentMethodStore, "selectGuildPaymentMethodNames">
  & Pick<PaymentMethodStore, "selectPaymentMethodNames">;

interface ListNames {
  guildNames: string[];
  ownNames: string[];
}

const selectListNames = async (
  { selectGuildPaymentMethodNames, selectPaymentMethodNames }: ListStore,
  d1: Env["DB"],
  { guildId, userId }: { guildId: string; userId: string; },
): Promise<ListNames> => {
  const [guildNames, ownNames] = await Promise.all([
    selectGuildPaymentMethodNames(d1, guildId),
    selectPaymentMethodNames(d1, { guildId, userId }),
  ]);

  return { guildNames, ownNames };
};

const createUpdateResponse = (
  components: APIMessageTopLevelComponent[],
): APIInteractionResponseUpdateMessage => ({
  type: InteractionResponseType.UpdateMessage,
  data: {
    components,
    flags: MessageFlags.IsComponentsV2,
    allowed_mentions: { parse: [] },
  },
});

export const createListHandler = (
  store: ListStore,
): CommandHandler => async ({ interaction, env }) => {
  const owner = memberInteractionSchema.parse(interaction);

  const { guildNames, ownNames } = await selectListNames(store, env.DB, owner);

  return createEphemeralComponentsMessage(
    createListComponents(guildNames, ownNames),
  );
};

export const createRegisterButtonHandler = (
  store: ListStore,
): ComponentHandler => async ({ interaction, env }) => {
  const owner = memberInteractionSchema.parse(interaction);

  const { guildNames, ownNames } = await selectListNames(store, env.DB, owner);
  const names = selectUnregisteredNames(guildNames, ownNames);
  if (names.length === 0) {
    return createUpdateResponse(createListComponents(guildNames, ownNames));
  }

  return {
    type: InteractionResponseType.Modal,
    data: {
      custom_id: registerPaymentMethodCustomId,
      title: "支払い方法を登録",
      components: [
        {
          type: ComponentType.Label,
          label: "登録する支払い方法",
          component: {
            type: ComponentType.StringSelect,
            custom_id: registerNamesCustomId,
            options: names.map((name) => ({ label: name, value: name })),
            min_values: 1,
            max_values: names.length,
          },
        },
      ],
    },
  };
};

export const createRegisterModalHandler = (
  store: ListStore & Pick<PaymentMethodStore, "insertPaymentMethods">,
): ModalHandler => async ({ interaction, env }) => {
  const owner = memberInteractionSchema.parse(interaction);
  const names = registerModalDataSchema.parse(interaction.data);

  const insertions = await store.insertPaymentMethods(env.DB, {
    ...owner,
    names,
  });
  const { guildNames, ownNames } = await selectListNames(store, env.DB, owner);

  return createUpdateResponse(
    createRegisteredComponents(insertions, guildNames, ownNames),
  );
};
