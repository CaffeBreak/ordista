import type * as invoiceStore from "./db/invoices.ts";

// NOTE: 起動したCron Triggerを文字列の一致で判定するため、cloudflare.config.tsと同じ値を指定
const draftInvoiceDeletionCron = "*/5 * * * *";

type ScheduledHandler = (
  event: { cron: string; scheduledTime: number; },
  env: Env,
) => Promise<void>;

type ScheduledStore = Pick<typeof invoiceStore, "deleteExpiredDraftInvoices">;

export const createScheduledHandler = (
  { deleteExpiredDraftInvoices }: ScheduledStore,
): ScheduledHandler => async ({ cron, scheduledTime }, env) => {
  if (cron === draftInvoiceDeletionCron) {
    await deleteExpiredDraftInvoices(env.DB, scheduledTime);
  }
};
