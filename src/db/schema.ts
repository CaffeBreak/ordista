import {
  customType,
  foreignKey,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";

// NOTE: 組み込みのblobはBufferを返すため、Uint8Arrayへ変換する列の型を定義
const uint8ArrayBlob = customType<{
  data: Uint8Array;
  driverData: Uint8Array;
}>({
  dataType: () => "blob",
  codec: "blob",
  fromDriver: (value) => new Uint8Array(value),
});

export const invoices = sqliteTable("invoices", {
  id: uint8ArrayBlob("id").notNull(),
  status: text("status", { enum: ["draft", "active", "cancelled"] }).notNull(),
  guildId: text("guild_id").notNull(),
  channelId: text("channel_id").notNull(),
  messageId: text("message_id"),
  creatorId: text("creator_id").notNull(),
  title: text("title").notNull(),
  description: text("description"),
  amount: integer("amount").notNull(),
  dueDate: text("due_date").notNull(),
  groupName: text("group_name"),
}, (table) => [
  // NOTE: 列の.primaryKey()ではNOT NULLが出力されないため、表の制約として定義
  primaryKey({ columns: [table.id] }),
  index("invoices_creator_id_guild_id_status_idx")
    .on(table.creatorId, table.guildId, table.status),
  index("invoices_due_date_status_idx").on(table.dueDate, table.status),
  index("invoices_guild_id_status_idx").on(table.guildId, table.status),
]);

export const invoicePaymentMethods = sqliteTable("invoice_payment_methods", {
  invoiceId: uint8ArrayBlob("invoice_id").notNull(),
  name: text("name").notNull(),
}, (table) => [
  primaryKey({ columns: [table.invoiceId, table.name] }),
]);

export const invoiceTargets = sqliteTable("invoice_targets", {
  invoiceId: uint8ArrayBlob("invoice_id").notNull(),
  userId: text("user_id").notNull(),
  displayName: text("display_name").notNull(),
  state: text("state", { enum: ["unpaid", "paid", "confirmed"] }).notNull(),
  paidMethodName: text("paid_method_name"),
}, (table) => [
  primaryKey({ columns: [table.invoiceId, table.userId] }),
  foreignKey({
    columns: [table.invoiceId, table.paidMethodName],
    foreignColumns: [
      invoicePaymentMethods.invoiceId,
      invoicePaymentMethods.name,
    ],
  }),
  index("invoice_targets_user_id_state_idx").on(table.userId, table.state),
]);

export const guildPaymentMethods = sqliteTable("guild_payment_methods", {
  guildId: text("guild_id").notNull(),
  name: text("name").notNull(),
}, (table) => [
  primaryKey({ columns: [table.guildId, table.name] }),
]);

export const paymentMethods = sqliteTable("payment_methods", {
  guildId: text("guild_id").notNull(),
  userId: text("user_id").notNull(),
  name: text("name").notNull(),
}, (table) => [
  primaryKey({ columns: [table.guildId, table.userId, table.name] }),
  foreignKey({
    columns: [table.guildId, table.name],
    foreignColumns: [guildPaymentMethods.guildId, guildPaymentMethods.name],
  }).onUpdate("cascade").onDelete("cascade"),
]);
