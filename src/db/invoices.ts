import { drizzle } from "drizzle-orm/d1";
import { v7 } from "uuid";

import { invoices } from "./schema.ts";

const uuidByteLength = 16;

type DraftInvoice = Pick<
  typeof invoices.$inferSelect,
  "guildId" | "channelId" | "creatorId" | "title" | "description" | "amount" | "dueDate"
>;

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
