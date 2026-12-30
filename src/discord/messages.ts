import type {
  RESTPatchAPIInteractionOriginalResponseJSONBody,
  RESTPostAPIChannelMessageJSONBody,
} from "discord-api-types/v10";

import { REST } from "@discordjs/rest";
import { Routes } from "discord-api-types/v10";
import { z } from "zod";

const createdMessageSchema = z.object({ id: z.string() });

// NOTE: Workersはグローバルスコープのタイマーを許可しないため呼び出しごとに生成し、定期処理は無効化
const createRestClient = (): REST => new REST({
  hashSweepInterval: 0,
  handlerSweepInterval: 0,
});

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
