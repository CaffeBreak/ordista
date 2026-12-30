import { env } from "cloudflare:workers";
import { asc } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { describe, expect, it } from "vitest";

import {
  deletePaymentMethod,
  insertPaymentMethod,
  insertPaymentMethods,
  selectPaymentMethodNames,
} from "./payment-methods.ts";
import { guildPaymentMethods, paymentMethods } from "./schema.ts";

type PaymentMethod = typeof paymentMethods.$inferSelect;

const guildId = "200";
const otherGuildId = "201";
const userId = "100";
const otherUserId = "101";

const db = drizzle(env.DB);

const selectPaymentMethods = async (): Promise<PaymentMethod[]> => db
  .select()
  .from(paymentMethods)
  .orderBy(
    asc(paymentMethods.guildId),
    asc(paymentMethods.userId),
    asc(paymentMethods.name),
  );

describe("insertPaymentMethod", () => {
  it("[positive] 名前がサーバーの支払い方法にあるとき、登録して「inserted」を返す", async () => {
    await db.insert(guildPaymentMethods).values({ guildId, name: "現金" });

    const result = await insertPaymentMethod(env.DB, {
      guildId,
      userId,
      name: "現金",
    });

    expect(result).toBe("inserted");
    expect(await selectPaymentMethods()).toEqual([
      { guildId, userId, name: "現金" },
    ]);
  });

  it("[positive] ほかの利用者が同じ名前を登録済みのとき、登録して「inserted」を返す", async () => {
    await db.insert(guildPaymentMethods).values({ guildId, name: "現金" });
    await db.insert(paymentMethods)
      .values({ guildId, userId: otherUserId, name: "現金" });

    const result = await insertPaymentMethod(env.DB, {
      guildId,
      userId,
      name: "現金",
    });

    expect(result).toBe("inserted");
    expect(await selectPaymentMethods()).toEqual([
      { guildId, userId, name: "現金" },
      { guildId, userId: otherUserId, name: "現金" },
    ]);
  });

  it.each([
    {
      condition: "名前が自分の一覧に登録済み",
      name: "現金",
      want: "alreadyRegistered",
    },
    {
      condition: "名前がどのサーバーの支払い方法にもない",
      name: "カード",
      want: "notRegisteredInGuild",
    },
    {
      condition: "名前がほかのサーバーの支払い方法にだけある",
      name: "電子マネー",
      want: "notRegisteredInGuild",
    },
  ])("[negative] 「$condition」とき、自分の支払い方法を変更せずに「$want」を返す", async ({ name, want }) => {
    await db.insert(guildPaymentMethods).values([
      { guildId, name: "現金" },
      { guildId: otherGuildId, name: "電子マネー" },
    ]);
    const registered = [
      { guildId, userId, name: "現金" },
      { guildId, userId: otherUserId, name: "現金" },
      { guildId: otherGuildId, userId, name: "電子マネー" },
    ];
    await db.insert(paymentMethods).values(registered);

    const result = await insertPaymentMethod(env.DB, { guildId, userId, name });

    expect(result).toBe(want);
    expect(await selectPaymentMethods()).toEqual(registered);
  });
});

