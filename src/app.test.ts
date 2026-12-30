import type {
  APIChatInputApplicationCommandInteraction,
  APIInteractionResponse,
} from "discord-api-types/v10";
import type { ExecutionContext } from "hono";

import { env as workerEnv } from "cloudflare:workers";
import {
  ApplicationCommandOptionType,
  ApplicationCommandType,
  ChannelType,
  InteractionResponseType,
  InteractionType,
  Locale,
} from "discord-api-types/v10";
import { describe, expect, it, vi } from "vitest";

import type { CommandHandler } from "./interactions/dispatch.ts";

import { createApp } from "./app.ts";

const timestamp = "1798588800";

const executionCtx: ExecutionContext = {
  waitUntil: () => {},
  passThroughOnException: () => {},
  props: {},
};

const interaction: APIChatInputApplicationCommandInteraction = {
  id: "1",
  application_id: "2",
  type: InteractionType.ApplicationCommand,
  token: "token",
  version: 1,
  app_permissions: "0",
  entitlements: [],
  authorizing_integration_owners: {},
  attachment_size_limit: 0,
  locale: Locale.Japanese,
  channel: { id: "3", type: ChannelType.GuildText, name: "忘年会" },
  channel_id: "3",
  data: {
    id: "4",
    type: ApplicationCommandType.ChatInput,
    name: "payment-method",
    options: [
      {
        type: ApplicationCommandOptionType.Subcommand,
        name: "add",
        options: [
          {
            type: ApplicationCommandOptionType.String,
            name: "name",
            value: "現金",
          },
        ],
      },
    ],
  },
};
const body = JSON.stringify(interaction);

const interactionResponse: APIInteractionResponse = {
  type: InteractionResponseType.ChannelMessageWithSource,
  data: { content: "応答" },
};

const toHex = (buffer: ArrayBuffer): string => new Uint8Array(buffer).toHex();

const generateKeyPair = async (): Promise<CryptoKeyPair> => {
  const keyPair = await crypto.subtle.generateKey("Ed25519", true, [
    "sign",
    "verify",
  ]);

  return keyPair as CryptoKeyPair;
};

const sign = async (message: string, key: CryptoKey): Promise<string> => {
  const data = new TextEncoder().encode(message);

  return toHex(await crypto.subtle.sign("Ed25519", key, data));
};

const { publicKey, privateKey } = await generateKeyPair();
const otherKeyPair = await generateKeyPair();
const rawPublicKey = await crypto.subtle.exportKey("raw", publicKey);

const env: Env = {
  ...workerEnv,
  DISCORD_PUBLIC_KEY: toHex(rawPublicKey as ArrayBuffer),
};

const signedMessage = `${timestamp}${body}`;
const validHeaders = {
  "X-Signature-Ed25519": await sign(signedMessage, privateKey),
  "X-Signature-Timestamp": timestamp,
};
const bodyOnlySignature = await sign(body, privateKey);
const otherKeySignature = await sign(signedMessage, otherKeyPair.privateKey);

describe("createApp", () => {
  it("[positive] 署名が有効なとき、Interactionの全体を処理へ渡し、非同期の応答をJSONでHTTP 200として返す", async () => {
    const handler = vi.fn<CommandHandler>()
      .mockResolvedValue(interactionResponse);
    const app = createApp({
      commands: { "payment-method add": handler },
      autocompletes: {},
      components: {},
      modals: {},
    });

    const response = await app.request(
      "/interactions",
      { method: "POST", headers: validHeaders, body },
      env,
      executionCtx,
    );

    expect({
      status: response.status,
      contentType: response.headers.get("Content-Type"),
      body: await response.json(),
    }).toEqual({
      status: 200,
      contentType: "application/json",
      body: interactionResponse,
    });
    expect(handler.mock.calls).toEqual([[{ interaction, env, executionCtx }]]);
  });

  it.each<{
    condition: string;
    request: { headers: Record<string, string>; body: string; };
  }>([
    {
      condition: "署名のヘッダーが無い",
      request: { headers: { "X-Signature-Timestamp": timestamp }, body },
    },
    {
      condition: "タイムスタンプのヘッダーが無い",
      request: { headers: { "X-Signature-Ed25519": bodyOnlySignature }, body },
    },
    {
      condition: "本文が署名の対象と異なる",
      request: { headers: validHeaders, body: `${body} ` },
    },
    {
      condition: "タイムスタンプが署名の対象と異なる",
      request: {
        headers: { ...validHeaders, "X-Signature-Timestamp": "0" },
        body,
      },
    },
    {
      condition: "署名の鍵が公開鍵と対応しない",
      request: {
        headers: { ...validHeaders, "X-Signature-Ed25519": otherKeySignature },
        body,
      },
    },
    {
      condition: "署名が無効で本文もJSONでない",
      request: { headers: validHeaders, body: "{" },
    },
  ])("[negative] 「$condition」とき、処理を呼び出さずHTTP 401を返す", async ({ request }) => {
    const handler = vi.fn<CommandHandler>(() => interactionResponse);
    const app = createApp({
      commands: { "payment-method add": handler },
      autocompletes: {},
      components: {},
      modals: {},
    });

    const response = await app.request(
      "/interactions",
      { method: "POST", ...request },
      env,
      executionCtx,
    );

    expect(response.status).toBe(401);
    expect(handler.mock.calls).toEqual([]);
  });

  it.each([
    { condition: "JSONでない", invalidBody: "{" },
    {
      condition: "スキーマに合わない",
      invalidBody: JSON.stringify({
        type: InteractionType.ApplicationCommand,
        data: { name: "payment-method" },
      }),
    },
  ])("[negative] 署名が有効で本文が「$condition」とき、本文の無いHTTP 400を返す", async ({ invalidBody }) => {
    const app = createApp({
      commands: {},
      autocompletes: {},
      components: {},
      modals: {},
    });
    const signature = await sign(`${timestamp}${invalidBody}`, privateKey);

    const response = await app.request(
      "/interactions",
      {
        method: "POST",
        headers: { ...validHeaders, "X-Signature-Ed25519": signature },
        body: invalidBody,
      },
      env,
      executionCtx,
    );

    expect({
      status: response.status,
      body: await response.text(),
    }).toEqual({ status: 400, body: "" });
  });

  it.each([
    { condition: "処理が未登録", unhandledBody: body },
    {
      condition: "Interactionの種類が未知",
      unhandledBody: JSON.stringify({ type: 99 }),
    },
    {
      condition: "コマンドがスラッシュコマンド以外",
      unhandledBody: JSON.stringify({
        type: InteractionType.ApplicationCommand,
        data: { type: ApplicationCommandType.User, name: "請求" },
      }),
    },
  ])("[negative] 署名が有効で「$condition」とき、処理を呼び出さずHTTP 404を返す", async ({ unhandledBody }) => {
    const handler = vi.fn<CommandHandler>(() => interactionResponse);
    const app = createApp({
      commands: { 請求: handler },
      autocompletes: {},
      components: {},
      modals: {},
    });
    const signature = await sign(`${timestamp}${unhandledBody}`, privateKey);

    const response = await app.request(
      "/interactions",
      {
        method: "POST",
        headers: { ...validHeaders, "X-Signature-Ed25519": signature },
        body: unhandledBody,
      },
      env,
      executionCtx,
    );

    expect(response.status).toBe(404);
    expect(handler.mock.calls).toEqual([]);
  });
});
