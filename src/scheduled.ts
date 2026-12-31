import type { RemindDependencies } from "./commands/invoice/remind.ts";
import type * as invoiceStore from "./db/invoices.ts";

import { remindDueInvoices } from "./commands/invoice/remind.ts";

// NOTE: 起動したCron Triggerを文字列の一致で判定するため、cloudflare.config.tsと同じ値を指定
const draftInvoiceDeletionCron = "*/5 * * * *";

const reminderCron = "0 3 * * *";

type ScheduledHandler = (
  event: { cron: string; scheduledTime: number; },
  env: Env,
) => Promise<void>;

type ScheduledDependencies = & Pick<typeof invoiceStore, "deleteExpiredDraftInvoices">
  & RemindDependencies;

export const createScheduledHandler = (
  dependencies: ScheduledDependencies,
): ScheduledHandler => async ({ cron, scheduledTime }, env) => {
  switch (cron) {
    case draftInvoiceDeletionCron:
      return dependencies.deleteExpiredDraftInvoices(env.DB, scheduledTime);
    case reminderCron:
      return remindDueInvoices(dependencies, env, scheduledTime);
    default:
      throw new Error(`Unknown cron: ${cron}`);
  }
};
