import { DiscordAPIError, REST } from "@discordjs/rest";
import { RESTJSONErrorCodes } from "discord-api-types/v10";

const missingPermissionCodes: ReadonlySet<number | string> = new Set([
  RESTJSONErrorCodes.MissingAccess,
  RESTJSONErrorCodes.MissingPermissions,
]);

// NOTE: Workersはグローバルスコープのタイマーを許可しないため呼び出しごとに生成し、定期処理は無効化
export const createRestClient = (): REST => new REST({
  hashSweepInterval: 0,
  handlerSweepInterval: 0,
});

export const isMissingPermissionError = (error: unknown): boolean => (
  error instanceof DiscordAPIError && missingPermissionCodes.has(error.code)
);

export const isArchivedThreadError = (error: unknown): boolean => (
  error instanceof DiscordAPIError
  && error.code === RESTJSONErrorCodes.InvalidActionOnArchivedThread
);

export const isUnknownMessageError = (error: unknown): boolean => (
  error instanceof DiscordAPIError
  && error.code === RESTJSONErrorCodes.UnknownMessage
);
