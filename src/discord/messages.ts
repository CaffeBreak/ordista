import type {
  RESTPatchAPIChannelMessageJSONBody,
  RESTPatchAPIInteractionOriginalResponseJSONBody,
  RESTPostAPIChannelMessageJSONBody,
} from "discord-api-types/v10";

import { Routes } from "discord-api-types/v10";
import { z } from "zod";

import { createRestClient } from "./rest.ts";

const createdMessageSchema = z.object({ id: z.string() });

export const createChannelMessage = async (
  botToken: string,
  { channelId, message }: {
    channelId: string;
    message: RESTPostAPIChannelMessageJSONBody;
  },
): Promise<{ id: string; }> => {
  const createdMessage = await createRestClient()
    .setToken(botToken)
    .post(Routes.channelMessages(channelId), { body: message });

  return createdMessageSchema.parse(createdMessage);
};

export const updateChannelMessage = async (
  botToken: string,
  { channelId, messageId, message }: {
    channelId: string;
    messageId: string;
    message: RESTPatchAPIChannelMessageJSONBody;
  },
): Promise<void> => {
  await createRestClient()
    .setToken(botToken)
    .patch(Routes.channelMessage(channelId, messageId), { body: message });
};

export const deleteChannelMessage = async (
  botToken: string,
  { channelId, messageId }: { channelId: string; messageId: string; },
): Promise<void> => {
  await createRestClient()
    .setToken(botToken)
    .delete(Routes.channelMessage(channelId, messageId));
};

export const updateOriginalResponse = async (
  { applicationId, interactionToken }: {
    applicationId: string;
    interactionToken: string;
  },
  message: RESTPatchAPIInteractionOriginalResponseJSONBody,
): Promise<void> => {
  // NOTE: Interactionのトークンで認証されるためBotトークンは不要
  await createRestClient().patch(
    Routes.webhookMessage(applicationId, interactionToken),
    { body: message, auth: false },
  );
};
