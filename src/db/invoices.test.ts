import { env } from "cloudflare:workers";
import { asc } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { stringify, v7, version } from "uuid";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  activateInvoice,
  cancelInvoice,
  deleteExpiredDraftInvoices,
  insertDraftInvoice,
  selectDraftInvoice,
  selectGroupNames,
  selectInvoiceStatus,
} from "./invoices.ts";
import { invoicePaymentMethods, invoices, invoiceTargets } from "./schema.ts";

type Invoice = typeof invoices.$inferSelect;

const db = drizzle(env.DB);

const now = new Date("2026-12-31T03:00:00Z");

const fiveMinutesMs = 5 * 60 * 1000;

const createId = (msecs: number): Uint8Array => v7(
  { msecs, random: new Uint8Array(16).fill(0xFF), seq: 1 },
  new Uint8Array(16),
);

const createInvoice = (
  override: Partial<Invoice> = {},
): Invoice => ({
  id: createId(now.getTime()),
  status: "draft",
  guildId: "200",
  channelId: "300",
  messageId: null,
  creatorId: "100",
  title: "忘年会の会費",
  description: null,
  amount: 5000,
  dueDate: "2027-01-15",
  groupName: null,
  ...override,
});

describe("insertDraftInvoice", () => {
  it("[positive] 入力中の請求を渡したとき、「draft」の行を追加して行のUUIDバージョン7のIDを返す", async () => {
    const invoice = {
      guildId: "200",
      channelId: "300",
      creatorId: "100",
      title: "忘年会の会費",
      description: "12月の忘年会の会費です",
      amount: Number.MAX_SAFE_INTEGER,
      dueDate: "2027-01-15",
    };

    const id = await insertDraftInvoice(env.DB, invoice);

    expect(id.byteLength).toBe(16);
    expect(version(stringify(id))).toBe(7);
    expect(await db.select().from(invoices)).toEqual([
      { ...invoice, id, status: "draft", messageId: null, groupName: null },
    ]);
  });
});

describe("selectDraftInvoice", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(now);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    { age: 0 },
    { age: fiveMinutesMs },
  ])("[positive] 作成から「$age」ミリ秒の入力中の請求があるとき、その行を返す", async ({ age }) => {
    const invoice = createInvoice({ id: createId(now.getTime() - age) });
    await db.insert(invoices).values([
      createInvoice({ id: createId(now.getTime() - 1000), title: "ほか" }),
      invoice,
    ]);

    const result = await selectDraftInvoice(env.DB, invoice.id);

    expect(result).toEqual(invoice);
  });

  it("[positive] 作成からちょうど5分で乱数部分が最小のIDのとき、その行を返す", async () => {
    const id = v7(
      {
        msecs: now.getTime() - fiveMinutesMs,
        random: new Uint8Array(16),
        seq: 0,
      },
      new Uint8Array(16),
    );
    await db.insert(invoices).values(createInvoice({ id }));

    const result = await selectDraftInvoice(env.DB, id);

    expect(result).toEqual(createInvoice({ id }));
  });

  it.each<{ condition: string; override: Partial<Invoice>; }>([
    {
      condition: "作成から5分を1ミリ秒過ぎている",
      override: { id: createId(now.getTime() - fiveMinutesMs - 1) },
    },
    { condition: "状態が「active」", override: { status: "active" } },
    { condition: "状態が「cancelled」", override: { status: "cancelled" } },
  ])("[negative] 「$condition」とき、undefinedを返す", async ({ override }) => {
    const invoice = createInvoice(override);
    await db.insert(invoices).values(invoice);

    const result = await selectDraftInvoice(env.DB, invoice.id);

    expect(result).toBeUndefined();
  });

  it("[negative] 指定のIDの行が無いとき、undefinedを返す", async () => {
    await db.insert(invoices).values(createInvoice());

    const missingId = createId(now.getTime() + 1);

    const result = await selectDraftInvoice(env.DB, missingId);

    expect(result).toBeUndefined();
  });
});

describe("deleteExpiredDraftInvoices", () => {
  it("[positive] 作成から5分を過ぎた請求と過ぎていない請求があるとき、5分を過ぎた「draft」だけを削除する", async () => {
    const expiredMs = now.getTime() - fiveMinutesMs - 1;
    const expiredDrafts = [
      createInvoice({ id: createId(expiredMs) }),
      createInvoice({ id: createId(expiredMs - fiveMinutesMs) }),
    ];
    const remainingInvoices = [
      createInvoice({ id: createId(expiredMs - 2), status: "active" }),
      createInvoice({ id: createId(expiredMs - 1), status: "cancelled" }),
      createInvoice({ id: createId(now.getTime() - fiveMinutesMs) }),
      createInvoice(),
    ];
    await db.insert(invoices).values([...expiredDrafts, ...remainingInvoices]);

    await deleteExpiredDraftInvoices(env.DB, now.getTime());

    expect(await db.select().from(invoices).orderBy(asc(invoices.id)))
      .toEqual(remainingInvoices);
  });
});

describe("selectInvoiceStatus", () => {
  it.each(["draft", "active", "cancelled"] as const)("[positive] 指定した請求の状態が「%s」のとき、その状態を返す", async (status) => {
    const invoice = createInvoice({ status });
    const otherStatus = status === "draft" ? "active" : "draft";
    await db.insert(invoices).values([
      createInvoice({ id: createId(now.getTime() - 1), status: otherStatus }),
      invoice,
    ]);

    const result = await selectInvoiceStatus(env.DB, invoice.id);

    expect(result).toBe(status);
  });
});

