import { env } from "cloudflare:workers";
import { drizzle } from "drizzle-orm/d1";
import { describe, expect, it } from "vitest";

import { selectDueInvoices } from "./due-invoices.ts";
import { invoicePaymentMethods, invoices, invoiceTargets } from "./schema.ts";

type Invoice = typeof invoices.$inferSelect;

type TargetState = typeof invoiceTargets.$inferSelect["state"];

const db = drizzle(env.DB);

const dueDate = "2027-01-15";

const createId = (order: number): Uint8Array => new Uint8Array(16).fill(order);

const insertInvoice = async (
  order: number,
  targets: Record<string, TargetState>,
  override: Partial<Invoice> = {},
): Promise<void> => {
  const invoiceId = createId(order);
  await db.insert(invoices).values({
    id: invoiceId,
    status: "active",
    guildId: "200",
    channelId: `30${order}`,
    messageId: `90${order}`,
    creatorId: "100",
    title: `請求${order}`,
    description: "説明",
    amount: 5000,
    dueDate,
    groupName: "忘年会",
    ...override,
  });
  await db.insert(invoicePaymentMethods).values({ invoiceId, name: "現金" });
  await db.insert(invoiceTargets).values(
    Object.entries(targets).map(([userId, state]) => ({
      invoiceId,
      userId,
      displayName: `名前${userId}`,
      state,
      paidMethodName: state === "unpaid" ? null : "現金",
    })),
  );
};

const createDueInvoice = (order: number, unpaidUserIds: string[]) => ({
  id: createId(order),
  channelId: `30${order}`,
  messageId: `90${order}`,
  creatorId: "100",
  title: `請求${order}`,
  amount: 5000,
  dueDate,
  unpaidUserIds,
});

describe("selectDueInvoices", () => {
  it("[positive] 指定した期日の請求が複数あるとき、未払いの人がいる請求を未払いの人だけを付けて返す", async () => {
    await insertInvoice(1, {
      201: "unpaid",
      202: "paid",
      203: "confirmed",
      204: "unpaid",
    });
    await insertInvoice(2, { 201: "paid", 202: "confirmed" });
    await insertInvoice(3, { 201: "unpaid" });

    const result = await selectDueInvoices(env.DB, dueDate);

    expect(result).toEqual([
      createDueInvoice(1, ["201", "204"]),
      createDueInvoice(3, ["201"]),
    ]);
  });

  it.each([
    { condition: "期日が前日", override: { dueDate: "2027-01-14" } },
    { condition: "期日が翌日", override: { dueDate: "2027-01-16" } },
    { condition: "状態が「draft」", override: { status: "draft" } },
    { condition: "状態が「cancelled」", override: { status: "cancelled" } },
  ] as const)("[positive] 請求の「$condition」のとき、その請求を返さない", async ({ override }) => {
    await insertInvoice(1, { 201: "unpaid" }, override);

    const result = await selectDueInvoices(env.DB, dueDate);

    expect(result).toEqual([]);
  });
});
