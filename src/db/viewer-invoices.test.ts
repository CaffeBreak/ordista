import { env } from "cloudflare:workers";
import { drizzle } from "drizzle-orm/d1";
import { describe, expect, it } from "vitest";

import type { TargetState, ViewerInvoice, ViewerRole } from "./viewer-invoices.ts";

import { invoicePaymentMethods, invoices, invoiceTargets } from "./schema.ts";
import { selectViewerInvoice, selectViewerInvoices } from "./viewer-invoices.ts";

type Invoice = typeof invoices.$inferSelect;

const db = drizzle(env.DB);

const guildId = "200";
const viewerId = "100";
const otherId = "101";

const allStates: TargetState[] = ["unpaid", "paid", "confirmed"];

const createId = (order: number): Uint8Array => Uint8Array.fromHex(
  `0199000a0b0c700d800e0f10${order.toString(16).padStart(8, "0")}`,
);

const createInvoice = (
  order: number,
  { status = "active", ...override }: Partial<ViewerInvoice> = {},
): ViewerInvoice => ({
  id: createId(order),
  status,
  guildId,
  channelId: "300",
  messageId: `90${order}`,
  creatorId: viewerId,
  title: `請求${order}`,
  description: null,
  amount: 5000,
  dueDate: "2027-01-15",
  groupName: "忘年会",
  targets: [{ userId: "201", state: "unpaid", paidMethodName: null }],
  ...override,
});

const createTargets = (
  states: Record<string, TargetState>,
): ViewerInvoice["targets"] => Object.entries(states).map(
  ([userId, state]) => ({
    userId,
    state,
    paidMethodName: state === "unpaid" ? null : "現金",
  }),
);

const insertInvoices = async (rows: ViewerInvoice[]): Promise<void> => {
  for (const { targets, ...invoice } of rows) {
    await db.insert(invoices).values(invoice satisfies Invoice);
    await db.insert(invoicePaymentMethods)
      .values({ invoiceId: invoice.id, name: "現金" });
    await db.insert(invoiceTargets).values(targets.map((target) => ({
      ...target,
      invoiceId: invoice.id,
      displayName: "名前",
    })));
  }
};

const selectTitles = async (
  override: Partial<Parameters<typeof selectViewerInvoices>[1]> = {},
): Promise<string[]> => {
  const rows = await selectViewerInvoices(env.DB, {
    guildId,
    userId: viewerId,
    roles: ["creator", "target"],
    states: allStates,
    includesCompleted: false,
    limit: 25,
    ...override,
  });

  return rows.map(({ title }) => title);
};