describe("deletePaymentMethod", () => {
  it("[positive] 同じ名前をほかの利用者とほかのサーバーでも登録しているとき、そのサーバーの自分の行だけを削除して「true」を返す", async () => {
    await db.insert(guildPaymentMethods).values([
      { guildId, name: "現金" },
      { guildId, name: "銀行振込" },
      { guildId: otherGuildId, name: "現金" },
    ]);
    await db.insert(paymentMethods).values([
      { guildId, userId, name: "現金" },
      { guildId, userId, name: "銀行振込" },
      { guildId, userId: otherUserId, name: "現金" },
      { guildId: otherGuildId, userId, name: "現金" },
    ]);

    const result = await deletePaymentMethod(env.DB, {
      guildId,
      userId,
      name: "現金",
    });

    expect(result).toBe(true);
    expect(await selectPaymentMethods()).toEqual([
      { guildId, userId, name: "銀行振込" },
      { guildId, userId: otherUserId, name: "現金" },
      { guildId: otherGuildId, userId, name: "現金" },
    ]);
  });

  it("[negative] 名前の登録がほかの利用者とほかのサーバーにだけあるとき、行を変更せずに「false」を返す", async () => {
    await db.insert(guildPaymentMethods).values([
      { guildId, name: "現金" },
      { guildId, name: "銀行振込" },
      { guildId: otherGuildId, name: "現金" },
    ]);
    const registered = [
      { guildId, userId, name: "銀行振込" },
      { guildId, userId: otherUserId, name: "現金" },
      { guildId: otherGuildId, userId, name: "現金" },
    ];
    await db.insert(paymentMethods).values(registered);

    const result = await deletePaymentMethod(env.DB, {
      guildId,
      userId,
      name: "現金",
    });

    expect(result).toBe(false);
    expect(await selectPaymentMethods()).toEqual(registered);
  });
});

describe("selectPaymentMethodNames", () => {
  it("[positive] ほかの利用者とほかのサーバーにも行があるとき、そのサーバーの自分の名前だけを名前順で返す", async () => {
    await db.insert(guildPaymentMethods).values([
      { guildId, name: "銀行振込" },
      { guildId, name: "現金" },
      { guildId, name: "PayPay" },
      { guildId, name: "カード" },
      { guildId: otherGuildId, name: "電子マネー" },
    ]);
    await db.insert(paymentMethods).values([
      { guildId, userId, name: "銀行振込" },
      { guildId, userId: otherUserId, name: "カード" },
      { guildId: otherGuildId, userId, name: "電子マネー" },
      { guildId, userId, name: "現金" },
      { guildId, userId, name: "PayPay" },
    ]);

    const names = await selectPaymentMethodNames(env.DB, { guildId, userId });

    expect(names).toEqual(["PayPay", "現金", "銀行振込"]);
  });
});

describe("insertPaymentMethods", () => {
  const registered = [
    { guildId, userId, name: "現金" },
    { guildId, userId: otherUserId, name: "PayPay" },
    { guildId: otherGuildId, userId, name: "カード" },
  ];

  const insertRegisteredRows = async (): Promise<void> => {
    await db.insert(guildPaymentMethods).values([
      { guildId, name: "PayPay" },
      { guildId, name: "現金" },
      { guildId, name: "銀行振込" },
      { guildId: otherGuildId, name: "カード" },
    ]);
    await db.insert(paymentMethods).values(registered);
  };

  it("[positive] 登録できる名前と登録できない名前があるとき、登録できる名前だけを登録して名前ごとの結果を返す", async () => {
    await insertRegisteredRows();

    const results = await insertPaymentMethods(env.DB, {
      guildId,
      userId,
      names: ["PayPay", "現金", "カード", "銀行振込"],
    });

    expect(results).toEqual([
      { name: "PayPay", result: "inserted" },
      { name: "現金", result: "alreadyRegistered" },
      { name: "カード", result: "notRegisteredInGuild" },
      { name: "銀行振込", result: "inserted" },
    ]);
    expect(await selectPaymentMethods()).toEqual([
      { guildId, userId, name: "PayPay" },
      { guildId, userId, name: "現金" },
      { guildId, userId, name: "銀行振込" },
      { guildId, userId: otherUserId, name: "PayPay" },
      { guildId: otherGuildId, userId, name: "カード" },
    ]);
  });

  it("[negative] どの名前も登録できないとき、自分の支払い方法を変更せずに名前ごとの結果を返す", async () => {
    await insertRegisteredRows();

    const results = await insertPaymentMethods(env.DB, {
      guildId,
      userId,
      names: ["現金", "カード"],
    });

    expect(results).toEqual([
      { name: "現金", result: "alreadyRegistered" },
      { name: "カード", result: "notRegisteredInGuild" },
    ]);
    expect(await selectPaymentMethods()).toEqual(registered);
  });
});
