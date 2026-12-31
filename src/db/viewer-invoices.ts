import type { SQL } from "drizzle-orm";

import {
  and,
  asc,
  desc,
  eq,
  exists,
  getColumns,
  inArray,
  ne,
  or,
  sql,
} from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import { invoices, invoiceTargets } from "./schema.ts";

type Invoice = typeof invoices.$inferSelect;

type InvoiceTarget = typeof invoiceTargets.$inferSelect;

export type ViewerRole = "creator" | "target";

export type TargetState = InvoiceTarget["state"];

export type ViewerInvoiceTarget = Pick<
  InvoiceTarget,
  "userId" | "displayName" | "state" | "paidMethodName"
>;

export interface ViewerInvoice extends Omit<Invoice, "groupName" | "messageId"> {
  messageId: string;
  groupName: string;
  targets: ViewerInvoiceTarget[];
}

interface ViewerInvoiceFilter {
  guildId: string;
  userId: string;
  roles: ViewerRole[];
  states: TargetState[];
  includesCompleted: boolean;
  limit: number;
}

const matchesInvoiceTarget = (
  db: ReturnType<typeof drizzle>,
  condition?: SQL,
): SQL => exists(
  db.select().from(invoiceTargets).where(and(
    eq(invoiceTargets.invoiceId, invoices.id),
    condition,
  )),
);

const selectActiveInvoices = async (
  db: ReturnType<typeof drizzle>,
  condition: SQL | undefined,
  limit: number,
): Promise<ViewerInvoice[]> => {
  const matchedInvoices = db
    .select({
      ...getColumns(invoices),
      // NOTE: 請求を有効にする処理が値を設定するため、型からnullを除外
      messageId: sql<string>`${invoices.messageId}`.as("message_id"),
      groupName: sql<string>`${invoices.groupName}`.as("group_name"),
    })
    .from(invoices)
    .where(and(eq(invoices.status, "active"), condition))
    .orderBy(desc(invoices.id))
    .limit(limit)
    .as("matched_invoices");

  const rows = await db
    .select({
      invoice: getColumns(matchedInvoices),
      target: {
        userId: invoiceTargets.userId,
        displayName: invoiceTargets.displayName,
        state: invoiceTargets.state,
        paidMethodName: invoiceTargets.paidMethodName,
      },
    })
    .from(matchedInvoices)
    .innerJoin(invoiceTargets, eq(invoiceTargets.invoiceId, matchedInvoices.id))
    .orderBy(desc(matchedInvoices.id), asc(invoiceTargets.userId));

  const invoicesById = new Map<string, ViewerInvoice>();
  for (const { invoice, target } of rows) {
    const key = invoice.id.toHex();
    const targets = invoicesById.get(key)?.targets ?? [];
    invoicesById.set(key, { ...invoice, targets: [...targets, target] });
  }

  return [...invoicesById.values()];
};

export const selectViewerInvoices = async (
  d1: Env["DB"],
  {
    guildId,
    userId,
    roles,
    states,
    includesCompleted,
    limit,
  }: ViewerInvoiceFilter,
): Promise<ViewerInvoice[]> => {
  const db = drizzle(d1);
  const matchesState = inArray(invoiceTargets.state, states);
  const roleConditions = {
    creator: and(
      eq(invoices.creatorId, userId),
      matchesInvoiceTarget(db, matchesState),
    ),
    target: matchesInvoiceTarget(
      db,
      and(eq(invoiceTargets.userId, userId), matchesState),
    ),
  } satisfies Record<ViewerRole, SQL | undefined>;

  return selectActiveInvoices(
    db,
    and(
      eq(invoices.guildId, guildId),
      or(...roles.map((role) => roleConditions[role])),
      includesCompleted
        ? undefined
        : matchesInvoiceTarget(db, ne(invoiceTargets.state, "confirmed")),
    ),
    limit,
  );
};

export const selectViewerInvoice = async (
  d1: Env["DB"],
  { id, userId }: { id: Uint8Array; userId: string; },
): Promise<ViewerInvoice | undefined> => {
  const db = drizzle(d1);
  const [invoice] = await selectActiveInvoices(
    db,
    and(
      eq(invoices.id, id),
      or(
        eq(invoices.creatorId, userId),
        matchesInvoiceTarget(db, eq(invoiceTargets.userId, userId)),
      ),
    ),
    1,
  );

  return invoice;
};
