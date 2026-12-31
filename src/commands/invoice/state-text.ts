import type {
  TargetState,
  ViewerInvoice,
  ViewerInvoiceTarget,
} from "../../db/viewer-invoices.ts";

import { toMentions } from "./message.ts";

export const stateNames = {
  unpaid: "未払い",
  paid: "支払い済み",
  confirmed: "確認済み",
} satisfies Record<TargetState, string>;

const toStateText = (
  state: TargetState,
  paidMethodName: string | null,
): string => (
  paidMethodName === null
    ? stateNames[state]
    : `${stateNames[state]}（${paidMethodName}）`
);

export const createTargetLines = (
  targets: ViewerInvoiceTarget[],
  state: TargetState,
): string[] => {
  const targetsByMethodName = Map.groupBy(
    targets.filter((target) => target.state === state),
    ({ paidMethodName }) => paidMethodName,
  );

  return [...targetsByMethodName].map(([paidMethodName, members]) => {
    const mentions = toMentions(members.map(({ userId }) => userId));

    return `${toStateText(state, paidMethodName)}：${mentions}`;
  });
};

export const createViewerLines = (
  { creatorId, targets }: ViewerInvoice,
  viewerId: string,
): string[] => {
  const viewerTargets = targets.filter(({ userId }) => userId === viewerId);

  return [
    `請求者：${toMentions([creatorId])}`,
    ...viewerTargets.map(({ state, paidMethodName }) => (
      `支払い状況：${toStateText(state, paidMethodName)}`
    )),
  ];
};
