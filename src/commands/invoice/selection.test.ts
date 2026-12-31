import { PermissionFlagsBits } from "discord-api-types/v10";
import { describe, expect, it } from "vitest";

import type { SelectedTarget, SelectionError } from "./selection.ts";

import { findSelectionErrors } from "./selection.ts";

const creatorId = "100";

const target: SelectedTarget = {
  userId: "200",
  isBot: false,
  permissions: PermissionFlagsBits.ViewChannel,
};

describe("findSelectionErrors", () => {
  it("[positive] 全員が閲覧できる人で字数が2000字のとき、空の一覧を返す", () => {
    const errors = findSelectionErrors({
      creatorId,
      targets: [
        target,
        {
          userId: "300",
          isBot: false,
          permissions: PermissionFlagsBits.ViewChannel
            | PermissionFlagsBits.SendMessages,
        },
      ],
      messageText: "あ".repeat(2000),
      threadMemberIds: undefined,
    });

    expect(errors).toEqual([]);
  });

  it("[positive] 全員がスレッドの参加者のとき、権限の値によらず空の一覧を返す", () => {
    const errors = findSelectionErrors({
      creatorId,
      targets: [target, { ...target, userId: "300", permissions: 0n }],
      messageText: "あ",
      threadMemberIds: new Set([creatorId, "200", "300"]),
    });

    expect(errors).toEqual([]);
  });

  it.each<{
    condition: string;
    targets: SelectedTarget[];
    messageLength: number;
    threadMemberIds?: ReadonlySet<string>;
    errors: SelectionError[];
  }>([
    {
      condition: "請求者自身を選んだ",
      targets: [{ ...target, userId: creatorId }],
      messageLength: 1,
      errors: [{ kind: "creatorOrBotTarget" }],
    },
    {
      condition: "botを選んだ",
      targets: [{ ...target, isBot: true }],
      messageLength: 1,
      errors: [{ kind: "creatorOrBotTarget" }],
    },
    {
      condition: "閲覧権限の無いbotを選んだ",
      targets: [{ ...target, isBot: true, permissions: 0n }],
      messageLength: 1,
      errors: [{ kind: "creatorOrBotTarget" }],
    },
    {
      condition: "閲覧権限の無い人を選んだ",
      targets: [{ ...target, permissions: PermissionFlagsBits.SendMessages }],
      messageLength: 1,
      errors: [{ kind: "nonViewerTarget" }],
    },
    {
      condition: "サーバーのメンバーでない人を選んだ",
      targets: [{ ...target, permissions: undefined }],
      messageLength: 1,
      errors: [{ kind: "nonViewerTarget" }],
    },
    {
      condition: "合う人と合わない人が混ざる",
      targets: [
        { ...target, userId: creatorId },
        target,
        { ...target, userId: "300", permissions: 0n },
      ],
      messageLength: 1,
      errors: [
        { kind: "creatorOrBotTarget" },
        { kind: "nonViewerTarget" },
      ],
    },
    {
      condition: "閲覧権限があるスレッドの参加者でない人を選んだ",
      targets: [target, { ...target, userId: "300" }],
      messageLength: 1,
      threadMemberIds: new Set([creatorId, "200"]),
      errors: [{ kind: "nonThreadMemberTarget" }],
    },
    {
      condition: "スレッドの参加者でないbotを選んだ",
      targets: [{ ...target, isBot: true }],
      messageLength: 1,
      threadMemberIds: new Set([creatorId]),
      errors: [{ kind: "creatorOrBotTarget" }],
    },
    {
      condition: "字数が2001字",
      targets: [target],
      messageLength: 2001,
      errors: [{ kind: "tooLongMessage", excessLength: 1 }],
    },
    {
      condition: "請求先が合わず字数が2001字",
      targets: [{ ...target, isBot: true }],
      messageLength: 2001,
      errors: [
        { kind: "creatorOrBotTarget" },
        { kind: "tooLongMessage", excessLength: 1 },
      ],
    },
  ])("[negative] 「$condition」とき、合わない項目をすべて返す", ({ targets, messageLength, threadMemberIds, errors }) => {
    const result = findSelectionErrors({
      creatorId,
      targets,
      messageText: "あ".repeat(messageLength),
      threadMemberIds,
    });

    expect(result).toEqual(errors);
  });
});
