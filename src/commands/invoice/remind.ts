import type { RESTPostAPIChannelMessageJSONBody } from "discord-api-types/v10";

import type * as dueInvoiceStore from "../../db/due-invoices.ts";
import type { DueInvoice } from "../../db/due-invoices.ts";
import type * as invoiceStore from "../../db/invoices.ts";
import type * as discordMessages from "../../discord/messages.ts";

import { createInvoiceText, toMentions } from "./message.ts";
import { toTokyoDate } from "./tokyo-date.ts";

const dayMs = 24 * 60 * 60 * 1000;

export type RemindDependencies = & Pick<typeof dueInvoiceStore, "selectDueInvoices">
  & Pick<typeof invoiceStore, "cancelInvoice">
  & Pick<typeof discordMessages, "createChannelMessage" | "hasChannelMessage">;

const createReminderMessage = (
  { id, messageId, title, amount, dueDate, unpaidUserIds }: DueInvoice,
): RESTPostAPIChannelMessageJSONBody => ({
  content: [
    toMentions(unpaidUserIds),
    "",
    "明日が支払いの期日です",
    "",
    createInvoiceText({ title, description: null, amount, dueDate }),
  ].join("\n"),
  message_reference: { message_id: messageId },
  allowed_mentions: { parse: [], users: unpaidUserIds },
  // NOTE: 同じ値の投稿をDiscordが再投稿と判定するため、請求メッセージとは別の値（上限25字）を指定
  nonce: `${id.toBase64({ alphabet: "base64url", omitPadding: true })}-r`,
  enforce_nonce: true,
});

const remindInvoice = async (
  {
    cancelInvoice,
    createChannelMessage,
    hasChannelMessage,
  }: RemindDependencies,
  env: Env,
  invoice: DueInvoice,
): Promise<void> => {
  const { id, channelId, creatorId, messageId } = invoice;

  try {
    await createChannelMessage(env.DISCORD_TOKEN, {
      channelId,
      message: createReminderMessage(invoice),
    });
  } catch (error) {
    console.error(error);

    const hasInvoiceMessage = await hasChannelMessage(env.DISCORD_TOKEN, {
      channelId,
      messageId,
    });
    if (!hasInvoiceMessage) {
      await cancelInvoice(env.DB, { id, creatorId });
    }
  }
};

export const remindDueInvoices = async (
  dependencies: RemindDependencies,
  env: Env,
  nowMs: number,
): Promise<void> => {
  const tomorrow = toTokyoDate(new Date(nowMs + dayMs));

  const dueInvoices = await dependencies.selectDueInvoices(env.DB, tomorrow);
  for (const invoice of dueInvoices) {
    // NOTE: 1件の失敗で残りの請求のリマインドを止めないため、エラーを記録して継続
    await remindInvoice(dependencies, env, invoice).catch((error: unknown) => {
      console.error(error);
    });
  }
};
