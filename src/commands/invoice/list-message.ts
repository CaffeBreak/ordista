import type {
  APIMessageTopLevelComponent,
  APISelectMenuOption,
} from "discord-api-types/v10";

import { ComponentType } from "discord-api-types/v10";

import type { ViewerInvoice } from "../../db/viewer-invoices.ts";

import { viewInvoiceCustomId } from "./definition.ts";
import { toAmountText, toDueDateText } from "./message.ts";
import {
  createTargetLines,
  createViewerLines,
  stateNames,
} from "./state-text.ts";

// NOTE: 選択メニューに表示できる選択肢の上限
export const maxListedInvoices = 25;

const maxTextDisplayLength = 4000;

const maxOptionLabelLength = 100;

const ellipsis = "…";

const createListItemText = (
  invoice: ViewerInvoice,
  viewerId: string,
): string => {
  const { guildId, channelId, messageId, title, targets } = invoice;
  const confirmedCount = targets
    .filter(({ state }) => state === "confirmed")
    .length;
  const stateLines = invoice.creatorId === viewerId
    ? [
      ...createTargetLines(targets, "unpaid"),
      ...createTargetLines(targets, "paid"),
      ...(confirmedCount > 0
        ? [`${stateNames.confirmed}：${confirmedCount}人`]
        : []),
    ]
    : createViewerLines(invoice, viewerId);

  return [
    `- ${title}`,
    ...[
      toAmountText(invoice.amount),
      toDueDateText(invoice.dueDate),
      ...stateLines,
      `請求メッセージ：https://discord.com/channels/${guildId}/${channelId}/${messageId}`,
    ].map((line) => `  - ${line}`),
  ].join("\n");
};

const createListText = (
  invoices: ViewerInvoice[],
  viewerId: string,
  isOmitted: boolean,
): string => {
  const createSection = (heading: string, items: ViewerInvoice[]) => (
    items.length === 0
      ? []
      : [[
        heading,
        ...items.map((invoice) => createListItemText(invoice, viewerId)),
      ].join("\n")]
  );

  return [
    ...(isOmitted
      ? [`請求が多いため、新しい順に${invoices.length}件だけを表示しています`]
      : []),
    ...createSection(
      "自分が作った請求",
      invoices.filter(({ creatorId }) => creatorId === viewerId),
    ),
    ...createSection(
      "自分宛ての請求",
      invoices.filter(({ creatorId }) => creatorId !== viewerId),
    ),
  ].join("\n\n");
};

const toOptionLabel = (title: string): string => {
  if (title.length <= maxOptionLabelLength) {
    return title;
  }

  let label = "";
  // NOTE: サロゲートペアの分割を避けるためコードポイントごとに追加
  for (const character of title) {
    if ((label + character + ellipsis).length > maxOptionLabelLength) {
      break;
    }
    label += character;
  }

  return label + ellipsis;
};

const toOption = (
  { id, title, amount, dueDate }: ViewerInvoice,
): APISelectMenuOption => ({
  label: toOptionLabel(title),
  value: id.toHex(),
  description: `${toAmountText(amount)}・${toDueDateText(dueDate)}`,
});

export const createInvoiceListComponents = (
  invoices: ViewerInvoice[],
  viewerId: string,
): APIMessageTopLevelComponent[] => {
  if (invoices.length === 0) {
    return [
      { type: ComponentType.TextDisplay, content: "該当する請求はありません" },
    ];
  }

  const createText = (listedInvoices: ViewerInvoice[]): string => (
    createListText(
      listedInvoices,
      viewerId,
      listedInvoices.length < invoices.length,
    )
  );
  let listedInvoices = invoices.slice(0, maxListedInvoices);
  while (createText(listedInvoices).length > maxTextDisplayLength) {
    listedInvoices = listedInvoices.slice(0, -1);
  }

  return [
    { type: ComponentType.TextDisplay, content: createText(listedInvoices) },
    {
      type: ComponentType.ActionRow,
      components: [
        {
          type: ComponentType.StringSelect,
          custom_id: viewInvoiceCustomId,
          placeholder: "請求を選択",
          options: listedInvoices.map(toOption),
        },
      ],
    },
  ];
};
