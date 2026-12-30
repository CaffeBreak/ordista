import type { DraftContent, DraftInputError } from "./input.ts";

const amountFormat = new Intl.NumberFormat("ja-JP");

interface InvoiceText {
  title: string | undefined;
  description: string | null;
  amount: number | undefined;
  dueDate: string | undefined;
}

export const createInvoiceText = (
  { title, description, amount, dueDate }: InvoiceText,
): string => [
  title === undefined ? null : `【請求】${title}`,
  description,
  amount === undefined
    ? null
    : `金額: ${amountFormat.format(amount)}円`,
  dueDate === undefined ? null : `期日: ${dueDate}`,
].filter((line) => line !== null).join("\n");

export const createDraftText = (
  { title, description, amount, dueDate }: DraftContent,
): string => [
  "「続ける」を押して請求先と支払い方法を入力してください。",
  "",
  `タイトル：${title}`,
  description === null ? null : `説明：${description}`,
  `金額：${amountFormat.format(amount)}円`,
  `期日：${dueDate}`,
].filter((line) => line !== null).join("\n");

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
