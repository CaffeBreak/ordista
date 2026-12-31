import { Routes } from "discord-api-types/v10";
import { z } from "zod";

import { createRestClient } from "./rest.ts";

const threadMembersSchema = z.array(z.object({ user_id: z.string() }));

export const getThreadMemberIds = async (
  botToken: string,
  threadId: string,
): Promise<ReadonlySet<string>> => {
  const members = await createRestClient()
    .setToken(botToken)
    .get(Routes.threadMembers(threadId));

  return new Set(
    threadMembersSchema.parse(members).map(({ user_id: userId }) => userId),
  );
};
