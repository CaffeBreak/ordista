import type { SQL } from "drizzle-orm";

import { and, asc, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import { guildPaymentMethods, paymentMethods } from "./schema.ts";

type PaymentMethod = typeof paymentMethods.$inferSelect;

export type PaymentMethodInsertResult = "inserted" | "alreadyRegistered" | "notRegisteredInGuild";

const matchesOwner = (
  { guildId, userId }: Pick<PaymentMethod, "guildId" | "userId">,
): SQL | undefined => and(
  eq(paymentMethods.guildId, guildId),
  eq(paymentMethods.userId, userId),
);

const matchesPaymentMethod = (
  paymentMethod: PaymentMethod,
): SQL | undefined => and(
  matchesOwner(paymentMethod),
  eq(paymentMethods.name, paymentMethod.name),
);

export const insertPaymentMethod = async (
  d1: Env["DB"],
  { guildId, userId, name }: PaymentMethod,
): Promise<PaymentMethodInsertResult> => {
  const db = drizzle(d1);
  const matchesGuildName = and(
    eq(guildPaymentMethods.guildId, guildId),
    eq(guildPaymentMethods.name, name),
  );

  const [insertedRows, registeredRows] = await db.batch([
    db.insert(paymentMethods, "guildId", "userId", "name")
      .select(sql`select ${guildId}, ${userId}, ${name} from ${guildPaymentMethods} where ${matchesGuildName}`)
      .onConflictDoNothing()
      .returning(),
    db.select().from(paymentMethods).where(
      matchesPaymentMethod({ guildId, userId, name }),
    ),
  ]);
  if (insertedRows.length > 0) {
    return "inserted";
  }

  return registeredRows.length > 0 ? "alreadyRegistered" : "notRegisteredInGuild";
};

export const deletePaymentMethod = async (
  d1: Env["DB"],
  paymentMethod: PaymentMethod,
): Promise<boolean> => {
  const deletedRows = await drizzle(d1)
    .delete(paymentMethods)
    .where(matchesPaymentMethod(paymentMethod))
    .returning();

  return deletedRows.length > 0;
};

export const selectPaymentMethodNames = async (
  d1: Env["DB"],
  owner: Pick<PaymentMethod, "guildId" | "userId">,
): Promise<string[]> => {
  const rows = await drizzle(d1)
    .select({ name: paymentMethods.name })
    .from(paymentMethods)
    .where(matchesOwner(owner))
    .orderBy(asc(paymentMethods.name));

  return rows.map(({ name }) => name);
};
