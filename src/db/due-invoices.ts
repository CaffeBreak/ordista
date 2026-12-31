import { and, asc, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import { invoices, invoiceTargets } from "./schema.ts";

type Invoice = typeof invoices.$inferSelect;

export interface DueInvoice extends Pick<
  Invoice,
  "id" | "channelId" | "creatorId" | "title" | "amount" | "dueDate"
> {
  messageId: string;
  unpaidUserIds: string[];
}

export const selectDueInvoices = async (
  d1: Env["DB"],
  dueDate: string,
): Promise<DueInvoice[]> => {
  const rows = await drizzle(d1)
    .select({
      invoice: {
        id: invoices.id,
        channelId: invoices.channelId,
        // NOTE: 請求を有効にする処理が値を設定するため、型からnullを除外
        messageId: sql<string>`${invoices.messageId}`,
        creatorId: invoices.creatorId,
        title: invoices.title,
        amount: invoices.amount,
        dueDate: invoices.dueDate,
      },
      userId: invoiceTargets.userId,
    })
    .from(invoices)
    .innerJoin(invoiceTargets, eq(invoiceTargets.invoiceId, invoices.id))
    .where(and(
      eq(invoices.dueDate, dueDate),
      eq(invoices.status, "active"),
      eq(invoiceTargets.state, "unpaid"),
    ))
    .orderBy(asc(invoices.id), asc(invoiceTargets.userId));

  const invoicesById = new Map<string, DueInvoice>();
  for (const { invoice, userId } of rows) {
    const key = invoice.id.toHex();
    const unpaidUserIds = invoicesById.get(key)?.unpaidUserIds ?? [];
    invoicesById.set(key, {
      ...invoice,
      unpaidUserIds: [...unpaidUserIds, userId],
    });
  }

  return [...invoicesById.values()];
};
