import { describe, expect, it } from "vitest";
import {
  checkDraftEdit,
  checkTransition,
  mergeResponses,
  normalizeQuestions,
  surveyResults,
  validateAnswers,
  validateQuestions,
  validateReward,
  type StoredQuestion,
} from "./survey.ts";

const questions: StoredQuestion[] = [
  { id: "taste", kind: "rating", text: "Вкус", required: true },
  { id: "drink", kind: "single", text: "Напиток", options: ["Капучино", "Латте", "Американо"], required: true },
  { id: "extras", kind: "multi", text: "Добавки", options: ["Сироп", "Корица"], required: false },
  { id: "more", kind: "text", text: "Ещё", required: false },
];

const fieldOf = (fn: () => unknown) => {
  try {
    fn();
  } catch (err) {
    return (err as { code: string; details: Record<string, unknown> }).details;
  }
  throw new Error("expected a refusal");
};

describe("validateQuestions", () => {
  it("accepts every kind and fills required", () => {
    const input = [
      { id: "taste", kind: "rating" as const, text: "Вкус" },
      { id: "more", kind: "text" as const, text: "Ещё", required: false },
    ];
    expect(() => validateQuestions(input)).not.toThrow();
    expect(normalizeQuestions(input).map((q) => q.required)).toEqual([true, false]);
  });

  it.each([
    ["options for a choice question", [{ id: "a", kind: "single", text: "?" }], "questions.0.options"],
    ["options on a rating", [{ id: "a", kind: "rating", text: "?", options: ["x", "y"] }], "questions.0.options"],
    ["options on a text", [{ id: "a", kind: "text", text: "?", options: ["x", "y"] }], "questions.0.options"],
    ["a repeated id", [{ id: "a", kind: "rating", text: "?" }, { id: "a", kind: "text", text: "?" }], "questions.1.id"],
  ])("refuses %s", (_name, input, field) => {
    expect(fieldOf(() => validateQuestions(input as never))).toMatchObject({ field });
  });
});

describe("validateReward", () => {
  const counters = (programId: string) => (programId === "prg_1" ? ["stamps"] : undefined);

  it("needs an active program and one of its counters", () => {
    expect(() => validateReward({ programId: "prg_1", counter: "stamps", amount: 1 }, counters)).not.toThrow();
    expect(() => validateReward(undefined, counters)).not.toThrow();
    expect(fieldOf(() => validateReward({ programId: "prg_2", counter: "stamps", amount: 1 }, counters))).toMatchObject({ field: "reward.programId" });
    expect(fieldOf(() => validateReward({ programId: "prg_1", counter: "coffee", amount: 1 }, counters))).toMatchObject({ field: "reward.counter" });
  });
});

describe("checkTransition", () => {
  it("allows draft → active → closed only", () => {
    expect(() => checkTransition("draft", "active")).not.toThrow();
    expect(() => checkTransition("active", "closed")).not.toThrow();
    expect(() => checkTransition("active", "active")).not.toThrow();
    for (const [from, to] of [["draft", "closed"], ["closed", "active"], ["active", "draft"]] as const) {
      expect(fieldOf(() => checkTransition(from, to))).toMatchObject({ field: "status" });
    }
  });
});

describe("checkDraftEdit", () => {
  it("lets only showAfterAccrual change outside a draft", () => {
    expect(() => checkDraftEdit("draft", { title: "x", questions: [], reward: null })).not.toThrow();
    expect(() => checkDraftEdit("active", { showAfterAccrual: false, status: "closed" })).not.toThrow();
    expect(fieldOf(() => checkDraftEdit("active", { title: "x" }))).toEqual({ field: "title", reason: "notDraft" });
    expect(fieldOf(() => checkDraftEdit("closed", { reward: null }))).toEqual({ field: "reward", reason: "notDraft" });
  });
});

