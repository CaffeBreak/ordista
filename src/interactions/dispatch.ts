import type {
  APIApplicationCommandAutocompleteInteraction,
  APIApplicationCommandInteractionDataOption,
  APIChatInputApplicationCommandInteraction,
  APIInteraction,
  APIInteractionResponse,
  APIMessageComponentInteraction,
  APIModalSubmitInteraction,
} from "discord-api-types/v10";
import type { ExecutionContext } from "hono";

import {
  ApplicationCommandOptionType,
  InteractionResponseType,
  InteractionType,
  Utils,
} from "discord-api-types/v10";

const customIdSeparator = ":";

interface HandlerInput<Interaction> {
  interaction: Interaction;
  env: Env;
  executionCtx: ExecutionContext;
}

interface CustomIdHandlerInput<Interaction> extends HandlerInput<Interaction> {
  argument: string | undefined;
}

type HandlerResult = APIInteractionResponse | Promise<APIInteractionResponse>;

type InteractionHandler<Input> = (input: Input) => HandlerResult;

export type CommandHandler = InteractionHandler<
  HandlerInput<APIChatInputApplicationCommandInteraction>
>;

export type AutocompleteHandler = InteractionHandler<
  HandlerInput<APIApplicationCommandAutocompleteInteraction>
>;

export type ComponentHandler = InteractionHandler<
  CustomIdHandlerInput<APIMessageComponentInteraction>
>;

export type ModalHandler = InteractionHandler<
  CustomIdHandlerInput<APIModalSubmitInteraction>
>;

type HandlerRecord<Handler> = Readonly<Record<string, Handler>>;

export interface InteractionHandlers {
  commands: HandlerRecord<CommandHandler>;
  autocompletes: HandlerRecord<AutocompleteHandler>;
  components: HandlerRecord<ComponentHandler>;
  modals: HandlerRecord<ModalHandler>;
}

interface CommandData {
  name: string;
  options?: APIApplicationCommandInteractionDataOption[];
}

interface ParsedCustomId {
  name: string;
  argument: string | undefined;
}

const extractSubcommandNames = (
  options: APIApplicationCommandInteractionDataOption[],
): string[] => options.flatMap((option) => {
  switch (option.type) {
    case ApplicationCommandOptionType.SubcommandGroup:
      return [option.name, ...extractSubcommandNames(option.options)];
    case ApplicationCommandOptionType.Subcommand:
      return [option.name];
    default:
      return [];
  }
});

const toCommandPath = ({ name, options = [] }: CommandData): string => [
  name,
  ...extractSubcommandNames(options),
].join(" ");

const parseCustomId = (customId: string): ParsedCustomId => {
  const separatorIndex = customId.indexOf(customIdSeparator);
  if (separatorIndex === -1) {
    return { name: customId, argument: undefined };
  }

  return {
    name: customId.slice(0, separatorIndex),
    argument: customId.slice(separatorIndex + customIdSeparator.length),
  };
};

const findHandler = <Handler>(
  handlers: HandlerRecord<Handler>,
  key: string,
): Handler | undefined => {
  // NOTE: Object.prototypeから継承したプロパティをハンドラーの検索から除外
  return Object.hasOwn(handlers, key) ? handlers[key] : undefined;
};

export const dispatchInteraction = (
  { interaction, env, executionCtx }: HandlerInput<APIInteraction>,
  handlers: InteractionHandlers,
): HandlerResult | undefined => {
  switch (interaction.type) {
    case InteractionType.Ping:
      return { type: InteractionResponseType.Pong };
    case InteractionType.ApplicationCommand: {
      if (!Utils.isChatInputApplicationCommandInteraction(interaction)) {
        return undefined;
      }

      const path = toCommandPath(interaction.data);
      const handler = findHandler(handlers.commands, path);

      return handler?.({ interaction, env, executionCtx });
    }
    case InteractionType.ApplicationCommandAutocomplete: {
      const path = toCommandPath(interaction.data);
      const handler = findHandler(handlers.autocompletes, path);

      return handler?.({ interaction, env, executionCtx });
    }
    case InteractionType.MessageComponent: {
      const { name, argument } = parseCustomId(interaction.data.custom_id);
      const handler = findHandler(handlers.components, name);

      return handler?.({ interaction, env, executionCtx, argument });
    }
    case InteractionType.ModalSubmit: {
      const { name, argument } = parseCustomId(interaction.data.custom_id);
      const handler = findHandler(handlers.modals, name);

      return handler?.({ interaction, env, executionCtx, argument });
    }
    default:
      return undefined;
  }
};
