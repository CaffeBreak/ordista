import { env } from "cloudflare:workers";
import { asc } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { describe, expect, it } from "vitest";

import {
  selectInvoicePaymentMethodNames,
  selectInvoiceTargetState,
  updatePaidTargets,
  updateUnpaidTargetToPaid,
} from "./invoice-targets.ts";
import { invoicePaymentMethods, invoices, invoiceTargets } from "./schema.ts";

type Invoice = typeof invoices.$inferSelect;
type InvoiceTarget = typeof invoiceTargets.$inferSelect;

const db = drizzle(env.DB);

const invoiceId = Uint8Array.fromHex("0199000a0b0c700d800e0f10abcdef00");
const otherInvoiceId = Uint8Array.fromHex("0199000a0b0c700d800e0f10abcdef01");
const userId = "201";
const otherUserId = "202";

const createTarget = (
  override: Partial<InvoiceTarget> = {},
): InvoiceTarget => ({
  invoiceId,
  userId,
  displayName: "さとう",
  state: "unpaid",
  paidMethodName: null,
  ...override,
});

const insertInvoices = async (status: Invoice["status"]): Promise<void> => {
  const invoice: Invoice = {
    id: invoiceId,
    status,
    guildId: "200",
    channelId: "300",
    messageId: "900",
    creatorId: "100",
    title: "忘年会の会費",
    description: null,
    amount: 5000,
    dueDate: "2027-01-15",
    groupName: "忘年会",
  };

  await db.insert(invoices).values([
    invoice,
    { ...invoice, id: otherInvoiceId, status: "active" },
  ]);
  await db.insert(invoicePaymentMethods).values([
    { invoiceId, name: "銀行振込" },
    { invoiceId, name: "現金" },
    { invoiceId: otherInvoiceId, name: "PayPay" },
  ]);
};

const selectTargets = async (): Promise<InvoiceTarget[]> => db
  .select()
  .from(invoiceTargets)
  .orderBy(asc(invoiceTargets.invoiceId), asc(invoiceTargets.userId));

describe("selectInvoiceTargetState", () => {
  it.each([
    { invoiceStatus: "active", targetState: "unpaid" },
    { invoiceStatus: "active", targetState: "confirmed" },
    { invoiceStatus: "cancelled", targetState: "unpaid" },
  ] as const)("[positive] 請求が「$invoiceStatus」で請求先が「$targetState」のとき、両方の状態を返す", async ({ invoiceStatus, targetState }) => {
    await insertInvoices(invoiceStatus);
    await db.insert(invoiceTargets).values([
      createTarget({ state: targetState }),
      createTarget({ userId: otherUserId, state: "paid" }),
      createTarget({ invoiceId: otherInvoiceId, state: "paid" }),
    ]);

    const state = await selectInvoiceTargetState(env.DB, { invoiceId, userId });

    expect(state).toEqual({ invoiceStatus, targetState });
  });

  it("[positive] 請求先でない人を指定したとき、請求先の状態がnullになる", async () => {
    await insertInvoices("active");
    await db.insert(invoiceTargets).values([
      createTarget({ userId: otherUserId }),
      createTarget({ invoiceId: otherInvoiceId }),
    ]);

    const state = await selectInvoiceTargetState(env.DB, { invoiceId, userId });

    expect(state).toEqual({ invoiceStatus: "active", targetState: null });
  });

  it("[negative] 請求が無いとき、undefinedを返す", async () => {
    const state = await selectInvoiceTargetState(env.DB, { invoiceId, userId });

    expect(state).toBeUndefined();
  });
});

describe("selectInvoicePaymentMethodNames", () => {
  it("[positive] ほかの請求の支払い方法があるとき、指定した請求の名前だけを名前の順に返す", async () => {
    await insertInvoices("active");

    const names = await selectInvoicePaymentMethodNames(env.DB, invoiceId);

    expect(names).toEqual(["現金", "銀行振込"]);
  });
});

