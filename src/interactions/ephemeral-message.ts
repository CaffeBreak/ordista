import type {
  APIInteractionResponseCallbackData,
  APIInteractionResponseChannelMessageWithSource,
  APIMessageTopLevelComponent,
} from "discord-api-types/v10";

import { InteractionResponseType, MessageFlags } from "discord-api-types/v10";

export const createEphemeralMessage = (
  message: Pick<APIInteractionResponseCallbackData, "content" | "embeds">,
): APIInteractionResponseChannelMessageWithSource => ({
  type: InteractionResponseType.ChannelMessageWithSource,
  data: {
    ...message,
    flags: MessageFlags.Ephemeral,
    allowed_mentions: { parse: [] },
  },
});

export const createEphemeralComponentsMessage = (
  components: APIMessageTopLevelComponent[],
): APIInteractionResponseChannelMessageWithSource => ({
  type: InteractionResponseType.ChannelMessageWithSource,
  data: {
    components,
    flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
    allowed_mentions: { parse: [] },
  },
});
