import { env } from "cloudflare:workers";
import { asc } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { describe, expect, it } from "vitest";

import {
  deleteGuildPaymentMethod,
  insertGuildPaymentMethod,
  selectGuildPaymentMethodNames,
  updateGuildPaymentMethodName,
} from "./guild-payment-methods.ts";
import { guildPaymentMethods } from "./schema.ts";

type GuildPaymentMethod = typeof guildPaymentMethods.$inferSelect;

const guildId = "200";
const otherGuildId = "201";

const db = drizzle(env.DB);

const createGuildPaymentMethods = (
  ownerGuildId: string,
  count: number,
): GuildPaymentMethod[] => Array.from({ length: count }, (_, index) => ({
  guildId: ownerGuildId,
  name: `方法${String(index + 1).padStart(2, "0")}`,
}));

const selectGuildPaymentMethods = async (): Promise<GuildPaymentMethod[]> => db
  .select()
  .from(guildPaymentMethods)
  .orderBy(asc(guildPaymentMethods.guildId), asc(guildPaymentMethods.name));

describe("insertGuildPaymentMethod", () => {
  it("[positive] 登録済みが24件のとき、25件目を登録して「inserted」を返す", async () => {
    const registered = createGuildPaymentMethods(guildId, 24);
    await db.insert(guildPaymentMethods).values(registered);

    const result = await insertGuildPaymentMethod(env.DB, { guildId, name: "現金" });

    expect(result).toBe("inserted");
    expect(await selectGuildPaymentMethods()).toEqual([
      ...registered,
      { guildId, name: "現金" },
    ]);
  });

  it("[positive] ほかのサーバーが同じ名前を含む25件を登録済みのとき、登録して「inserted」を返す", async () => {
    const registered = createGuildPaymentMethods(otherGuildId, 25);
    await db.insert(guildPaymentMethods).values(registered);

    const result = await insertGuildPaymentMethod(env.DB, {
      guildId,
      name: "方法01",
    });

    expect(result).toBe("inserted");
    expect(await selectGuildPaymentMethods()).toEqual([
      { guildId, name: "方法01" },
      ...registered,
    ]);
  });

  it.each([
    {
      condition: "登録済みが25件で、同じ名前の登録がほかのサーバーにだけある",
      registered: [
        ...createGuildPaymentMethods(guildId, 25),
        { guildId: otherGuildId, name: "現金" },
      ],
      name: "現金",
      want: "limitReached",
    },
    {
      condition: "登録済みが25件で、同じ名前がある",
      registered: createGuildPaymentMethods(guildId, 25),
      name: "方法25",
      want: "alreadyRegistered",
    },
    {
      condition: "登録済みが24件で、同じ名前がある",
      registered: createGuildPaymentMethods(guildId, 24),
      name: "方法24",
      want: "alreadyRegistered",
    },
  ])("[negative] 「$condition」とき、登録済みのサーバーの支払い方法を変更せずに「$want」を返す", async ({ registered, name, want }) => {
    await db.insert(guildPaymentMethods).values(registered);

    const result = await insertGuildPaymentMethod(env.DB, { guildId, name });

    expect(result).toBe(want);
    expect(await selectGuildPaymentMethods()).toEqual(registered);
  });

  it("[negative] 登録済みが24件で、異なる名前の2件の登録が同時に届いたとき、1件だけを登録する", async () => {
    const registered = createGuildPaymentMethods(guildId, 24);
    await db.insert(guildPaymentMethods).values(registered);

    const results = await Promise.all([
      insertGuildPaymentMethod(env.DB, { guildId, name: "現金" }),
      insertGuildPaymentMethod(env.DB, { guildId, name: "銀行振込" }),
    ]);

    expect(results.toSorted()).toEqual(["inserted", "limitReached"]);
    expect(await selectGuildPaymentMethods()).toHaveLength(25);
  });
});

