import type {
  APIInteractionGuildMember,
  APIMessageComponentInteraction,
  APIModalSubmitInteraction,
} from "discord-api-types/v10";
import type { ExecutionContext } from "hono";

import { env } from "cloudflare:workers";
import {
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
import type { InvoiceTargetState } from "../../db/invoice-targets.ts";

import {
  createReportButtonHandler,
  createReportModalHandler,
} from "./report-handlers.ts";

type InvoiceTargetStore = typeof invoiceTargetStore;

const hexId = "0199000a0b0c700d800e0f10abcdef00";

const invoiceId = Uint8Array.fromHex(hexId);

const customId = `invoice report:${hexId}`;

const member: APIInteractionGuildMember = {
  user: {
    id: "201",
    username: "sato",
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
  "channel" | "channel_id" | "data" | "message" | "type"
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
  guild_id: "200",
  member,
};

const buttonInteraction: APIMessageComponentInteraction = {
  ...invocation,
  type: InteractionType.MessageComponent,
  channel: { id: "300", type: ChannelType.GuildText, name: "雑談" },
  channel_id: "300",
  data: { component_type: ComponentType.Button, custom_id: customId },
  message: {
    id: "900",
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
};

const createModalInteraction = (
  values: string[],
): APIModalSubmitInteraction => ({
  ...invocation,
  type: InteractionType.ModalSubmit,
  data: {
    custom_id: customId,
    components: [
      {
        type: ComponentType.Label,
        id: 1,
        component: {
          type: ComponentType.StringSelect,
          id: 2,
          custom_id: "paid-method",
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

const reportableState: InvoiceTargetState = {
  invoiceStatus: "active",
  targetState: "unpaid",
};

const createStore = () => ({
  selectInvoiceTargetState: vi
    .fn<InvoiceTargetStore["selectInvoiceTargetState"]>()
    .mockResolvedValue(reportableState),
  selectInvoicePaymentMethodNames: vi
    .fn<InvoiceTargetStore["selectInvoicePaymentMethodNames"]>()
    .mockResolvedValue(["現金", "銀行振込"]),
  updateUnpaidTargetToPaid: vi
    .fn<InvoiceTargetStore["updateUnpaidTargetToPaid"]>()
    .mockResolvedValue(true),
});

const createEphemeralResponse = (content: unknown) => ({
  type: InteractionResponseType.ChannelMessageWithSource,
  data: {
    content,
    flags: MessageFlags.Ephemeral,
    allowed_mentions: { parse: [] },
  },
});

const unreportableStates: {
  condition: string;
  state: InvoiceTargetState | undefined;
}[] = [
  { condition: "請求が無い", state: undefined },
  {
    condition: "請求が入力中",
    state: { invoiceStatus: "draft", targetState: null },
  },
  {
    condition: "請求が取り消し済み",
    state: { invoiceStatus: "cancelled", targetState: "unpaid" },
  },
  {
    condition: "押した人が請求先でない",
    state: { invoiceStatus: "active", targetState: null },
  },
  {
    condition: "支払い済み",
    state: { invoiceStatus: "active", targetState: "paid" },
  },
  {
    condition: "確認済み",
    state: { invoiceStatus: "active", targetState: "confirmed" },
  },
];

describe("createReportButtonHandler", () => {
  it("[positive] 有効な請求の未払いの請求先が押したとき、請求の支払い方法を選ぶモーダルを返す", async () => {
    const store = createStore();

    const response = await createReportButtonHandler(store)({
      interaction: buttonInteraction,
      env,
      executionCtx,
      argument: hexId,
    });

    expect(response).toEqual({
      type: InteractionResponseType.Modal,
      data: {
        custom_id: customId,
        title: "支払いを報告",
        components: [
          {
            type: ComponentType.Label,
            label: "支払い方法",
            component: {
              type: ComponentType.StringSelect,
              custom_id: "paid-method",
              required: true,
              min_values: 1,
              max_values: 1,
              options: [
                { label: "現金", value: "現金" },
                { label: "銀行振込", value: "銀行振込" },
              ],
            },
          },
        ],
      },
    });
    expect(store.selectInvoiceTargetState.mock.calls)
      .toEqual([[env.DB, { invoiceId, userId: "201" }]]);
    expect(store.selectInvoicePaymentMethodNames.mock.calls)
      .toEqual([[env.DB, invoiceId]]);
  });

  it.each(unreportableStates)("[negative] 「$condition」とき、モーダルを開かずに本人だけに表示するメッセージを返す", async ({ state }) => {
    const store = createStore();
    store.selectInvoiceTargetState.mockResolvedValue(state);

    const response = await createReportButtonHandler(store)({
      interaction: buttonInteraction,
      env,
      executionCtx,
      argument: hexId,
    });

    expect(response).toEqual(createEphemeralResponse(expect.any(String)));
  });

  it.each([undefined, "", "0199", `${hexId}00`])("[negative] 請求のIDが「%s」のとき、ZodErrorになる", async (argument) => {
    const response = createReportButtonHandler(createStore())({
      interaction: buttonInteraction,
      env,
      executionCtx,
      argument,
    });

    await expect(response).rejects.toBeInstanceOf(ZodError);
  });
});

describe("createReportModalHandler", () => {
  it("[positive] 支払い方法を1つ選んで送信したとき、支払いの報告を保存して選んだ支払い方法を本人だけに表示する", async () => {
    const store = createStore();

    const response = await createReportModalHandler(store)({
      interaction: createModalInteraction(["銀行振込"]),
      env,
      executionCtx,
      argument: hexId,
    });

    expect(response).toEqual(
      createEphemeralResponse("支払いを報告しました（支払い方法：銀行振込）"),
    );
    expect(store.updateUnpaidTargetToPaid.mock.calls).toEqual([
      [env.DB, { invoiceId, userId: "201", paidMethodName: "銀行振込" }],
    ]);
  });

  it.each([
    ...unreportableStates,
    { condition: "差し戻しと重なって未払い", state: reportableState },
  ])("[negative] 報告を保存できず「$condition」とき、本人だけに表示するメッセージを返す", async ({ state }) => {
    const store = createStore();
    store.updateUnpaidTargetToPaid.mockResolvedValue(false);
    store.selectInvoiceTargetState.mockResolvedValue(state);

    const response = await createReportModalHandler(store)({
      interaction: createModalInteraction(["銀行振込"]),
      env,
      executionCtx,
      argument: hexId,
    });

    expect(response).toEqual(createEphemeralResponse(expect.any(String)));
    expect(store.selectInvoiceTargetState.mock.calls)
      .toEqual([[env.DB, { invoiceId, userId: "201" }]]);
  });

  it.each([
    { values: [] },
    { values: ["現金", "銀行振込"] },
  ])("[negative] 選んだ支払い方法が「$values」のとき、報告を保存せずにZodErrorになる", async ({ values }) => {
    const store = createStore();

    const response = createReportModalHandler(store)({
      interaction: createModalInteraction(values),
      env,
      executionCtx,
      argument: hexId,
    });

    await expect(response).rejects.toBeInstanceOf(ZodError);
    expect(store.updateUnpaidTargetToPaid.mock.calls).toEqual([]);
  });
});
