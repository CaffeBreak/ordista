import type { APIMessageTopLevelComponent } from "discord-api-types/v10";

import { ComponentType, MessageFlags } from "discord-api-types/v10";

import type { InvoiceTargetState } from "../../db/invoice-targets.ts";

import type { DraftContent, DraftInputError } from "./input.ts";
import type { SelectionError } from "./selection.ts";

export const missingPermissionText = "請求を作成できませんでした。botにこの場所を閲覧してメッセージを送信する権限がありません";

export const noPaymentMethodText = "自分の支払い方法が登録されていません。/payment-method addで登録してください";

export const draftNotFoundText = "入力した内容が見つかりません。/invoice createを実行して、最初から入力してください";

export const cancelledInvoiceText = "この請求は取り消し済みです";

const amountFormat = new Intl.NumberFormat("ja-JP");

interface InvoiceText {
  title: string | undefined;
  description: string | null;
  amount: number | undefined;
  dueDate: string | undefined;
}

interface InvoiceMessageText {
  content: DraftContent;
  creatorId: string;
  groupName: string;
  paymentMethodNames: string[];
  targetIds: string[];
}

export const toAmountText = (amount: number): string => (
  `金額：${amountFormat.format(amount)}円`
);

export const toDueDateText = (dueDate: string): string => `期日：${dueDate}`;

export const toMentions = (userIds: string[]): string => userIds
  .map((userId) => `<@${userId}>`)
  .join(" ");

export const createInvoiceText = (
  { title, description, amount, dueDate }: InvoiceText,
): string => [
  title === undefined ? null : `タイトル：${title}`,
  description === null ? null : `説明：${description}`,
  amount === undefined ? null : toAmountText(amount),
  dueDate === undefined ? null : toDueDateText(dueDate),
].filter((line) => line !== null).join("\n");

export const createDraftText = (content: DraftContent): string => [
  "「続ける」を押して請求先と支払い方法を入力してください。",
  "",
  createInvoiceText(content),
].join("\n");

export const createInvoiceMessageText = ({
  content,
  creatorId,
  groupName,
  paymentMethodNames,
  targetIds,
}: InvoiceMessageText): string => [
  toMentions(targetIds),
  "",
  createInvoiceText(content),
  `請求者：${toMentions([creatorId])}`,
  `グループ：${groupName}`,
  `支払い方法：${paymentMethodNames.join(" / ")}`,
].join("\n");

export const createStatusMessage = (content: string): {
  components: APIMessageTopLevelComponent[];
  flags: MessageFlags.IsComponentsV2;
  allowed_mentions: { parse: []; };
} => ({
  components: [{ type: ComponentType.TextDisplay, content }],
  flags: MessageFlags.IsComponentsV2,
  allowed_mentions: { parse: [] },
});

const createErrorText = (itemName: string, condition: string): string => (
  `- ${itemName}が不正です。${itemName}は${condition}の必要があります`
);

const toErrorText = (error: DraftInputError): string => {
  switch (error.kind) {
    case "blankTitle":
      return createErrorText("タイトル", "空白を除いて1字以上");
    case "invalidAmount":
      return createErrorText("金額", "半角数字で1以上9007199254740991以下の整数");
    case "invalidDueDate":
      return createErrorText("期日", "YYYY-MM-DD形式の今日以降の日付");
    case "tooLongMessage":
      return `${createErrorText("タイトルと説明", "請求メッセージが2000字以下になる長さ")}（${error.excessLength}字超過）`;
  }
};

export const createInputErrorText = (errors: DraftInputError[]): string => [
  "入力が不正です",
  ...errors.map(toErrorText),
].join("\n");

const toSelectionErrorText = (error: SelectionError): string => {
  switch (error.kind) {
    case "creatorOrBotTarget":
      return "- 請求先が不正です。請求先に請求者とbotを指定することはできません";
    case "nonViewerTarget":
      return "- 請求先が不正です。請求先にこの場所を閲覧できない人を指定することはできません";
    case "nonThreadMemberTarget":
      return "- 請求先が不正です。請求先にこのスレッドの参加者でない人を指定することはできません";
    case "tooLongMessage":
      return `${createErrorText("請求メッセージ", "2000字以下")}（${error.excessLength}字超過）`;
  }
};

export const createSelectionErrorText = (errors: SelectionError[]): string => [
  "入力が不正です",
  ...errors.map(toSelectionErrorText),
].join("\n");

export const createInvoiceTargetStateText = (
  state: InvoiceTargetState | undefined,
): string => {
  if (state === undefined || state.invoiceStatus === "draft") {
    return "この請求は有効ではありません";
  }
  if (state.invoiceStatus === "cancelled") {
    return cancelledInvoiceText;
  }

  switch (state.targetState) {
    case null:
      return "被請求者のみ支払い報告が可能です";
    case "unpaid":
      return "この請求は未払いです";
    case "paid":
      return "この請求は支払い済みです";
    case "confirmed":
      return "この請求は確認済みです";
  }
};
