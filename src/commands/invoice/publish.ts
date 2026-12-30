import type { RESTPostAPIChannelMessageJSONBody } from "discord-api-types/v10";

import { DiscordAPIError } from "@discordjs/rest";
import {
  ButtonStyle,
  ComponentType,
  RESTJSONErrorCodes,
} from "discord-api-types/v10";

import type * as invoiceStore from "../../db/invoices.ts";
import type * as discordMessages from "../../discord/messages.ts";

import { reportInvoiceCustomId } from "./definition.ts";
import { createStatusMessage } from "./message.ts";

const createdText = "請求を作成しました";

const unknownResultText = "請求を作成できたかを確認できませんでした";

const retryText = "請求を作成できませんでした。/invoice createを実行して、最初から入力してください";

const missingPermissionText = "請求を作成できませんでした。botにこの場所を閲覧してメッセージを送信する権限がありません";

const missingPermissionCodes: ReadonlySet<number | string> = new Set([
  RESTJSONErrorCodes.MissingAccess,
  RESTJSONErrorCodes.MissingPermissions,
]);

type InvoiceStore = typeof invoiceStore;

type DiscordMessages = typeof discordMessages;

export type PublishDependencies = & Pick<InvoiceStore, "activateInvoice" | "selectInvoiceStatus">
  & Pick<DiscordMessages, "createChannelMessage" | "deleteChannelMessage" | "updateOriginalResponse">;

interface PublishedInvoice {
  id: Uint8Array;
  channelId: string;
  interactionToken: string;
  messageText: string;
  groupName: string;
  paymentMethodNames: [string, ...string[]];
  targets: { userId: string; displayName: string; }[];
}

const createInvoiceMessage = (
  { id, messageText, targets }: PublishedInvoice,
): RESTPostAPIChannelMessageJSONBody => ({
  content: messageText,
  components: [
    {
      type: ComponentType.ActionRow,
      components: [
        {
          type: ComponentType.Button,
          style: ButtonStyle.Primary,
          label: "支払いを報告",
          custom_id: `${reportInvoiceCustomId}:${id.toHex()}`,
        },
      ],
    },
  ],
  allowed_mentions: { parse: [], users: targets.map(({ userId }) => userId) },
  // NOTE: Discordが同じ請求の再投稿を判定する値（上限25字）
  nonce: id.toBase64({ alphabet: "base64url", omitPadding: true }),
  enforce_nonce: true,
});

const recoverActivation = async (
  { selectInvoiceStatus, deleteChannelMessage }: PublishDependencies,
  env: Env,
  { id, channelId, messageId }: Pick<PublishedInvoice, "id" | "channelId"> & {
    messageId: string;
  },
): Promise<string> => {
  let status: Awaited<ReturnType<typeof selectInvoiceStatus>>;
  try {
    status = await selectInvoiceStatus(env.DB, id);
  } catch (error) {
    console.error(error);

    return unknownResultText;
  }

  // NOTE: D1への保存が成功していた場合は投稿したメッセージを残す
  if (status !== "draft") {
    return createdText;
  }

  // NOTE: 投稿したメッセージの削除に失敗した場合も結果を表示
  await deleteChannelMessage(env.DISCORD_TOKEN, { channelId, messageId })
    .catch((error: unknown) => {
      console.error(error);
    });

  return retryText;
};

export const publishInvoice = async (
  dependencies: PublishDependencies,
  env: Env,
  invoice: PublishedInvoice,
): Promise<void> => {
  const {
    activateInvoice,
    createChannelMessage,
    updateOriginalResponse,
  } = dependencies;
  const { id, channelId, groupName, paymentMethodNames, targets } = invoice;
  const updateStatus = async (content: string): Promise<void> => {
    await updateOriginalResponse(
      {
        applicationId: env.DISCORD_APPLICATION_ID,
        interactionToken: invoice.interactionToken,
      },
      createStatusMessage(content),
    );
  };

  let messageId: string;
  try {
    ({ id: messageId } = await createChannelMessage(env.DISCORD_TOKEN, {
      channelId,
      message: createInvoiceMessage(invoice),
    }));
  } catch (error) {
    const isMissingPermission = error instanceof DiscordAPIError
      && missingPermissionCodes.has(error.code);
    if (isMissingPermission) {
      return updateStatus(missingPermissionText);
    }

    console.error(error);

    return updateStatus(retryText);
  }

  try {
    await activateInvoice(env.DB, {
      id,
      messageId,
      groupName,
      paymentMethodNames,
      targets,
    });
  } catch (error) {
    console.error(error);

    return updateStatus(
      await recoverActivation(dependencies, env, { id, channelId, messageId }),
    );
  }

  return updateStatus(createdText);
};
