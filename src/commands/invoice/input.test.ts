import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DraftInput, DraftInputError } from "./input.ts";

import { parseDraftInput } from "./input.ts";

const input: DraftInput = {
  title: "忘年会の会費",
  description: "",
  amount: "5000",
  dueDate: "2027-01-15",
};

const content = {
  title: "忘年会の会費",
  description: null,
  amount: 5000,
  dueDate: "2027-01-15",
};

// NOTE: タイトルと説明を除く請求の内容の文字
const frame = "【請求】\n金額: 5,000円\n期日: 2027-01-15";

describe("parseDraftInput", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime("2026-12-31T03:00:00Z");
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("[positive] タイトルと説明の前後に空白があるとき、空白を取り除く", () => {
    const result = parseDraftInput({
      ...input,
      title: "　 忘年会の会費 ",
      description: "\n 12月の忘年会の会費です \n",
    });

    expect(result).toEqual({
      success: true,
      content: { ...content, description: "12月の忘年会の会費です" },
    });
  });

  it.each(["", " 　\n "])("[positive] 説明が「%j」のとき、説明を「null」にする", (description) => {
    const result = parseDraftInput({ ...input, description });

    expect(result).toEqual({ success: true, content });
  });

  it.each([
    { amount: "5000", want: 5000 },
    { amount: " 5000 ", want: 5000 },
    { amount: "1", want: 1 },
    { amount: "9007199254740991", want: Number.MAX_SAFE_INTEGER },
  ])("[positive] 金額が「$amount」のとき、整数の「$want」にする", ({ amount, want }) => {
    const result = parseDraftInput({ ...input, amount });

    expect(result).toEqual({
      success: true,
      content: { ...content, amount: want },
    });
  });

  it.each([
    "0",
    "9007199254740992",
    "1.5",
    "-1",
    "1e3",
    "5,000",
    "5000円",
    "¥5000",
    "５０００",
    "",
  ])("[negative] 金額が「%s」のとき、「invalidAmount」になる", (amount) => {
    const result = parseDraftInput({ ...input, amount });

    expect(result).toEqual({
      success: false,
      errors: [{ kind: "invalidAmount" }],
    });
  });

  it.each([
    { dueDate: "2027-01-15", want: "2027-01-15" },
    { dueDate: "2027/1/15", want: "2027-01-15" },
    { dueDate: "2027-1-5", want: "2027-01-05" },
    { dueDate: " 2027-01-15 ", want: "2027-01-15" },
    { dueDate: "2028-02-29", want: "2028-02-29" },
  ])("[positive] 期日が「$dueDate」のとき、「$want」にする", ({ dueDate, want }) => {
    const result = parseDraftInput({ ...input, dueDate });

    expect(result).toEqual({
      success: true,
      content: { ...content, dueDate: want },
    });
  });

  it.each([
    "2027-01/15",
    "2027/01-15",
    "1/15",
    "27-01-15",
    "20270115",
    "2027-02-29",
    "2027-13-01",
    "2027-04-31",
    "2027-01-00",
    "2027-001-15",
    "2027年1月15日",
    "２０２７-０１-１５",
    "2027／01／15",
  ])("[negative] 期日が「%s」のとき、「invalidDueDate」になる", (dueDate) => {
    const result = parseDraftInput({ ...input, dueDate });

    expect(result).toEqual({
      success: false,
      errors: [{ kind: "invalidDueDate" }],
    });
  });

  it.each([
    { now: "2027-01-14T14:59:59Z", dueDate: "2027-01-14" },
    { now: "2027-01-14T15:00:00Z", dueDate: "2027-01-15" },
  ])("[positive] 現在が「$now」で期日が日本時間の今日の「$dueDate」のとき、受け付ける", ({ now, dueDate }) => {
    vi.setSystemTime(now);

    const result = parseDraftInput({ ...input, dueDate });

    expect(result).toEqual({
      success: true,
      content: { ...content, dueDate },
    });
  });

  it.each([
    { now: "2027-01-14T14:59:59Z", dueDate: "2027-01-13" },
    { now: "2027-01-14T15:00:00Z", dueDate: "2027-01-14" },
  ])("[negative] 現在が「$now」で期日が日本時間の昨日の「$dueDate」のとき、「invalidDueDate」になる", ({ now, dueDate }) => {
    vi.setSystemTime(now);

    const result = parseDraftInput({ ...input, dueDate });

    expect(result).toEqual({
      success: false,
      errors: [{ kind: "invalidDueDate" }],
    });
  });

  it.each(["", " 　 "])("[negative] タイトルが「%j」のとき、「blankTitle」になる", (title) => {
    const result = parseDraftInput({ ...input, title });

    expect(result).toEqual({
      success: false,
      errors: [{ kind: "blankTitle" }],
    });
  });

  it("[positive] 請求の内容の文字が2000字のとき、受け付ける", () => {
    const title = "あ".repeat(1000);
    // NOTE: 説明の前の改行1字を除いた残りの字数
    const description = "い".repeat(2000 - frame.length - title.length - 1);

    const result = parseDraftInput({ ...input, title, description });

    expect(result).toEqual({
      success: true,
      content: { ...content, title, description },
    });
  });

  it("[negative] 請求の内容の文字が2001字のとき、超えた1字の「tooLongMessage」になる", () => {
    const title = "あ".repeat(1000);
    const description = "い".repeat(2001 - frame.length - title.length - 1);

    const result = parseDraftInput({ ...input, title, description });

    expect(result).toEqual({
      success: false,
      errors: [{ kind: "tooLongMessage", excessLength: 1 }],
    });
  });

  it.each<{
    condition: string;
    override: Partial<DraftInput>;
    errors: DraftInputError[];
  }>([
    {
      condition: "タイトル・金額・期日が合わない",
      override: { title: " ", amount: "0", dueDate: "2027-02-29" },
      errors: [
        { kind: "blankTitle" },
        { kind: "invalidAmount" },
        { kind: "invalidDueDate" },
      ],
    },
    {
      condition: "金額と期日が合わず、残りの行が2001字",
      override: {
        title: "あ".repeat(2001 - "【請求】".length),
        amount: "0",
        dueDate: "abc",
      },
      errors: [
        { kind: "invalidAmount" },
        { kind: "invalidDueDate" },
        { kind: "tooLongMessage", excessLength: 1 },
      ],
    },
    {
      condition: "期日が過去で、期日の行を除いた字数が2001字",
      override: {
        title: "あ".repeat(2001 - "【請求】\n金額: 5,000円".length),
        dueDate: "2026-12-30",
      },
      errors: [
        { kind: "invalidDueDate" },
        { kind: "tooLongMessage", excessLength: 1 },
      ],
    },
    {
      condition: "タイトルが空白だけで、タイトルの行を除いた字数が2001字",
      override: {
        title: " ",
        description: "い".repeat(
          2001 - "\n金額: 5,000円\n期日: 2027-01-15".length,
        ),
      },
      errors: [
        { kind: "blankTitle" },
        { kind: "tooLongMessage", excessLength: 1 },
      ],
    },
  ])("[negative] 「$condition」とき、合わない項目をすべて返す", ({ override, errors }) => {
    const result = parseDraftInput({ ...input, ...override });

    expect(result).toEqual({ success: false, errors });
  });
});
