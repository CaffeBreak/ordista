import type { SQL } from "drizzle-orm";

import { and, asc, eq, notExists, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import { guildPaymentMethods } from "./schema.ts";

export const maxPaymentMethodCount = 25;

type GuildPaymentMethod = typeof guildPaymentMethods.$inferSelect;

export type GuildPaymentMethodInsertResult = "inserted" | "alreadyRegistered" | "limitReached";

export type GuildPaymentMethodRenameResult = "renamed" | "notRegistered" | "newNameAlreadyRegistered";

const matchesGuildPaymentMethod = (
  { guildId, name }: GuildPaymentMethod,
): SQL | undefined => and(
  eq(guildPaymentMethods.guildId, guildId),
  eq(guildPaymentMethods.name, name),
);

export const insertGuildPaymentMethod = async (
  d1: Env["DB"],
  { guildId, name }: GuildPaymentMethod,
): Promise<GuildPaymentMethodInsertResult> => {
  const db = drizzle(d1);
  const registeredCount = db.$count(
    guildPaymentMethods,
    eq(guildPaymentMethods.guildId, guildId),
  );

  const [insertedRows, registeredRows] = await db.batch([
    db.insert(guildPaymentMethods, "guildId", "name")
      .select(sql`select ${guildId}, ${name} where ${registeredCount} < ${maxPaymentMethodCount}`)
      .onConflictDoNothing()
      .returning(),
    db.select().from(guildPaymentMethods).where(
      matchesGuildPaymentMethod({ guildId, name }),
    ),
  ]);
  if (insertedRows.length > 0) {
    return "inserted";
  }

  return registeredRows.length > 0 ? "alreadyRegistered" : "limitReached";
};

export const deleteGuildPaymentMethod = async (
  d1: Env["DB"],
  guildPaymentMethod: GuildPaymentMethod,
): Promise<boolean> => {
  const deletedRows = await drizzle(d1)
    .delete(guildPaymentMethods)
    .where(matchesGuildPaymentMethod(guildPaymentMethod))
    .returning();

  return deletedRows.length > 0;
};

export const updateGuildPaymentMethodName = async (
  d1: Env["DB"],
  { guildId, name, newName }: GuildPaymentMethod & { newName: string; },
): Promise<GuildPaymentMethodRenameResult> => {
  const db = drizzle(d1);
  const newNameRows = db.select().from(guildPaymentMethods).where(
    matchesGuildPaymentMethod({ guildId, name: newName }),
  );

  const [updatedRows, registeredRows] = await db.batch([
    db.update(guildPaymentMethods)
      .set({ name: newName })
      .where(and(
        matchesGuildPaymentMethod({ guildId, name }),
        notExists(newNameRows),
      ))
      .returning(),
    db.select().from(guildPaymentMethods).where(
      matchesGuildPaymentMethod({ guildId, name }),
    ),
  ]);
  if (updatedRows.length > 0) {
    return "renamed";
  }

  return registeredRows.length > 0 ? "newNameAlreadyRegistered" : "notRegistered";
};

export const selectGuildPaymentMethodNames = async (
  d1: Env["DB"],
  guildId: string,
): Promise<string[]> => {
  const rows = await drizzle(d1)
    .select({ name: guildPaymentMethods.name })
    .from(guildPaymentMethods)
    .where(eq(guildPaymentMethods.guildId, guildId))
    .orderBy(asc(guildPaymentMethods.name));

  return rows.map(({ name }) => name);
};
