import { z } from "zod";

import { createInvoiceText } from "./message.ts";

export const maxInvoiceTextLength = 2000;

const amountPattern = /^\d+$/;

const dueDatePattern = /^(\d{4})([-/])(\d{1,2})\2(\d{1,2})$/;

export interface DraftInput {
  title: string;
  description: string;
  amount: string;
  dueDate: string;
}

export interface DraftContent {
  title: string;
  description: string | null;
  amount: number;
  dueDate: string;
}

export type DraftInputError = | { kind: "blankTitle"; }
  | { kind: "invalidAmount"; }
  | { kind: "invalidDueDate"; }
  | { kind: "tooLongMessage"; excessLength: number; };

export type DraftInputResult = | { success: true; content: DraftContent; }
  | { success: false; errors: DraftInputError[]; };

const toIsoDate = (
  _match: string,
  year: string,
  _separator: string,
  month: string,
  day: string,
): string => `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;

const titleSchema = z.string().trim().min(1);

const descriptionSchema = z.string().trim()
  .transform((value) => (value === "" ? null : value));

const amountSchema = z.string()
  .trim()
  .regex(amountPattern)
  .transform(Number)
  .pipe(z.int().min(1));

const toTokyoDate = (date: Date): string => {
  const parts = new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const { year, month, day } = Object.fromEntries(
    parts.map(({ type, value }) => [type, value]),
  );

  return `${year}-${month}-${day}`;
};

const dueDateSchema = z.string()
  .trim()
  .regex(dueDatePattern)
  .transform((value) => value.replace(dueDatePattern, toIsoDate))
  .pipe(z.iso.date())
  .refine((value) => value >= toTokyoDate(new Date()));

export const parseDraftInput = (input: DraftInput): DraftInputResult => {
  const title = titleSchema.safeParse(input.title);
  const description = descriptionSchema.parse(input.description);
  const amount = amountSchema.safeParse(input.amount);
  const dueDate = dueDateSchema.safeParse(input.dueDate);

  const errors: DraftInputError[] = [];
  if (!title.success) {
    errors.push({ kind: "blankTitle" });
  }
  if (!amount.success) {
    errors.push({ kind: "invalidAmount" });
  }
  if (!dueDate.success) {
    errors.push({ kind: "invalidDueDate" });
  }

  // NOTE: 検証に失敗した入力項目の行を除いた字数
  const { length } = createInvoiceText({
    title: title.data,
    description,
    amount: amount.data,
    dueDate: dueDate.data,
  });
  if (length > maxInvoiceTextLength) {
    errors.push({
      kind: "tooLongMessage",
      excessLength: length - maxInvoiceTextLength,
    });
  }

  const isParsed = title.success && amount.success && dueDate.success;
  if (isParsed && errors.length === 0) {
    return {
      success: true,
      content: {
        title: title.data,
        description,
        amount: amount.data,
        dueDate: dueDate.data,
      },
    };
  }

  return { success: false, errors };
};
