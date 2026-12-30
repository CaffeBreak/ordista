import type { SQL } from "drizzle-orm";

import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import { guildPaymentMethods, paymentMethods } from "./schema.ts";

type PaymentMethod = typeof paymentMethods.$inferSelect;

export type PaymentMethodInsertResult = "inserted" | "alreadyRegistered" | "notRegisteredInGuild";

export interface PaymentMethodInsertion {
  name: string;
  result: PaymentMethodInsertResult;
}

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

const createInsertQuery = (
  db: ReturnType<typeof drizzle>,
  { guildId, userId, name }: PaymentMethod,
) => {
  const matchesGuildName = and(
    eq(guildPaymentMethods.guildId, guildId),
    eq(guildPaymentMethods.name, name),
  );

  return db.insert(paymentMethods, "guildId", "userId", "name")
    .select(sql`select ${guildId}, ${userId}, ${name} from ${guildPaymentMethods} where ${matchesGuildName}`)
    .onConflictDoNothing()
    .returning();
};

const toInsertResult = (
  isInserted: boolean,
  isRegistered: boolean,
): PaymentMethodInsertResult => {
  if (isInserted) {
    return "inserted";
  }

  return isRegistered ? "alreadyRegistered" : "notRegisteredInGuild";
};

export const insertPaymentMethod = async (
  d1: Env["DB"],
  paymentMethod: PaymentMethod,
): Promise<PaymentMethodInsertResult> => {
  const db = drizzle(d1);

  const [insertedRows, registeredRows] = await db.batch([
    createInsertQuery(db, paymentMethod),
    db.select().from(paymentMethods).where(matchesPaymentMethod(paymentMethod)),
  ]);

  return toInsertResult(insertedRows.length > 0, registeredRows.length > 0);
};

export const insertPaymentMethods = async (
  d1: Env["DB"],
  { guildId, userId, names }: Pick<PaymentMethod, "guildId" | "userId">
    & { names: [string, ...string[]]; },
): Promise<PaymentMethodInsertion[]> => {
  const db = drizzle(d1);
  const createNameInsertQuery = (name: string) => createInsertQuery(
    db,
    { guildId, userId, name },
  );
  const [firstName, ...otherNames] = names;

  const results = await db.batch([
    createNameInsertQuery(firstName),
    ...otherNames.map(createNameInsertQuery),
    db.select().from(paymentMethods).where(and(
      matchesOwner({ guildId, userId }),
      inArray(paymentMethods.name, names),
    )),
  ]);
  const registeredNames = new Set(results.at(-1)?.map(({ name }) => name));

  return names.map((name, index) => ({
    name,
    result: toInsertResult(
      (results[index]?.length ?? 0) > 0,
      registeredNames.has(name),
    ),
  }));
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
