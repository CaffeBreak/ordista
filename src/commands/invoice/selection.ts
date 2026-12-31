import { PermissionFlagsBits } from "discord-api-types/v10";

const maxMessageLength = 2000;

export interface SelectedTarget {
  userId: string;
  isBot: boolean;
  permissions: bigint | undefined;
}

export type SelectionError = | { kind: "creatorOrBotTarget"; }
  | { kind: "nonViewerTarget"; }
  | { kind: "tooLongMessage"; excessLength: number; };

// NOTE: サーバーのメンバーでない人の権限はundefined
const canViewChannel = (permissions: SelectedTarget["permissions"]): boolean => (
  permissions !== undefined
  && (permissions & PermissionFlagsBits.ViewChannel) !== 0n
);

export const findSelectionErrors = (
  { creatorId, targets, messageText }: {
    creatorId: string;
    targets: SelectedTarget[];
    messageText: string;
  },
): SelectionError[] => {
  const isCreatorOrBot = ({ userId, isBot }: SelectedTarget): boolean => (
    userId === creatorId || isBot
  );
  const isNonViewer = (target: SelectedTarget): boolean => (
    !isCreatorOrBot(target) && !canViewChannel(target.permissions)
  );

  const errors: SelectionError[] = [];
  if (targets.some(isCreatorOrBot)) {
    errors.push({ kind: "creatorOrBotTarget" });
  }
  if (targets.some(isNonViewer)) {
    errors.push({ kind: "nonViewerTarget" });
  }
  if (messageText.length > maxMessageLength) {
    errors.push({
      kind: "tooLongMessage",
      excessLength: messageText.length - maxMessageLength,
    });
  }

  return errors;
};
