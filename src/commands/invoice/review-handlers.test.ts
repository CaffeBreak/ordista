import type {
  APIInteractionGuildMember,
  APIMessageComponentInteraction,
  APIModalSubmitInteraction,
} from "discord-api-types/v10";
import type { ExecutionContext } from "hono";

import { env } from "cloudflare:workers";
import {
  ButtonStyle,
  ChannelType,
  ComponentType,
  GuildMemberFlags,
  InteractionResponseType,
  InteractionType,
  Locale,
  MessageFlags,
  MessageType,
} from "discord-api-types/v10";
import { describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";

import type * as invoiceTargetStore from "../../db/invoice-targets.ts";
import type * as viewerInvoiceStore from "../../db/viewer-invoices.ts";
import type {
  ViewerInvoice,
  ViewerInvoiceTarget,
} from "../../db/viewer-invoices.ts";

import {
  createReviewButtonHandler,
  createReviewModalHandler,
} from "./review-handlers.ts";

type InvoiceTargetStore = typeof invoiceTargetStore;
type ViewerInvoiceStore = typeof viewerInvoiceStore;

const hexId = "0199000a0b0c700d800e0f10abcdef00";

const id = Uint8Array.fromHex(hexId);

const creatorId = "100";

const createTarget = (
  userId: string,
  state: ViewerInvoiceTarget["state"],
  paidMethodName: string | null = null,
): ViewerInvoiceTarget => ({
  userId,
  displayName: `名前${userId}`,
  state,
  paidMethodName,
});

const createInvoice = (targets: ViewerInvoiceTarget[]): ViewerInvoice => ({
  id,
  status: "active",
  guildId: "200",
  channelId: "300",
  messageId: "900",
  creatorId,
  title: "忘年会の会費",
  description: null,
  amount: 5000,
  dueDate: "2027-01-15",
  groupName: "忘年会",
  targets,
});

const invoice = createInvoice([
  createTarget("201", "unpaid"),
  createTarget("202", "paid", "PayPay"),
  createTarget("203", "confirmed", "現金"),
  createTarget("204", "paid", "現金"),
]);

const reviewedInvoice = createInvoice([
  createTarget("201", "unpaid"),
  createTarget("202", "confirmed", "PayPay"),
]);

const member: APIInteractionGuildMember = {
  user: {
    id: creatorId,
    username: "user",
    discriminator: "0",
    global_name: null,
    avatar: null,
  },
  roles: [],
  joined_at: "2026-12-30T00:00:00.000000+00:00",
  deaf: false,
  mute: false,
  flags: GuildMemberFlags.None,
  permissions: "0",
};

const invocation: Omit<
  APIMessageComponentInteraction,
  "data" | "message" | "type"
> = {
  id: "1",
  application_id: "2",
  token: "interaction-token",
  version: 1,
  app_permissions: "0",
  entitlements: [],
  authorizing_integration_owners: {},
  attachment_size_limit: 0,
  locale: Locale.Japanese,
  channel: { id: "300", type: ChannelType.GuildText, name: "雑談" },
  channel_id: "300",
  guild_id: "200",
  member,
};

const createButtonInteraction = (
  action: string,
): APIMessageComponentInteraction => ({
  ...invocation,
  type: InteractionType.MessageComponent,
  data: {
    component_type: ComponentType.Button,
    custom_id: `invoice ${action}:${hexId}`,
  },
  message: {
    id: "5",
    channel_id: "300",
    author: member.user,
    content: "",
    timestamp: "2026-12-30T00:00:00.000000+00:00",
    edited_timestamp: null,
    tts: false,
    mention_everyone: false,
    mentions: [],
    mention_roles: [],
    attachments: [],
    embeds: [],
    pinned: false,
    type: MessageType.Default,
  },
});

const createModalInteraction = (
  action: string,
  values: string[],
): APIModalSubmitInteraction => ({
  ...invocation,
  type: InteractionType.ModalSubmit,
  data: {
    custom_id: `invoice ${action}:${hexId}`,
    components: [
      {
        type: ComponentType.Label,
        id: 1,
        component: {
          type: ComponentType.StringSelect,
          id: 2,
          custom_id: "targets",
          values,
        },
      },
    ],
  },
});

const executionCtx: ExecutionContext = {
  waitUntil: () => {},
  passThroughOnException: () => {},
  props: {},
};

const createStore = () => ({
  selectViewerInvoice: vi.fn<ViewerInvoiceStore["selectViewerInvoice"]>()
    .mockResolvedValue(invoice),
  updatePaidTargets: vi.fn<InvoiceTargetStore["updatePaidTargets"]>()
    .mockResolvedValue(1),
});

const createText = (content: unknown) => ({
  type: ComponentType.TextDisplay,
  content,
});

const createUpdate = (components: unknown[]) => ({
  type: InteractionResponseType.UpdateMessage,
  data: {
    components,
    flags: MessageFlags.IsComponentsV2,
    allowed_mentions: { parse: [] },
  },
});

const createInvoiceText = (stateLines: string[]): string => [
  "タイトル：忘年会の会費",
  "金額：5,000円",
  "期日：2027-01-15",
  "グループ：忘年会",
  "",
  ...stateLines,
].join("\n");

const reviewedInvoiceText = createText(createInvoiceText([
  "未払い：<@201>",
  "確認済み（PayPay）：<@202>",
]));

const cancelButton = {
  type: ComponentType.Button,
  style: ButtonStyle.Danger,
  label: "請求を取り消す",
  custom_id: `invoice cancel:${hexId}`,
};

const reviewedInvoiceComponents = [
  reviewedInvoiceText,
  { type: ComponentType.ActionRow, components: [cancelButton] },
];

describe("createReviewButtonHandler", () => {
  it.each([
    {
      action: "confirm",
      title: "支払いを確認済みにする",
      label: "確認済みにする請求先",
    },
    {
      action: "reject",
      title: "支払いの報告を差し戻す",
      label: "未払いに戻す請求先",
    },
  ] as const)("[positive] 操作が「$action」で支払い済みの人がいるとき、支払い済みの人だけを選べるモーダルを返す", async ({ action, title, label }) => {
    const store = createStore();

    const response = await createReviewButtonHandler(store, action)({
      interaction: createButtonInteraction(action),
      env,
      executionCtx,
      argument: hexId,
    });

    expect(response).toEqual({
      type: InteractionResponseType.Modal,
      data: {
        custom_id: `invoice ${action}:${hexId}`,
        title,
        components: [
          {
            type: ComponentType.Label,
            label,
            component: {
              type: ComponentType.StringSelect,
              custom_id: "targets",
              required: true,
              min_values: 1,
              max_values: 2,
              options: [
                { label: "名前202", value: "202", description: "PayPay" },
                { label: "名前204", value: "204", description: "現金" },
              ],
            },
          },
        ],
      },
    });
    expect(store.selectViewerInvoice.mock.calls)
      .toEqual([[env.DB, { id, userId: creatorId }]]);
  });

  it.each([
    {
      condition: "支払い済みの人がいない",
      result: reviewedInvoice,
      components: reviewedInvoiceComponents,
    },
    {
      condition: "請求が見つからない",
      result: undefined,
      components: [createText(expect.any(String))],
    },
  ])("[negative] 「$condition」とき、モーダルを開かずに現在の状態で元のメッセージを更新する", async ({ result, components }) => {
    const store = createStore();
    store.selectViewerInvoice.mockResolvedValue(result);

    const response = await createReviewButtonHandler(store, "confirm")({
      interaction: createButtonInteraction("confirm"),
      env,
      executionCtx,
      argument: hexId,
    });

    expect(response).toEqual(createUpdate(components));
  });
});

describe("createReviewModalHandler", () => {
  const submit = async (
    store: ReturnType<typeof createStore>,
    action: "confirm" | "reject",
    values: string[],
  ) => createReviewModalHandler(store, action)({
    interaction: createModalInteraction(action, values),
    env,
    executionCtx,
    argument: hexId,
  });

  it.each([
    {
      action: "confirm",
      state: "confirmed",
      text: "2人を確認済みにしました",
    },
    { action: "reject", state: "unpaid", text: "2人の報告を差し戻しました" },
  ] as const)("[positive] 操作が「$action」で2人を選んだとき、「$state」にして結果と変更後の状況で元のメッセージを更新する", async ({ action, state, text }) => {
    const store = createStore();
    store.updatePaidTargets.mockResolvedValue(2);
    store.selectViewerInvoice.mockResolvedValue(reviewedInvoice);

    const response = await submit(store, action, ["202", "204"]);

    expect(response).toEqual(
      createUpdate([createText(text), ...reviewedInvoiceComponents]),
    );
    expect(store.updatePaidTargets.mock.calls).toEqual([
      [env.DB, { invoiceId: id, creatorId, userIds: ["202", "204"], state }],
    ]);
    expect(store.selectViewerInvoice.mock.calls)
      .toEqual([[env.DB, { id, userId: creatorId }]]);
  });

  it("[positive] 変更した後も支払い済みの人が残るとき、ボタンを付けて元のメッセージを更新する", async () => {
    const response = await submit(createStore(), "confirm", ["203"]);

    expect(response).toEqual(createUpdate([
      createText("1人を確認済みにしました"),
      createText(createInvoiceText([
        "未払い：<@201>",
        "支払い済み（PayPay）：<@202>",
        "支払い済み（現金）：<@204>",
        "確認済み（現金）：<@203>",
      ])),
      {
        type: ComponentType.ActionRow,
        components: [
          {
            type: ComponentType.Button,
            style: ButtonStyle.Primary,
            label: "確認済みにする",
            custom_id: `invoice confirm:${hexId}`,
          },
          {
            type: ComponentType.Button,
            style: ButtonStyle.Secondary,
            label: "差し戻す",
            custom_id: `invoice reject:${hexId}`,
          },
          cancelButton,
        ],
      },
    ]));
  });

  it.each([
    {
      updatedCount: 1,
      text: "1人を確認済みにしました\n2人は支払い状況が変わっていたため、変更しませんでした",
    },
    {
      updatedCount: 0,
      text: "3人は支払い状況が変わっていたため、変更しませんでした",
    },
  ])("[positive] 選んだ3人のうち変更できた人が「$updatedCount」人のとき、変更しなかった人数を表示する", async ({ updatedCount, text }) => {
    const store = createStore();
    store.updatePaidTargets.mockResolvedValue(updatedCount);
    store.selectViewerInvoice.mockResolvedValue(reviewedInvoice);

    const response = await submit(store, "confirm", ["202", "203", "204"]);

    expect(response).toEqual(
      createUpdate([createText(text), ...reviewedInvoiceComponents]),
    );
  });

  it("[negative] 請求が見つからないとき、請求の内容を付けずに元のメッセージを更新する", async () => {
    const store = createStore();
    store.updatePaidTargets.mockResolvedValue(0);
    store.selectViewerInvoice.mockResolvedValue(undefined);

    const response = await submit(store, "confirm", ["202"]);

    expect(response).toEqual(
      createUpdate([createText(expect.any(String))]),
    );
  });

  it("[negative] 選ばれた人が0人のとき、何も変えずにZodErrorになる", async () => {
    const store = createStore();

    const response = submit(store, "confirm", []);

    await expect(response).rejects.toBeInstanceOf(ZodError);
    expect(store.updatePaidTargets.mock.calls).toEqual([]);
  });
});