describe("updateUnpaidTargetToPaid", () => {
  const otherTargets = [
    createTarget({ userId: otherUserId }),
    createTarget({ invoiceId: otherInvoiceId }),
  ];

  it("[positive] 有効な請求の未払いの請求先を指定したとき、その請求先だけを「paid」にしてtrueを返す", async () => {
    await insertInvoices("active");
    await db.insert(invoiceTargets).values([createTarget(), ...otherTargets]);

    const isUpdated = await updateUnpaidTargetToPaid(env.DB, {
      invoiceId,
      userId,
      paidMethodName: "現金",
    });

    expect(isUpdated).toBe(true);
    expect(await selectTargets()).toEqual([
      createTarget({ state: "paid", paidMethodName: "現金" }),
      ...otherTargets,
    ]);
  });

  it.each<{ condition: string; status: Invoice["status"]; targets: InvoiceTarget[]; }>([
    {
      condition: "請求先が「paid」",
      status: "active",
      targets: [createTarget({ state: "paid", paidMethodName: "銀行振込" })],
    },
    {
      condition: "請求先が「confirmed」",
      status: "active",
      targets: [
        createTarget({ state: "confirmed", paidMethodName: "銀行振込" }),
      ],
    },
    {
      condition: "請求が「cancelled」",
      status: "cancelled",
      targets: [createTarget()],
    },
    { condition: "請求先でない人を指定した", status: "active", targets: [] },
  ])("[negative] 「$condition」とき、何も変えずにfalseを返す", async ({ status, targets }) => {
    await insertInvoices(status);
    await db.insert(invoiceTargets).values([...targets, ...otherTargets]);

    const isUpdated = await updateUnpaidTargetToPaid(env.DB, {
      invoiceId,
      userId,
      paidMethodName: "現金",
    });

    expect(isUpdated).toBe(false);
    expect(await selectTargets()).toEqual([...targets, ...otherTargets]);
  });
});

describe("updatePaidTargets", () => {
  const paidTarget = createTarget({ state: "paid", paidMethodName: "現金" });
  const otherTargets = [
    createTarget({ userId: "203", state: "paid", paidMethodName: "現金" }),
    createTarget({
      invoiceId: otherInvoiceId,
      state: "paid",
      paidMethodName: "PayPay",
    }),
  ];

  it.each([
    { state: "confirmed", paidMethodName: "現金" },
    { state: "unpaid", paidMethodName: null },
  ] as const)("[positive] 「$state」にする請求先に「paid」と「paid」以外の人を指定したとき、「paid」の人だけを変えて人数を返す", async ({ state, paidMethodName }) => {
    const confirmedTarget = createTarget({
      userId: otherUserId,
      state: "confirmed",
      paidMethodName: "銀行振込",
    });
    await insertInvoices("active");
    await db.insert(invoiceTargets)
      .values([paidTarget, confirmedTarget, ...otherTargets]);

    const updatedCount = await updatePaidTargets(env.DB, {
      invoiceId,
      creatorId: "100",
      userIds: [userId, otherUserId],
      state,
    });

    expect(updatedCount).toBe(1);
    expect(await selectTargets()).toEqual([
      createTarget({ state, paidMethodName }),
      confirmedTarget,
      ...otherTargets,
    ]);
  });

  it.each<{ condition: string; status: Invoice["status"]; creatorId: string; }>([
    {
      condition: "請求者でない人が指定した",
      status: "active",
      creatorId: "101",
    },
    {
      condition: "請求が「cancelled」",
      status: "cancelled",
      creatorId: "100",
    },
  ])("[negative] 「$condition」とき、何も変えずに0を返す", async ({ status, creatorId }) => {
    await insertInvoices(status);
    await db.insert(invoiceTargets).values([paidTarget, ...otherTargets]);

    const updatedCount = await updatePaidTargets(env.DB, {
      invoiceId,
      creatorId,
      userIds: [userId],
      state: "confirmed",
    });

    expect(updatedCount).toBe(0);
    expect(await selectTargets()).toEqual([paidTarget, ...otherTargets]);
  });
});