describe("selectViewerInvoices", () => {
  it("[positive] 自分が作った請求と自分宛ての請求があるとき、新しい順に請求先を付けて返す", async () => {
    const created = createInvoice(1, {
      description: "説明",
      targets: [
        { userId: "201", state: "unpaid", paidMethodName: null },
        { userId: "202", state: "paid", paidMethodName: "現金" },
      ],
    });
    const targeted = createInvoice(2, {
      creatorId: otherId,
      targets: createTargets({ [viewerId]: "unpaid" }),
    });
    const unrelated = createInvoice(3, { creatorId: otherId });
    await insertInvoices([created, targeted, unrelated]);

    const result = await selectViewerInvoices(env.DB, {
      guildId,
      userId: viewerId,
      roles: ["creator", "target"],
      states: allStates,
      includesCompleted: false,
      limit: 25,
    });

    expect(result).toEqual([targeted, created]);
  });

  it("[positive] ほかのサーバーの請求と有効でない請求があるとき、そのサーバーの有効な請求だけを返す", async () => {
    await insertInvoices([
      createInvoice(1),
      createInvoice(2, { guildId: "299" }),
      createInvoice(3, { status: "cancelled" }),
      createInvoice(4, { status: "draft" }),
    ]);

    const titles = await selectTitles();

    expect(titles).toEqual(["請求1"]);
  });

  it.each<{ roles: ViewerRole[]; titles: string[]; }>([
    { roles: ["creator"], titles: ["請求1"] },
    { roles: ["target"], titles: ["請求2"] },
  ])("[positive] 立場が「$roles」のとき、その立場の請求だけを返す", async ({ roles, titles }) => {
    await insertInvoices([
      createInvoice(1),
      createInvoice(2, {
        creatorId: otherId,
        targets: createTargets({ [viewerId]: "unpaid" }),
      }),
    ]);

    const result = await selectTitles({ roles });

    expect(result).toEqual(titles);
  });

  it.each<{ states: TargetState[]; titles: string[]; }>([
    { states: ["unpaid"], titles: ["請求4", "請求1"] },
    { states: ["paid"], titles: ["請求5", "請求3", "請求2"] },
    { states: ["confirmed"], titles: ["請求6", "請求3"] },
    {
      states: ["unpaid", "paid"],
      titles: ["請求5", "請求4", "請求3", "請求2", "請求1"],
    },
  ])("[positive] 支払い状況が「$states」のとき、作った請求は請求先の誰か・自分宛ての請求は自分の状況で絞って返す", async ({ states, titles }) => {
    const createTargeted = (order: number, state: TargetState) => createInvoice(
      order,
      {
        creatorId: otherId,
        targets: createTargets({
          [viewerId]: state,
          201: "unpaid",
          202: "paid",
          203: "confirmed",
        }),
      },
    );
    await insertInvoices([
      createInvoice(1, { targets: createTargets({ 201: "unpaid" }) }),
      createInvoice(2, { targets: createTargets({ 201: "paid" }) }),
      createInvoice(3, {
        targets: createTargets({ 201: "confirmed", 202: "paid" }),
      }),
      createTargeted(4, "unpaid"),
      createTargeted(5, "paid"),
      createTargeted(6, "confirmed"),
    ]);

    const result = await selectTitles({ states });

    expect(result).toEqual(titles);
  });

  it.each([
    { includesCompleted: false, titles: ["請求1"] },
    { includesCompleted: true, titles: ["請求2", "請求1"] },
  ])("[positive] 完了した請求を含める指定が「$includesCompleted」のとき、「$titles」を返す", async ({ includesCompleted, titles }) => {
    await insertInvoices([
      createInvoice(1, {
        targets: createTargets({ 201: "confirmed", 202: "paid" }),
      }),
      createInvoice(2, {
        targets: createTargets({ 201: "confirmed", 202: "confirmed" }),
      }),
    ]);

    const result = await selectTitles({ includesCompleted });

    expect(result).toEqual(titles);
  });

  it("[positive] 請求の件数が上限を超えるとき、請求先の人数によらず新しい順に上限の件数を返す", async () => {
    const targets = createTargets({ 201: "unpaid", 202: "paid" });
    await insertInvoices([1, 2, 3].map(
      (order) => createInvoice(order, { targets }),
    ));

    const titles = await selectTitles({ limit: 2 });

    expect(titles).toEqual(["請求3", "請求2"]);
  });

  it("[negative] 該当する請求が無いとき、空の一覧を返す", async () => {
    await insertInvoices([createInvoice(1, { creatorId: otherId })]);

    const titles = await selectTitles();

    expect(titles).toEqual([]);
  });
});

describe("selectViewerInvoice", () => {
  it.each([
    { role: "請求者", userId: viewerId },
    { role: "請求先", userId: "202" },
  ])("[positive] 「$role」が指定したとき、全員の請求先を付けて請求を返す", async ({ userId }) => {
    const invoice = createInvoice(1, {
      targets: createTargets({ 201: "unpaid", 202: "confirmed" }),
    });
    await insertInvoices([invoice, createInvoice(2)]);

    const result = await selectViewerInvoice(env.DB, {
      id: invoice.id,
      userId,
    });

    expect(result).toEqual(invoice);
  });

  it.each<{
    condition: string;
    userId: string;
    override: Partial<ViewerInvoice>;
  }>([
    {
      condition: "請求者でも請求先でもない人が指定した",
      userId: otherId,
      override: {},
    },
    {
      condition: "請求が取り消し済み",
      userId: viewerId,
      override: { status: "cancelled" },
    },
  ])("[negative] 「$condition」とき、undefinedを返す", async ({ userId, override }) => {
    const invoice = createInvoice(1, override);
    await insertInvoices([invoice]);

    const result = await selectViewerInvoice(env.DB, {
      id: invoice.id,
      userId,
    });

    expect(result).toBeUndefined();
  });
});
