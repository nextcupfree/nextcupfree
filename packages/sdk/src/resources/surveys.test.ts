import { describe, expect, it } from "vitest";
import { createClient } from "../index.ts";
import type { GuestSurvey, Survey, SurveyAnswer, SurveyInput, SurveyPatch, SurveyResponse, SurveyResults, SurveyReward } from "../index.ts";
import { fakeFetch, header, json } from "../transport/test-helpers.ts";

const base = "http://s/api/v1";

describe("guest surveys", () => {
  it("answers a Survey with a reusable key and returns the pending reward", async () => {
    const reward = { programId: "prg_1", counter: "stamps", amount: 1 };
    const f = fakeFetch([json(201, { id: "srs_1", reward, createdAt: "2026-12-10T10:00:00Z" })]);
    const c = createClient({ baseUrl: base, fetch: f.fetch });
    const answers: SurveyAnswer[] = [{ questionId: "taste", rating: 5 }, { questionId: "drink", choices: [0, 2] }];
    const out = await c.guest.answerSurvey("cus_1", { surveyId: "srv_1", answers }, { idempotencyKey: "srv-key-1" });
    expect(out.reward).toEqual(reward);
    expect(f.calls[0]?.url).toBe(`${base}/guest/customers/cus_1/survey-responses`);
    expect(JSON.parse(String(f.calls[0]?.init.body))).toEqual({ surveyId: "srv_1", answers });
    expect(header(f.calls[0]!, "Idempotency-Key")).toBe("srv-key-1");
  });

  it("surfaces the refusal reasons of an answer", async () => {
    const answered = { field: "surveyId", reason: "answered" };
    const required = { field: "answers", reason: "required", questionId: "taste" };
    const f = fakeFetch([
      json(400, { error: { code: "VALIDATION_FAILED", message: "x", details: answered } }),
      json(400, { error: { code: "VALIDATION_FAILED", message: "x", details: required } }),
      json(403, { error: { code: "FEATURE_NOT_IN_PLAN", message: "x", details: { feature: "surveys" } } }),
    ]);
    const c = createClient({ baseUrl: base, fetch: f.fetch });
    const input = { surveyId: "srv_1", answers: [] };
    await expect(c.guest.answerSurvey("cus_1", input)).rejects.toMatchObject({ code: "VALIDATION_FAILED", details: answered });
    await expect(c.guest.answerSurvey("cus_1", input)).rejects.toMatchObject({ code: "VALIDATION_FAILED", details: required });
    await expect(c.guest.answerSurvey("cus_1", input)).rejects.toMatchObject({ code: "FEATURE_NOT_IN_PLAN", details: { feature: "surveys" } });
  });
});

describe("survey results", () => {
  it("reads the results of a Survey", async () => {
    const results: SurveyResults = { surveyId: "srv_1", responses: 2, questions: [{ questionId: "taste", kind: "rating", answered: 2, average: 4.5, counts: [0, 0, 0, 1, 1] }] };
    const f = fakeFetch([json(200, results)]);
    const c = createClient({ baseUrl: base, fetch: f.fetch });
    expect(await c.surveys.results("srv_1")).toEqual(results);
    expect(f.calls[0]?.init.method ?? "GET").toBe("GET");
    expect(f.calls[0]?.url).toBe(`${base}/surveys/srv_1/results`);
  });
});

describe("survey types", () => {
  it("exports the Survey shapes", () => {
    const reward: SurveyReward = { programId: "prg_1", counter: "stamps", amount: 1 };
    const input: SurveyInput = { title: "Как вам у нас?", questions: [{ id: "taste", kind: "rating", text: "Оцените вкус" }], reward };
    const patch: SurveyPatch = { status: "active", reward: null };
    const survey: Survey = { id: "srv_1", title: input.title, questions: [{ id: "taste", kind: "rating", text: "Оцените вкус", required: true }], status: "draft", showAfterAccrual: true, responses: 0, createdAt: "2026-12-10T10:00:00Z" };
    const response: SurveyResponse = { id: "srs_1", surveyId: "srv_1", customerId: "cus_1", answers: [{ questionId: "taste", rating: 4 }], rewardStatus: "given", createdAt: "2026-12-10T10:00:00Z" };
    const guestSurvey: GuestSurvey = { id: "srv_1", title: survey.title, questions: survey.questions, showAfterAccrual: true };
    expect([patch.status, survey.status, response.rewardStatus, guestSurvey.questions.length]).toEqual(["active", "draft", "given", 1]);
  });
});
