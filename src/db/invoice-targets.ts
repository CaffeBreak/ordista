import { and, asc, eq, exists, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import { invoicePaymentMethods, invoices, invoiceTargets } from "./schema.ts";

type InvoiceTarget = typeof invoiceTargets.$inferSelect;

type InvoiceTargetKey = Pick<InvoiceTarget, "invoiceId" | "userId">;

export type ReviewedState = Exclude<InvoiceTarget["state"], "paid">;

export interface InvoiceTargetState {
  invoiceStatus: typeof invoices.$inferSelect["status"];
  // NOTE: 請求先でない人の場合はnull
  targetState: InvoiceTarget["state"] | null;
}

export const selectInvoiceTargetState = async (
  d1: Env["DB"],
  { invoiceId, userId }: InvoiceTargetKey,
): Promise<InvoiceTargetState | undefined> => drizzle(d1)
  .select({
    invoiceStatus: invoices.status,
    targetState: invoiceTargets.state,
  })
  .from(invoices)
  .leftJoin(invoiceTargets, and(
    eq(invoiceTargets.invoiceId, invoices.id),
    eq(invoiceTargets.userId, userId),
  ))
  .where(eq(invoices.id, invoiceId))
  .get();

export const selectInvoicePaymentMethodNames = async (
  d1: Env["DB"],
  invoiceId: Uint8Array,
): Promise<string[]> => {
  const rows = await drizzle(d1)
    .select({ name: invoicePaymentMethods.name })
    .from(invoicePaymentMethods)
    .where(eq(invoicePaymentMethods.invoiceId, invoiceId))
    .orderBy(asc(invoicePaymentMethods.name));

  return rows.map(({ name }) => name);
};

export const updateUnpaidTargetToPaid = async (
  d1: Env["DB"],
  { invoiceId, userId, paidMethodName }: InvoiceTargetKey & {
    paidMethodName: string;
  },
): Promise<boolean> => {
  const db = drizzle(d1);
  const activeInvoiceRows = db.select().from(invoices).where(and(
    eq(invoices.id, invoiceId),
    eq(invoices.status, "active"),
  ));

  const updatedRows = await db.update(invoiceTargets)
    .set({ state: "paid", paidMethodName })
    .where(and(
      eq(invoiceTargets.invoiceId, invoiceId),
      eq(invoiceTargets.userId, userId),
      eq(invoiceTargets.state, "unpaid"),
      exists(activeInvoiceRows),
    ))
    .returning();

  return updatedRows.length > 0;
};

export const updatePaidTargets = async (
  d1: Env["DB"],
  { invoiceId, creatorId, userIds, state }: {
    invoiceId: Uint8Array;
    creatorId: string;
    userIds: string[];
    state: ReviewedState;
  },
): Promise<number> => {
  const db = drizzle(d1);
  const createdInvoiceRows = db.select().from(invoices).where(and(
    eq(invoices.id, invoiceId),
    eq(invoices.creatorId, creatorId),
    eq(invoices.status, "active"),
  ));

  const updatedRows = await db.update(invoiceTargets)
    .set(state === "unpaid" ? { state, paidMethodName: null } : { state })
    .where(and(
      eq(invoiceTargets.invoiceId, invoiceId),
      inArray(invoiceTargets.userId, userIds),
      eq(invoiceTargets.state, "paid"),
      exists(createdInvoiceRows),
    ))
    .returning();

  return updatedRows.length;
};