describe("updateGuildPaymentMethodName", () => {
  it.each([
    {
      condition: "新しい名前がどのサーバーにもない",
      other: [{ guildId: otherGuildId, name: "現金" }],
    },
    {
      condition: "新しい名前がほかのサーバーにだけある",
      other: [
        { guildId: otherGuildId, name: "現金" },
        { guildId: otherGuildId, name: "銀行振込" },
      ],
    },
  ])("[positive] 「$condition」とき、そのサーバーの名前だけを変更して「renamed」を返す", async ({ other }) => {
    await db.insert(guildPaymentMethods).values([
      { guildId, name: "現金" },
      ...other,
    ]);

    const result = await updateGuildPaymentMethodName(env.DB, {
      guildId,
      name: "現金",
      newName: "銀行振込",
    });

    expect(result).toBe("renamed");
    expect(await selectGuildPaymentMethods()).toEqual([
      { guildId, name: "銀行振込" },
      ...other,
    ]);
  });

  it.each([
    {
      condition: "変更前の名前がほかのサーバーにだけある",
      name: "電子マネー",
      newName: "カード",
      want: "notRegistered",
    },
    {
      condition: "変更前の名前が未登録で、新しい名前が登録済み",
      name: "カード",
      newName: "現金",
      want: "notRegistered",
    },
    {
      condition: "新しい名前が登録済み",
      name: "現金",
      newName: "銀行振込",
      want: "newNameAlreadyRegistered",
    },
    {
      condition: "変更前と新しい名前が同じ",
      name: "現金",
      newName: "現金",
      want: "newNameAlreadyRegistered",
    },
  ])("[negative] 「$condition」とき、サーバーの支払い方法を変更せずに「$want」を返す", async ({ name, newName, want }) => {
    const registered = [
      { guildId, name: "現金" },
      { guildId, name: "銀行振込" },
      { guildId: otherGuildId, name: "電子マネー" },
    ];
    await db.insert(guildPaymentMethods).values(registered);

    const result = await updateGuildPaymentMethodName(env.DB, {
      guildId,
      name,
      newName,
    });

    expect(result).toBe(want);
    expect(await selectGuildPaymentMethods()).toEqual(registered);
  });
});

describe("deleteGuildPaymentMethod", () => {
  it("[positive] 同じ名前がほかのサーバーにもあるとき、そのサーバーの行だけを削除して「true」を返す", async () => {
    await db.insert(guildPaymentMethods).values([
      { guildId, name: "現金" },
      { guildId, name: "銀行振込" },
      { guildId: otherGuildId, name: "現金" },
    ]);

    const result = await deleteGuildPaymentMethod(env.DB, {
      guildId,
      name: "現金",
    });

    expect(result).toBe(true);
    expect(await selectGuildPaymentMethods()).toEqual([
      { guildId, name: "銀行振込" },
      { guildId: otherGuildId, name: "現金" },
    ]);
  });

  it("[negative] 名前がほかのサーバーにだけあるとき、行を変更せずに「false」を返す", async () => {
    const registered = [
      { guildId, name: "銀行振込" },
      { guildId: otherGuildId, name: "現金" },
    ];
    await db.insert(guildPaymentMethods).values(registered);

    const result = await deleteGuildPaymentMethod(env.DB, {
      guildId,
      name: "現金",
    });

    expect(result).toBe(false);
    expect(await selectGuildPaymentMethods()).toEqual(registered);
  });
});

describe("selectGuildPaymentMethodNames", () => {
  it("[positive] ほかのサーバーにも支払い方法があるとき、そのサーバーの名前だけを名前順で返す", async () => {
    await db.insert(guildPaymentMethods).values([
      { guildId, name: "銀行振込" },
      { guildId: otherGuildId, name: "電子マネー" },
      { guildId, name: "現金" },
      { guildId, name: "PayPay" },
    ]);

    const names = await selectGuildPaymentMethodNames(env.DB, guildId);

    expect(names).toEqual(["PayPay", "現金", "銀行振込"]);
  });
});
