// Surveys: Owner-only entities, guest answers, results, Survey rewards and Survey invitations (docs/protocol.md «Опросы», ADR-0014).
import type { AccrualResult, Broadcast, GuestCard, Survey, SurveyAnswer, SurveyInput, SurveyResponse, SurveyResults } from "@nextcupfree/sdk";
import { beforeEach, describe, expect, it } from "vitest";
import {
  Actor,
  advance,
  advanceToLocal,
  exampleProgram,
  makePushReady,
  notificationsAfterDispatch,
  protocolError,
  refusal,
  scanIn,
  skipIfNotImplemented,
  staff,
  waitForNotifications,
  world,
  type World,
  type WorldOptions,
} from "../support.ts";

const day = 86_400;
const withSurveys: WorldOptions = { planA: { features: ["surveys"] }, planB: { features: ["surveys"] } };

/** The survey example of docs/protocol.md without the reward. */
export function surveyInput(overrides: Partial<SurveyInput> = {}): SurveyInput {
  return {
    title: "Как вам у нас?",
    questions: [
      { id: "taste", kind: "rating", text: "Оцените вкус кофе" },
      { id: "drink", kind: "single", text: "Что берёте чаще?", options: ["Капучино", "Латте", "Американо"] },
      { id: "more", kind: "text", text: "Что добавить в меню?", required: false },
    ],
    ...overrides,
  };
}

const goodAnswers: SurveyAnswer[] = [
  { questionId: "taste", rating: 5 },
  { questionId: "drink", choice: 1 },
  { questionId: "more", text: "  Сырники  " },
];