describe("selectGroupNames", () => {
  const createGroupInvoice = (
    order: number,
    override: Partial<Invoice>,
  ): Invoice => createInvoice({
    id: createId(now.getTime() + order),
    status: "active",
    ...override,
  });

  it("[positive] 同じ名前の請求が複数あるとき、名前ごとの最も新しい請求の順に重複なく返す", async () => {
    await db.insert(invoices).values([
      createGroupInvoice(1, { groupName: "旅行" }),
      createGroupInvoice(2, { groupName: "忘年会" }),
      createGroupInvoice(3, { groupName: "新年会" }),
      createGroupInvoice(4, { groupName: "旅行" }),
      createGroupInvoice(5, { groupName: null }),
    ]);

    const names = await selectGroupNames(env.DB, "200");

    expect(names).toEqual(["旅行", "新年会", "忘年会"]);
  });

  it("[positive] ほかのサーバーと有効でない請求があるとき、そのサーバーの有効な請求の名前だけを返す", async () => {
    await db.insert(invoices).values([
      createGroupInvoice(1, { groupName: "有効" }),
      createGroupInvoice(2, { groupName: "ほかのサーバー", guildId: "201" }),
      createGroupInvoice(3, { groupName: "入力中", status: "draft" }),
      createGroupInvoice(4, { groupName: "取り消し", status: "cancelled" }),
    ]);

    const names = await selectGroupNames(env.DB, "200");

    expect(names).toEqual(["有効"]);
  });

  it("[positive] 名前が26件あるとき、新しい順に25件を返す", async () => {
    for (let order = 0; order < 26; order += 1) {
      await db.insert(invoices)
        .values(createGroupInvoice(order, { groupName: `group-${order}` }));
    }

    const names = await selectGroupNames(env.DB, "200");

    expect(names).toEqual(
      Array.from({ length: 25 }, (_, index) => `group-${25 - index}`),
    );
  });
});

describe("activateInvoice", () => {
  const invoice = createInvoice();
  const other = createInvoice({
    id: createId(now.getTime() + 1),
    title: "ほか",
  });
  const activation: Parameters<typeof activateInvoice>[1] = {
    id: invoice.id,
    messageId: "900",
    groupName: "忘年会",
    paymentMethodNames: ["現金", "銀行振込"],
    targets: [
      { userId: "201", displayName: "さとう" },
      { userId: "202", displayName: "鈴木" },
    ],
  };

  const selectRows = async () => ({
    invoices: await db.select().from(invoices).orderBy(asc(invoices.id)),
    paymentMethods: await db.select().from(invoicePaymentMethods)
      .orderBy(asc(invoicePaymentMethods.name)),
    targets: await db.select().from(invoiceTargets)
      .orderBy(asc(invoiceTargets.userId)),
  });

  it("[positive] 入力中の請求を指定したとき、支払い方法と請求先の行を追加して請求を「active」にする", async () => {
    await db.insert(invoices).values([invoice, other]);

    await activateInvoice(env.DB, activation);

    expect(await selectRows()).toEqual({
      invoices: [
        { ...invoice, status: "active", messageId: "900", groupName: "忘年会" },
        other,
      ],
      paymentMethods: [
        { invoiceId: invoice.id, name: "現金" },
        { invoiceId: invoice.id, name: "銀行振込" },
      ],
      targets: activation.targets.map((target) => ({
        ...target,
        invoiceId: invoice.id,
        state: "unpaid",
        paidMethodName: null,
      })),
    });
  });

  it.each(["active", "cancelled"] as const)("[negative] 状態が「%s」の請求を指定したとき、何も変えない", async (status) => {
    const changedInvoice = createInvoice({ status, messageId: "800" });
    await db.insert(invoices).values([changedInvoice, other]);

    await activateInvoice(env.DB, activation);

    expect(await selectRows()).toEqual({
      invoices: [changedInvoice, other],
      paymentMethods: [],
      targets: [],
    });
  });
});

describe("cancelInvoice", () => {
  const activeInvoice = createInvoice({
    status: "active",
    messageId: "900",
    groupName: "忘年会",
  });
  const otherInvoice = createInvoice({
    id: createId(now.getTime() + 1),
    status: "active",
    messageId: "901",
    groupName: "忘年会",
  });

  it("[positive] 請求者が「active」の請求を指定したとき、その請求だけを「cancelled」にしてtrueを返す", async () => {
    await db.insert(invoices).values([activeInvoice, otherInvoice]);

    const isCancelled = await cancelInvoice(env.DB, {
      id: activeInvoice.id,
      creatorId: "100",
    });

    expect(isCancelled).toBe(true);
    expect(await db.select().from(invoices).orderBy(asc(invoices.id)))
      .toEqual([{ ...activeInvoice, status: "cancelled" }, otherInvoice]);
  });

  it.each<{ condition: string; status: Invoice["status"]; creatorId: string; }>([
    {
      condition: "請求者でない人が指定した",
      status: "active",
      creatorId: "101",
    },
    { condition: "請求が「draft」", status: "draft", creatorId: "100" },
    { condition: "請求が「cancelled」", status: "cancelled", creatorId: "100" },
  ])("[negative] 「$condition」とき、何も変えずにfalseを返す", async ({ status, creatorId }) => {
    const invoice = { ...activeInvoice, status };
    await db.insert(invoices).values([invoice, otherInvoice]);

    const isCancelled = await cancelInvoice(env.DB, {
      id: invoice.id,
      creatorId,
    });

    expect(isCancelled).toBe(false);
    expect(await db.select().from(invoices).orderBy(asc(invoices.id)))
      .toEqual([invoice, otherInvoice]);
  });
});
