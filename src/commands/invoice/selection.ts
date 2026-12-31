import { PermissionFlagsBits } from "discord-api-types/v10";

const maxMessageLength = 2000;

export interface SelectedTarget {
  userId: string;
  isBot: boolean;
  permissions: bigint | undefined;
}

export type SelectionError = | { kind: "creatorOrBotTarget"; }
  | { kind: "nonViewerTarget"; }
  | { kind: "nonThreadMemberTarget"; }
  | { kind: "tooLongMessage"; excessLength: number; };

// NOTE: サーバーのメンバーでない人の権限はundefined
const canViewChannel = (permissions: SelectedTarget["permissions"]): boolean => (
  permissions !== undefined
  && (permissions & PermissionFlagsBits.ViewChannel) !== 0n
);

export const findSelectionErrors = (
  { creatorId, targets, messageText, threadMemberIds }: {
    creatorId: string;
    targets: SelectedTarget[];
    messageText: string;
    // NOTE: プライベートスレッド以外ではundefined
    threadMemberIds: ReadonlySet<string> | undefined;
  },
): SelectionError[] => {
  const isCreatorOrBot = ({ userId, isBot }: SelectedTarget): boolean => (
    userId === creatorId || isBot
  );
  const otherTargets = targets.filter((target) => !isCreatorOrBot(target));

  const errors: SelectionError[] = [];
  if (targets.some(isCreatorOrBot)) {
    errors.push({ kind: "creatorOrBotTarget" });
  }
  if (threadMemberIds === undefined) {
    if (otherTargets.some(({ permissions }) => !canViewChannel(permissions))) {
      errors.push({ kind: "nonViewerTarget" });
    }
  } else if (otherTargets.some(({ userId }) => !threadMemberIds.has(userId))) {
    errors.push({ kind: "nonThreadMemberTarget" });
  }
  if (messageText.length > maxMessageLength) {
    errors.push({
      kind: "tooLongMessage",
      excessLength: messageText.length - maxMessageLength,
    });
  }

  return errors;
};