describe("surveys", () => {
  let w: World;
  let customerId: string;
  const setup = async (opts: WorldOptions = withSurveys) => {
    w = await world(exampleProgram(), opts);
    customerId = await scanIn(w.a, w.guest);
  };
  beforeEach(() => setup());

  const create = async (input: SurveyInput = surveyInput(), owner = w.ownerA) => (await owner.client.entities.create("survey", input)) as Survey;
  const patch = async (id: string, body: Record<string, unknown>, owner = w.ownerA) => (await owner.client.entities.update("survey", id, body as never)) as Survey;
  const active = async (input?: SurveyInput) => patch((await create(input)).id, { status: "active" });
  const answer = (surveyId: string, answers: SurveyAnswer[] = goodAnswers, guest = w.guest, id = customerId, key?: string) =>
    guest.client.guest.answerSurvey(id, { surveyId, answers }, key ? { idempotencyKey: key } : {});
  const card = async (guest = w.guest): Promise<GuestCard | undefined> => (await guest.client.guest.cards()).cards.find((c) => c.business.id === w.a.businessId);
  const responses = async (surveyId?: string) =>
    (await w.ownerA.client.entities.list("survey-response", surveyId ? { filter: [{ field: "surveyId", op: "eq", value: surveyId }] } : undefined)).items as SurveyResponse[];
  const accrue = (amount = 1, programId = w.a.programId) => w.ownerA.client.commands.accrualCreate({ customerId, programId, counter: "stamps", amount });
  const surveyBonuses = (r: AccrualResult) => (r.bonuses ?? []).filter((o) => o.kind === "survey");

  describe("the Owner's surveys", () => {
    it("creates a draft with defaults and lists surveys newest first", async (ctx) => {
      const first = await skipIfNotImplemented(ctx, () => create());
      expect(first).toMatchObject({ status: "draft", showAfterAccrual: true, responses: 0, title: "Как вам у нас?" });
      expect(first.id).toMatch(/^srv_/);
      expect(first.questions.map((q) => q.required)).toEqual([true, true, false]);
      expect(first).not.toHaveProperty("activatedAt");
      await advance(60);
      const second = await create(surveyInput({ title: "Второй" }));
      const { items } = await w.ownerA.client.entities.list("survey");
      expect(items.map((s) => (s as Survey).id)).toEqual([second.id, first.id]);
    });

    it("validates the questions and the reward", async (ctx) => {
      await skipIfNotImplemented(ctx, () => create());
      const taste = { id: "taste", kind: "rating" as const, text: "Вкус" };
      const cases: Array<[SurveyInput, string]> = [
        [surveyInput({ questions: [taste, { id: "drink", kind: "single", text: "Что?" }] }), "questions.1.options"],
        [surveyInput({ questions: [{ ...taste, options: ["a", "b"] }] }), "questions.0.options"],
        [surveyInput({ questions: [taste, { ...taste }] }), "questions.1.id"],
        [surveyInput({ reward: { programId: w.a.programId, counter: "coffee", amount: 1 } }), "reward.counter"],
        [surveyInput({ reward: { programId: "prg_0000000000000000000000000", counter: "stamps", amount: 1 } }), "reward.programId"],
      ];
      for (const [input, field] of cases) {
        expect(await refusal(ctx, () => create(input)), field).toMatchObject({ code: "VALIDATION_FAILED", details: { field } });
      }
      expect(await refusal(ctx, () => create(surveyInput({ questions: [] })))).toMatchObject({ code: "VALIDATION_FAILED" });
      expect(await refusal(ctx, () => create(surveyInput({ title: "" })))).toMatchObject({ code: "VALIDATION_FAILED" });
    });

    it("moves draft → active → closed only, with one active survey per business", async (ctx) => {
      const survey = await skipIfNotImplemented(ctx, () => create());
      const started = await patch(survey.id, { status: "active" });
      expect(started.status).toBe("active");
      expect(started.activatedAt).toBeDefined();
      const other = await create(surveyInput({ title: "Второй" }));
      expect(await refusal(ctx, () => patch(other.id, { status: "active" }))).toMatchObject({
        code: "VALIDATION_FAILED",
        details: { field: "status", reason: "anotherActive" },
      });
      expect(await refusal(ctx, () => patch(survey.id, { title: "Новое" }))).toMatchObject({
        code: "VALIDATION_FAILED",
        details: { field: "title", reason: "notDraft" },
      });
      expect(await refusal(ctx, () => patch(survey.id, { reward: null }))).toMatchObject({ details: { reason: "notDraft" } });
      expect((await patch(survey.id, { showAfterAccrual: false })).showAfterAccrual).toBe(false);
      expect(await refusal(ctx, () => w.ownerA.client.entities.delete("survey", survey.id))).toMatchObject({
        code: "VALIDATION_FAILED",
        details: { field: "status" },
      });
      const closed = await patch(survey.id, { status: "closed" });
      expect(closed.status).toBe("closed");
      expect(closed.closedAt).toBeDefined();
      expect(await refusal(ctx, () => patch(survey.id, { status: "active" }))).toMatchObject({ code: "VALIDATION_FAILED", details: { field: "status" } });
      expect((await patch(other.id, { status: "active" })).status).toBe("active");
      expect(await refusal(ctx, () => patch(other.id, { status: "draft" }))).toMatchObject({ code: "VALIDATION_FAILED" });
      await w.ownerA.client.entities.delete("survey", survey.id);
      expect((await protocolError(() => w.ownerA.client.entities.get("survey", survey.id))).code).toBe("NOT_FOUND");
    });

    it("edits a draft, including the reward", async (ctx) => {
      const survey = await skipIfNotImplemented(ctx, () => create());
      const reward = { programId: w.a.programId, counter: "stamps", amount: 2 };
      const edited = await patch(survey.id, { title: "Новое", reward, questions: [{ id: "taste", kind: "rating", text: "Вкус?" }] });
      expect(edited).toMatchObject({ title: "Новое", reward, questions: [{ id: "taste", kind: "rating", text: "Вкус?", required: true }] });
      expect(await patch(survey.id, { reward: null })).not.toHaveProperty("reward");
    });

    it("is for the Owner only: Cashiers and other businesses cannot read it", async (ctx) => {
      const survey = await skipIfNotImplemented(ctx, () => active());
      await answer(survey.id);
      for (const kind of ["survey", "survey-response"] as const) {
        expect((await protocolError(() => w.cashierA.client.entities.list(kind))).code, kind).toBe("FORBIDDEN");
        expect((await w.ownerB.client.entities.list(kind)).items, kind).toEqual([]);
      }
      expect((await protocolError(() => w.cashierA.client.entities.get("survey", survey.id))).code).toBe("FORBIDDEN");
      expect((await protocolError(() => w.ownerB.client.entities.get("survey", survey.id))).code).toBe("NOT_FOUND");
      expect((await protocolError(() => w.ownerB.client.surveys.results(survey.id))).code).toBe("NOT_FOUND");
      expect((await protocolError(() => w.cashierA.client.surveys.results(survey.id))).code).toBe("FORBIDDEN");
      expect((await protocolError(() => w.cashierA.client.entities.create("survey", surveyInput()))).code).toBe("FORBIDDEN");
      expect((await protocolError(() => w.ownerA.client.entities.create("survey-response", { attrs: {} } as never))).code).toBe("FORBIDDEN");
    });
  });

  describe("guest answers", () => {
    it("shows the active survey on the card until the Customer answers it", async (ctx) => {
      const survey = await skipIfNotImplemented(ctx, () => create());
      expect((await card())?.survey).toBeUndefined();
      await patch(survey.id, { status: "active" });
      expect((await card())?.survey).toMatchObject({ id: survey.id, title: survey.title, showAfterAccrual: true, questions: survey.questions });
      const created = await answer(survey.id);
      expect(created.id).toMatch(/^srs_/);
      expect(created).not.toHaveProperty("reward");
      expect((await card())?.survey).toBeUndefined();
      expect(await refusal(ctx, () => answer(survey.id))).toMatchObject({ code: "VALIDATION_FAILED", details: { field: "surveyId", reason: "answered" } });
      const [stored] = await responses(survey.id);
      expect(stored).toMatchObject({ id: created.id, surveyId: survey.id, customerId, answers: [goodAnswers[0], goodAnswers[1], { questionId: "more", text: "Сырники" }] });
      expect(stored).not.toHaveProperty("rewardStatus");
      expect(((await w.ownerA.client.entities.get("survey", survey.id)) as Survey).responses).toBe(1);
    });

    it("refuses answers to a draft or a closed survey", async (ctx) => {
      const survey = await skipIfNotImplemented(ctx, () => create());
      const notActive = { code: "VALIDATION_FAILED", details: { field: "surveyId", reason: "notActive" } };
      expect(await refusal(ctx, () => answer(survey.id))).toMatchObject(notActive);
      await patch(survey.id, { status: "active" });
      await patch(survey.id, { status: "closed" });
      expect(await refusal(ctx, () => answer(survey.id))).toMatchObject(notActive);
    });

    it("validates every answer against its question", async (ctx) => {
      const survey = await skipIfNotImplemented(ctx, () => active());
      const [taste, drink, more] = goodAnswers as [SurveyAnswer, SurveyAnswer, SurveyAnswer];
      const cases: Array<[SurveyAnswer[], Record<string, unknown>]> = [
        [[{ questionId: "smell", rating: 3 }, drink], { field: "answers.0.questionId" }],
        [[taste, drink, { questionId: "taste", rating: 4 }], { field: "answers.2.questionId" }],
        [[{ questionId: "taste", choice: 1 }, drink], { field: "answers.0.choice" }],
        [[taste, { questionId: "drink", choice: 3 }], { field: "answers.1.choice" }],
        [[taste, { questionId: "drink", rating: 2 }], { field: "answers.1.rating" }],
        [[taste, drink, { questionId: "more", text: "я".repeat(1001) }], { field: "answers.2.text" }],
        [[taste, drink, { questionId: "more", text: "bell\u0007" }], { field: "answers.2.text" }],
        [[drink, more], { field: "answers", reason: "required", questionId: "taste" }],
        [[taste, drink, { questionId: "more", text: "   " }, { questionId: "drink", choice: 0 }], { field: "answers.3.questionId" }],
      ];
      for (const [answers, details] of cases) {
        expect(await refusal(ctx, () => answer(survey.id, answers)), JSON.stringify(answers)).toMatchObject({ code: "VALIDATION_FAILED", details });
      }
      expect(await refusal(ctx, () => answer(survey.id, [{ questionId: "taste", rating: 6 }, drink]))).toMatchObject({ code: "VALIDATION_FAILED" });
      expect(await responses()).toEqual([]);
      await answer(survey.id, [taste, drink, { questionId: "more", text: "   " }]);
      const [stored] = await responses();
      expect(stored?.answers).toEqual([taste, drink]);
    });

    it("takes unique choices of a multiple-choice question", async (ctx) => {
      const questions = [{ id: "extras", kind: "multi" as const, text: "Что добавить?", options: ["Сироп", "Корица", "Сливки"] }];
      const survey = await skipIfNotImplemented(ctx, () => active(surveyInput({ questions })));
      expect(await refusal(ctx, () => answer(survey.id, [{ questionId: "extras", choices: [] }]))).toMatchObject({ details: { field: "answers.0.choices" } });
      expect(await refusal(ctx, () => answer(survey.id, [{ questionId: "extras", choices: [0, 0] }]))).toMatchObject({ details: { field: "answers.0.choices" } });
      expect(await refusal(ctx, () => answer(survey.id, [{ questionId: "extras", choices: [3] }]))).toMatchObject({ details: { field: "answers.0.choices" } });
      await answer(survey.id, [{ questionId: "extras", choices: [2, 0] }]);
      const results = await w.ownerA.client.surveys.results(survey.id);
      expect(results.questions).toEqual([{ questionId: "extras", kind: "multi", answered: 1, counts: [1, 0, 1] }]);
    });

    it("is NOT_FOUND for another guest's Customer or a foreign survey and needs a device", async (ctx) => {
      const survey = await skipIfNotImplemented(ctx, () => active());
      const other = new Actor("other");
      await scanIn(w.a, other);
      expect(await refusal(ctx, () => answer(survey.id, goodAnswers, other))).toMatchObject({ code: "NOT_FOUND" });
      const foreign = await patch((await create(surveyInput(), w.ownerB)).id, { status: "active" }, w.ownerB);
      expect(await refusal(ctx, () => answer(foreign.id))).toMatchObject({ code: "NOT_FOUND" });
      expect(await refusal(ctx, () => answer(survey.id, goodAnswers, new Actor("nobody")))).toMatchObject({ code: "UNAUTHENTICATED" });
    });

    it("replays an answer with the same Idempotency-Key", async (ctx) => {
      const survey = await skipIfNotImplemented(ctx, () => active());
      const first = await answer(survey.id, goodAnswers, w.guest, customerId, "survey-key-1");
      const again = await answer(survey.id, goodAnswers, w.guest, customerId, "survey-key-1");
      expect(again.id).toBe(first.id);
      expect(await responses()).toHaveLength(1);
    });
  });

  describe("results", () => {
    it("counts the answers and keeps the text answers in survey-response, newest first", async (ctx) => {
      const survey = await skipIfNotImplemented(ctx, () => active());
      await answer(survey.id);
      const second = new Actor("second");
      const secondId = await scanIn(w.a, second);
      await advance(60);
      await answer(survey.id, [{ questionId: "taste", rating: 4 }, { questionId: "drink", choice: 1 }], second, secondId);
      const results: SurveyResults = await w.ownerA.client.surveys.results(survey.id);
      expect(results).toEqual({
        surveyId: survey.id,
        responses: 2,
        questions: [
          { questionId: "taste", kind: "rating", answered: 2, average: 4.5, counts: [0, 0, 0, 1, 1] },
          { questionId: "drink", kind: "single", answered: 2, counts: [0, 2, 0] },
          { questionId: "more", kind: "text", answered: 1 },
        ],
      });
      expect((await responses(survey.id)).map((r) => r.customerId)).toEqual([secondId, customerId]);
    });

    it("deletes the responses with a closed survey and with the guest's data", async (ctx) => {
      const survey = await skipIfNotImplemented(ctx, () => active());
      const kept = await create(surveyInput({ title: "Второй" }));
      await answer(survey.id);
      const second = new Actor("second");
      await answer(survey.id, goodAnswers, second, await scanIn(w.a, second));
      await w.guest.client.guest.deleteData();
      expect((await responses()).length).toBe(1);
      expect((await w.ownerA.client.surveys.results(survey.id)).responses).toBe(1);
      await patch(survey.id, { status: "closed" });
      await w.ownerA.client.entities.delete("survey", survey.id);
      expect(await responses()).toEqual([]);
      expect(((await w.ownerA.client.entities.get("survey", kept.id)) as Survey).status).toBe("draft");
    });
  });

  describe("Survey reward", () => {
    const withReward = (amount = 1) => surveyInput({ reward: { programId: w.a.programId, counter: "stamps", amount } });

    it("is written with the next staff accrual in its program, once", async (ctx) => {
      const survey = await skipIfNotImplemented(ctx, () => active(withReward()));
      expect((await card())?.survey?.reward).toEqual({ programId: w.a.programId, counter: "stamps", amount: 1 });
      const created = await answer(survey.id);
      expect(created.reward).toEqual({ programId: w.a.programId, counter: "stamps", amount: 1 });
      expect((await card())?.surveyReward).toEqual({ programId: w.a.programId, counter: "stamps", amount: 1 });
      expect((await responses())[0]?.rewardStatus).toBe("pending");
      const first = await accrue(1);
      expect(surveyBonuses(first)).toEqual([expect.objectContaining({ kind: "survey", amount: 1, counter: "stamps", programId: w.a.programId })]);
      expect(first.balance).toBe(2);
      expect((await responses())[0]?.rewardStatus).toBe("given");
      expect((await card())?.surveyReward).toBeUndefined();
      expect(surveyBonuses(await accrue(1))).toEqual([]);
    });

    it("waits for an accrual in its own program", async (ctx) => {
      w = await world(exampleProgram(), { planA: { features: ["surveys"], quotas: { "programs.max": 2 } } });
      customerId = await scanIn(w.a, w.guest);
      const other = (await w.ownerA.client.entities.create("program", exampleProgram())) as { id: string };
      const survey = await skipIfNotImplemented(ctx, () => active(withReward()));
      await answer(survey.id);
      expect(surveyBonuses(await accrue(1, other.id))).toEqual([]);
      expect((await responses())[0]?.rewardStatus).toBe("pending");
      expect(surveyBonuses(await accrue(1))).toHaveLength(1);
    });

    it("needs the plan feature surveys: hidden from guests and pending after the Trial ends", async (ctx) => {
      await setup({});
      expect(await refusal(ctx, () => create())).toMatchObject({ code: "FEATURE_NOT_IN_PLAN", details: { feature: "surveys" } });
      await w.ownerA.client.commands.startTrial();
      const survey = await active(withReward());
      const draft = await create(surveyInput({ title: "Черновик" }));
      await answer(survey.id);
      await advance(15 * day);
      w.ownerA = await staff("ownerA-later", w.a.businessId, "owner");
      expect(surveyBonuses(await accrue(1))).toEqual([]);
      expect((await responses())[0]?.rewardStatus).toBe("pending");
      expect(await refusal(ctx, () => patch(survey.id, { status: "closed" }).then(() => patch(draft.id, { status: "active" })))).toMatchObject({
        code: "FEATURE_NOT_IN_PLAN",
        details: { feature: "surveys" },
      });
      const second = new Actor("second");
      const secondId = await scanIn(w.a, second);
      expect((await card(second))?.survey).toBeUndefined();
      expect(await refusal(ctx, () => answer(survey.id, goodAnswers, second, secondId))).toMatchObject({ code: "FEATURE_NOT_IN_PLAN" });
      expect((await w.ownerA.client.surveys.results(survey.id)).responses).toBe(1);
    });
  });

  describe("Survey invitation", () => {
    beforeEach(async () => {
      w = await world(exampleProgram(), { planA: { features: ["surveys", "broadcasts"] } });
      await advanceToLocal(12, 0);
    });
    const ready = async (name: string) => {
      const guest = new Actor(name);
      const id = await scanIn(w.a, guest);
      await makePushReady(guest, w.a.businessId);
      return { guest, id };
    };
    const invite = async (surveyId: string) => {
      const segment = (await w.ownerA.client.entities.create("segment", { name: "Все", query: { dataset: "customers", filters: [] } })) as { id: string };
      return (await w.ownerA.client.entities.create("broadcast", { title: "Опрос", body: "Ответьте на 3 вопроса", segmentId: segment.id, surveyId })) as Broadcast;
    };

    it("goes only to Customers who have not answered and carries the surveyId", async (ctx) => {
      const survey = await skipIfNotImplemented(ctx, () => active());
      const answered = await ready("answered");
      const fresh = await ready("fresh");
      await answer(survey.id, goodAnswers, answered.guest, answered.id);
      const draft = await invite(survey.id);
      expect(draft.surveyId).toBe(survey.id);
      const sent = await w.ownerA.client.commands.broadcastSend({ broadcastId: draft.id });
      expect(sent.broadcast).toMatchObject({ recipients: 1 });
      const [notification] = await waitForNotifications(fresh.id);
      expect(notification?.payload).toMatchObject({ kind: "broadcast", businessId: w.a.businessId, surveyId: survey.id });
      expect(await notificationsAfterDispatch(answered.id)).toEqual([]);
    });

    it("needs an active survey", async (ctx) => {
      await ready("fresh");
      const survey = await skipIfNotImplemented(ctx, () => create());
      const draft = await invite(survey.id);
      expect(await refusal(ctx, () => w.ownerA.client.commands.broadcastSend({ broadcastId: draft.id }))).toMatchObject({
        code: "VALIDATION_FAILED",
        details: { field: "surveyId", reason: "notActive" },
      });
    });

    it("needs the plan feature surveys", async (ctx) => {
      w = await world(exampleProgram(), { planA: { features: ["broadcasts"] } });
      await advanceToLocal(12, 0);
      await ready("fresh");
      await w.ownerA.client.commands.startTrial();
      const survey = await skipIfNotImplemented(ctx, () => active());
      const draft = await invite(survey.id);
      await advance(15 * day);
      await advanceToLocal(12, 0);
      w.ownerA = await staff("ownerA-later", w.a.businessId, "owner");
      expect(await refusal(ctx, () => w.ownerA.client.commands.broadcastSend({ broadcastId: draft.id }))).toMatchObject({
        code: "FEATURE_NOT_IN_PLAN",
        details: { feature: "surveys" },
      });
    });
  });
});