describe("validateAnswers", () => {
  const good = [
    { questionId: "taste", rating: 4 },
    { questionId: "drink", choice: 2 },
  ];

  it("keeps valid answers, trims text and drops empty text", () => {
    expect(validateAnswers(questions, [...good, { questionId: "more", text: "  Сырники\n " }])).toEqual([...good, { questionId: "more", text: "Сырники" }]);
    expect(validateAnswers(questions, [...good, { questionId: "more", text: "   " }])).toEqual(good);
    expect(validateAnswers(questions, [...good, { questionId: "extras", choices: [1, 0] }])).toEqual([...good, { questionId: "extras", choices: [1, 0] }]);
  });

  it.each([
    ["an unknown question", [{ questionId: "x", rating: 1 }, ...good], { field: "answers.0.questionId" }],
    ["a repeated question", [...good, { questionId: "taste", rating: 1 }], { field: "answers.2.questionId" }],
    ["a choice for a rating", [{ questionId: "taste", choice: 1 }, good[1]], { field: "answers.0.choice" }],
    ["a rating for a single choice", [good[0], { questionId: "drink", rating: 2 }], { field: "answers.1.rating" }],
    ["two values", [{ questionId: "taste", rating: 2, text: "x" }, good[1]], { field: "answers.0.text" }],
    ["no value", [{ questionId: "taste" }, good[1]], { field: "answers.0" }],
    ["a rating out of range", [{ questionId: "taste", rating: 0 }, good[1]], { field: "answers.0.rating" }],
    ["a choice out of range", [good[0], { questionId: "drink", choice: 3 }], { field: "answers.1.choice" }],
    ["empty choices", [...good, { questionId: "extras", choices: [] }], { field: "answers.2.choices" }],
    ["repeated choices", [...good, { questionId: "extras", choices: [1, 1] }], { field: "answers.2.choices" }],
    ["choices out of range", [...good, { questionId: "extras", choices: [2] }], { field: "answers.2.choices" }],
    ["long text", [...good, { questionId: "more", text: "я".repeat(1001) }], { field: "answers.2.text" }],
    ["a control character", [...good, { questionId: "more", text: "bell\u0007" }], { field: "answers.2.text" }],
    ["a missing required answer", [good[1]], { field: "answers", reason: "required", questionId: "taste" }],
  ])("refuses %s", (_name, answers, details) => {
    expect(fieldOf(() => validateAnswers(questions, answers as never))).toEqual(details);
  });
});

describe("surveyResults", () => {
  it("counts ratings, options and answered questions", () => {
    const results = surveyResults("srv_1", questions, [
      [{ questionId: "taste", rating: 5 }, { questionId: "drink", choice: 0 }, { questionId: "extras", choices: [0, 1] }],
      [{ questionId: "taste", rating: 4 }, { questionId: "drink", choice: 0 }, { questionId: "more", text: "Сырники" }],
    ]);
    expect(results).toEqual({
      surveyId: "srv_1",
      responses: 2,
      questions: [
        { questionId: "taste", kind: "rating", answered: 2, average: 4.5, counts: [0, 0, 0, 1, 1] },
        { questionId: "drink", kind: "single", answered: 2, counts: [2, 0, 0] },
        { questionId: "extras", kind: "multi", answered: 1, counts: [1, 1] },
        { questionId: "more", kind: "text", answered: 1 },
      ],
    });
  });

  it("has no average without ratings", () => {
    expect(surveyResults("srv_1", questions.slice(0, 1), []).questions[0]).toEqual({ questionId: "taste", kind: "rating", answered: 0, counts: [0, 0, 0, 0, 0] });
  });
});

describe("mergeResponses", () => {
  const reward = { programId: "prg_1", counter: "stamps", amount: 1 };

  it("moves answers to surveys the survivor did not answer", () => {
    const out = mergeResponses([{ id: "s1", surveyId: "srv_1" }], [{ id: "m1", surveyId: "srv_2" }]);
    expect(out).toEqual({ move: ["m1"], drop: [], takeReward: [] });
  });

  it("keeps the survivor's answer to the same survey and takes a pending reward only when it has none", () => {
    expect(mergeResponses([{ id: "s1", surveyId: "srv_1" }], [{ id: "m1", surveyId: "srv_1", reward, rewardStatus: "pending" }])).toEqual({
      move: [],
      drop: ["m1"],
      takeReward: [{ from: "m1", to: "s1" }],
    });
    expect(
      mergeResponses([{ id: "s1", surveyId: "srv_1", reward, rewardStatus: "given" }], [{ id: "m1", surveyId: "srv_1", reward, rewardStatus: "pending" }]),
    ).toEqual({ move: [], drop: ["m1"], takeReward: [] });
    expect(mergeResponses([{ id: "s1", surveyId: "srv_1" }], [{ id: "m1", surveyId: "srv_1", reward, rewardStatus: "given" }])).toEqual({
      move: [],
      drop: ["m1"],
      takeReward: [],
    });
  });
});
