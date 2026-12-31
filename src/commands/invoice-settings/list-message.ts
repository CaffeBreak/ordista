import type { APIMessageTopLevelComponent } from "discord-api-types/v10";

import { ButtonStyle, ComponentType } from "discord-api-types/v10";

import type {
  PaymentMethodInsertion,
  PaymentMethodInsertResult,
} from "../../db/payment-methods.ts";

import { registerPaymentMethodCustomId } from "./definition.ts";

const maxTextDisplayLength = 4000;

const resultSuffixes = {
  inserted: "を登録しました。",
  alreadyRegistered: "はすでに登録されています。",
  notRegisteredInGuild: "は支払い方法に登録されていません。",
} satisfies Record<PaymentMethodInsertResult, string>;

interface ResultLine {
  names: string[];
  suffix: string;
  shownCount: number;
}

const createListText = (names: string[]): string => {
  const lines = names.length === 0
    ? ["登録されていません。"]
    : names.map((name) => `- ${name}`);

  return ["支払い方法", ...lines].join("\n");
};

const toResultText = (lines: ResultLine[]): string => lines
  .map(({ names, suffix, shownCount }) => {
    const shownNames = names.slice(0, shownCount)
      .map((name) => `「${name}」`)
      .join("");
    const omittedCount = names.length - shownCount;
    const omittedText = omittedCount > 0 ? `ほか${omittedCount}件` : "";

    return `支払い方法${shownNames}${omittedText}${suffix}`;
  })
  .join("\n");

const createResultText = (
  insertions: PaymentMethodInsertion[],
  maxLength: number,
): string => {
  const lines = Object.entries(resultSuffixes)
    .map(([result, suffix]) => {
      const names = insertions
        .filter((insertion) => insertion.result === result)
        .map(({ name }) => name);

      return { names, suffix, shownCount: names.length };
    })
    .filter(({ names }) => names.length > 0);
  const fullText = toResultText(lines);
  if (fullText.length <= maxLength) {
    return fullText;
  }

  // NOTE: 特定の行への偏りを避けるため、各行へ1件ずつ順に名前を追加
  for (const line of lines) {
    line.shownCount = 0;
  }
  let openLines = lines;
  while (openLines.length > 0) {
    openLines = openLines.filter((line) => {
      line.shownCount += 1;
      const isFitting = line.shownCount <= line.names.length
        && toResultText(lines).length <= maxLength;
      if (!isFitting) {
        line.shownCount -= 1;
      }

      return isFitting;
    });
  }

  return toResultText(lines);
};

export const selectUnregisteredNames = (
  guildNames: string[],
  ownNames: string[],
): string[] => guildNames.filter((name) => !ownNames.includes(name));

export const createListComponents = (
  guildNames: string[],
  ownNames: string[],
): APIMessageTopLevelComponent[] => {
  const listText: APIMessageTopLevelComponent = {
    type: ComponentType.TextDisplay,
    content: createListText(guildNames),
  };
  if (selectUnregisteredNames(guildNames, ownNames).length === 0) {
    return [listText];
  }

  return [
    listText,
    {
      type: ComponentType.ActionRow,
      components: [
        {
          type: ComponentType.Button,
          style: ButtonStyle.Primary,
          label: "支払い方法を登録",
          custom_id: registerPaymentMethodCustomId,
        },
      ],
    },
  ];
};

export const createRegisteredComponents = (
  insertions: PaymentMethodInsertion[],
  guildNames: string[],
  ownNames: string[],
): APIMessageTopLevelComponent[] => {
  const listComponents = createListComponents(guildNames, ownNames);
  const resultMaxLength = maxTextDisplayLength
    - createListText(guildNames).length;

  return [
    {
      type: ComponentType.TextDisplay,
      content: createResultText(insertions, resultMaxLength),
    },
    ...listComponents,
  ];
};
