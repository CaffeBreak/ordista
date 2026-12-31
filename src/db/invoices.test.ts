import { env } from "cloudflare:workers";
import { drizzle } from "drizzle-orm/d1";
import { stringify, version } from "uuid";
import { describe, expect, it } from "vitest";

import { insertDraftInvoice } from "./invoices.ts";
import { invoices } from "./schema.ts";

const db = drizzle(env.DB);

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
