import { and, desc, eq, gte, isNotNull, lt, max, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { v7 } from "uuid";

import { invoicePaymentMethods, invoices, invoiceTargets } from "./schema.ts";

const uuidByteLength = 16;

const draftLifetimeMs = 5 * 60 * 1000;

const maxGroupNames = 25;

type DraftInvoice = Pick<
  typeof invoices.$inferSelect,
  "guildId" | "channelId" | "creatorId" | "title" | "description" | "amount" | "dueDate"
>;

type InvoiceTarget = Pick<
  typeof invoiceTargets.$inferSelect,
  "userId" | "displayName"
>;

type InvoiceStatus = typeof invoices.$inferSelect["status"];

interface ActivatedInvoice {
  id: Uint8Array;
  messageId: string;
  groupName: string;
  paymentMethodNames: [string, ...string[]];
  targets: InvoiceTarget[];
}

// NOTE: 指定した時刻で作られるUUIDバージョン7の最小値
const toMinInvoiceId = (msecs: number): Uint8Array => v7(
  { msecs, random: new Uint8Array(uuidByteLength), seq: 0 },
  new Uint8Array(uuidByteLength),
);

export const insertDraftInvoice = async (
  d1: Env["DB"],
  invoice: DraftInvoice,
): Promise<Uint8Array> => {
  const id = v7(undefined, new Uint8Array(uuidByteLength));

  await drizzle(d1).insert(invoices).values({
    ...invoice,
    id,
    status: "draft",
    messageId: null,
    groupName: null,
  });

  return id;
};

export const selectDraftInvoice = async (
  d1: Env["DB"],
  id: Uint8Array,
): Promise<typeof invoices.$inferSelect | undefined> => drizzle(d1)
  .select()
  .from(invoices)
  .where(and(
    eq(invoices.id, id),
    eq(invoices.status, "draft"),
    gte(invoices.id, toMinInvoiceId(Date.now() - draftLifetimeMs)),
  ))
  .get();

export const deleteExpiredDraftInvoices = async (
  d1: Env["DB"],
  nowMs: number,
): Promise<void> => {
  await drizzle(d1).delete(invoices).where(and(
    eq(invoices.status, "draft"),
    lt(invoices.id, toMinInvoiceId(nowMs - draftLifetimeMs)),
  ));
};

export const selectInvoiceStatus = async (
  d1: Env["DB"],
  id: Uint8Array,
): Promise<InvoiceStatus | undefined> => {
  const row = await drizzle(d1)
    .select({ status: invoices.status })
    .from(invoices)
    .where(eq(invoices.id, id))
    .get();

  return row?.status;
};

export const selectGroupNames = async (
  d1: Env["DB"],
  guildId: string,
): Promise<string[]> => {
  const rows = await drizzle(d1)
    .select({ groupName: invoices.groupName })
    .from(invoices)
    .where(and(
      eq(invoices.guildId, guildId),
      eq(invoices.status, "active"),
      isNotNull(invoices.groupName),
    ))
    .groupBy(invoices.groupName)
    .orderBy(desc(max(invoices.id)))
    .limit(maxGroupNames);

  return rows.flatMap(({ groupName }) => groupName ?? []);
};

export const activateInvoice = async (
  d1: Env["DB"],
  { id, messageId, groupName, paymentMethodNames, targets }: ActivatedInvoice,
): Promise<void> => {
  const db = drizzle(d1);
  const matchesDraft = and(eq(invoices.id, id), eq(invoices.status, "draft"));
  const createPaymentMethodInsertQuery = (name: string) => db
    .insert(invoicePaymentMethods, "invoiceId", "name")
    .select(sql`select ${id}, ${name} from ${invoices} where ${matchesDraft}`);
  const createTargetInsertQuery = ({ userId, displayName }: InvoiceTarget) => db
    .insert(invoiceTargets, "invoiceId", "userId", "displayName", "state", "paidMethodName")
    .select(sql`select ${id}, ${userId}, ${displayName}, ${"unpaid"}, null from ${invoices} where ${matchesDraft}`);
  const [firstName, ...otherNames] = paymentMethodNames;

  await db.batch([
    createPaymentMethodInsertQuery(firstName),
    ...otherNames.map(createPaymentMethodInsertQuery),
    ...targets.map(createTargetInsertQuery),
    // NOTE: 先に更新するとほかの文の条件（状態「draft」）を満たさなくなるため最後に更新
    db.update(invoices)
      .set({ status: "active", messageId, groupName })
      .where(matchesDraft),
  ]);
};

export const cancelInvoice = async (
  d1: Env["DB"],
  { id, creatorId }: { id: Uint8Array; creatorId: string; },
): Promise<boolean> => {
  const updatedRows = await drizzle(d1)
    .update(invoices)
    .set({ status: "cancelled" })
    .where(and(
      eq(invoices.id, id),
      eq(invoices.creatorId, creatorId),
      eq(invoices.status, "active"),
    ))
    .returning();

  return updatedRows.length > 0;
};
