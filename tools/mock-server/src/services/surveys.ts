// Surveys (docs/protocol.md «Опросы», ADR-0014): the Owner's surveys, guest answers, results, Survey rewards and
// the answered-check of Survey invitations. Answer texts are never logged.
import type { App } from "../app.ts";
import {
  checkDraftEdit,
  checkTransition,
  mergeResponses,
  normalizeQuestions,
  surveyResults,
  validateAnswers,
  validateQuestions,
  validateReward,
} from "../models/survey.ts";
import { effectivePlan, hasFeature, surveysFeature } from "../models/plan.ts";
import { featureNotInPlan, invalid, notFound } from "../platform/errors.ts";
import { newId } from "../platform/ids.ts";
import { logger } from "../platform/log.ts";
import type { BusinessRec, CustomerRec, OperationRec, ProgramRec, S, SurveyRec, SurveyResponseRec } from "../store/store.ts";
import type { GuestCaller, StaffCaller } from "./access.ts";
import { type Bonus, writeBonus } from "./bonuses.ts";

const log = logger("surveys");
const iso = (ms: number) => new Date(ms).toISOString();

export function surveysAllowed(app: App, business: BusinessRec): boolean {
  return hasFeature(effectivePlan(business, app.clock.now()), surveysFeature);
}

function requireFeature(app: App, business: BusinessRec, action: string): void {
  if (surveysAllowed(app, business)) return;
  log.debug("refused: plan without surveys", { businessId: business.id, action });
  throw featureNotInPlan(surveysFeature);
}

/** Counters of an active program of the business, or undefined. */
function countersOf(app: App, businessId: string) {
  return (programId: string) => {
    const p = app.store.programs.get(programId);
    return p && p.businessId === businessId && p.active ? Object.keys(p.counters) : undefined;
  };
}

export function surveysOf(app: App, businessId: string): SurveyRec[] {
  return [...app.store.surveys.values()].filter((s) => s.businessId === businessId);
}

export function responsesOf(app: App, businessId: string): SurveyResponseRec[] {
  return [...app.store.surveyResponses.values()].filter((r) => r.businessId === businessId);
}

const responsesTo = (app: App, surveyId: string) => [...app.store.surveyResponses.values()].filter((r) => r.surveyId === surveyId);

export function hasAnswered(app: App, surveyId: string, customerId: string): boolean {
  for (const r of app.store.surveyResponses.values()) if (r.surveyId === surveyId && r.customerId === customerId) return true;
  return false;
}

/** Dispatch re-check of a Survey invitation: the survey is still active and its business still has `surveys`. */
export function activeSurveyAllowed(app: App, surveyId: string): boolean {
  const s = app.store.surveys.get(surveyId);
  const business = s && app.store.businesses.get(s.businessId);
  return s?.status === "active" && business !== undefined && surveysAllowed(app, business);
}

/** The active survey of a business, if any. */
export function activeSurvey(app: App, businessId: string): SurveyRec | undefined {
  for (const s of app.store.surveys.values()) if (s.businessId === businessId && s.status === "active") return s;
  return undefined;
}

export function surveyView(app: App, s: SurveyRec): S["Survey"] {
  const out: S["Survey"] = {
    id: s.id,
    title: s.title,
    questions: structuredClone(s.questions),
    status: s.status,
    showAfterAccrual: s.showAfterAccrual,
    responses: responsesTo(app, s.id).length,
    createdAt: iso(s.createdAt),
  };
  if (s.reward) out.reward = { ...s.reward };
  if (s.activatedAt !== undefined) out.activatedAt = iso(s.activatedAt);
  if (s.closedAt !== undefined) out.closedAt = iso(s.closedAt);
  return out;
}

export function responseView(r: SurveyResponseRec): S["SurveyResponse"] {
  const out: S["SurveyResponse"] = { id: r.id, surveyId: r.surveyId, customerId: r.customerId, answers: structuredClone(r.answers), createdAt: iso(r.createdAt) };
  if (r.rewardStatus) out.rewardStatus = r.rewardStatus;
  return out;
}

/** `POST /entities/survey`: a draft; needs the plan feature first. */
export function createSurvey(app: App, caller: StaffCaller, input: S["SurveyInput"]): SurveyRec {
  validateQuestions(input.questions);
  validateReward(input.reward, countersOf(app, caller.business.id));
  const rec: SurveyRec = {
    id: newId("srv"),
    businessId: caller.business.id,
    title: input.title,
    questions: normalizeQuestions(input.questions),
    status: "draft",
    showAfterAccrual: input.showAfterAccrual ?? true,
    createdAt: app.clock.now(),
  };
  if (input.reward) rec.reward = { ...input.reward };
  app.store.surveys.set(rec.id, rec);
  log.debug("survey created", { surveyId: rec.id, questions: rec.questions.length, reward: rec.reward !== undefined });
  return rec;
}

export function checkCreateFeature(app: App, caller: StaffCaller): void {
  requireFeature(app, caller.business, "create");
}

/** `PATCH /entities/survey/{id}`: draft edits, `showAfterAccrual` in any status, `draft → active → closed`. */
export function updateSurvey(app: App, caller: StaffCaller, id: string, patch: S["SurveyPatch"]): void {
  const s = app.store.surveys.get(id);
  if (!s) return;
  const to = patch.status;
  if (to === "active" && s.status !== "active") requireFeature(app, caller.business, "activate");
  checkDraftEdit(s.status, patch as Record<string, unknown>);
  if (to !== undefined) {
    checkTransition(s.status, to);
    if (to === "active" && s.status === "draft") {
      const other = activeSurvey(app, s.businessId);
      if (other) throw invalid("status", "another survey is active", { reason: "anotherActive" });
    }
  }
  if (patch.questions !== undefined) validateQuestions(patch.questions);
  if (patch.reward) validateReward(patch.reward, countersOf(app, s.businessId));
  if (patch.title !== undefined) s.title = patch.title;
  if (patch.questions !== undefined) s.questions = normalizeQuestions(patch.questions);
  if (patch.reward === null) delete s.reward;
  else if (patch.reward !== undefined) s.reward = { ...patch.reward };
  if (patch.showAfterAccrual !== undefined) s.showAfterAccrual = patch.showAfterAccrual;
  if (to !== undefined && to !== s.status) {
    log.info("survey status", { surveyId: s.id, from: s.status, to });
    s.status = to;
    if (to === "active") s.activatedAt = app.clock.now();
    if (to === "closed") s.closedAt = app.clock.now();
  }
}

/** `DELETE /entities/survey/{id}`: a draft or a closed survey, with its responses. */
export function deleteSurvey(app: App, id: string): void {
  const s = app.store.surveys.get(id);
  if (!s) return;
  if (s.status === "active") throw invalid("status", "close the survey before deleting it");
  let n = 0;
  for (const [rid, r] of app.store.surveyResponses) {
    if (r.surveyId === id) {
      app.store.surveyResponses.delete(rid);
      n++;
    }
  }
  app.store.surveys.delete(id);
  log.info("survey deleted", { surveyId: id, responses: n });
}

/** `createSurveyResponse`: refusals in the order of docs/protocol.md «Опросы». */
export function answerSurvey(app: App, caller: GuestCaller, customerId: string, input: S["SurveyResponseInput"]): S["SurveyResponseCreated"] {
  const now = app.clock.now();
  app.limiters.survey.hit(caller.device.id, now);
  const customer = app.store.customers.get(customerId);
  if (!customer || customer.guestId !== caller.guest.id) throw notFound("customer");
  const survey = app.store.surveys.get(input.surveyId);
  if (!survey || survey.businessId !== customer.businessId) throw notFound("survey");
  const business = app.store.businesses.get(customer.businessId);
  if (!business) throw notFound("business");
  requireFeature(app, business, "answer");
  if (survey.status !== "active") throw invalid("surveyId", "the survey is not active", { reason: "notActive" });
  if (hasAnswered(app, survey.id, customer.id)) throw invalid("surveyId", "the survey is already answered", { reason: "answered" });
  const answers = validateAnswers(survey.questions, input.answers);
  const rec: SurveyResponseRec = { id: newId("srs"), businessId: customer.businessId, surveyId: survey.id, customerId: customer.id, answers, createdAt: now };
  if (survey.reward) {
    rec.reward = { ...survey.reward };
    rec.rewardStatus = "pending";
  }
  app.store.surveyResponses.set(rec.id, rec);
  log.debug("survey answered", { surveyId: survey.id, customerId: customer.id, answers: answers.length, reward: rec.reward !== undefined });
  const out: S["SurveyResponseCreated"] = { id: rec.id, createdAt: iso(now) };
  if (rec.reward) out.reward = { ...rec.reward };
  return out;
}

/** `GET /surveys/{id}/results`: the Owner reads results in any plan. */
export function results(app: App, caller: StaffCaller, surveyId: string): S["SurveyResults"] {
  const s = app.store.surveys.get(surveyId);
  if (!s || s.businessId !== caller.business.id) throw notFound("survey");
  return surveyResults(s.id, s.questions, responsesTo(app, s.id).map((r) => r.answers));
}

/** `GuestCard.survey`: the active survey while the plan has `surveys` and this Customer has not answered it. */
export function guestSurvey(app: App, business: BusinessRec, customer: CustomerRec): S["GuestSurvey"] | undefined {
  const s = activeSurvey(app, customer.businessId);
  if (!s || !surveysAllowed(app, business) || hasAnswered(app, s.id, customer.id)) return undefined;
  const out: S["GuestSurvey"] = { id: s.id, title: s.title, questions: structuredClone(s.questions), showAfterAccrual: s.showAfterAccrual };
  if (s.reward) out.reward = { ...s.reward };
  return out;
}

const pendingOf = (app: App, customerId: string) =>
  [...app.store.surveyResponses.values()].filter((r) => r.customerId === customerId && r.rewardStatus === "pending" && r.reward);

/** `GuestCard.surveyReward`: the oldest pending Survey reward of the Customer. */
export function pendingSurveyReward(app: App, customer: CustomerRec): S["SurveyReward"] | undefined {
  const [first] = pendingOf(app, customer.id).sort((a, b) => a.createdAt - b.createdAt);
  return first?.reward ? { ...first.reward } : undefined;
}

/** Survey rewards of a staff accrual (ADR-0014): pending rewards in this program, while the plan has `surveys`. */
export function surveyBonusesOf(app: App, business: BusinessRec, program: ProgramRec, customer: CustomerRec, accrual: OperationRec): Bonus[] {
  const pending = pendingOf(app, customer.id).filter((r) => r.reward?.programId === program.id);
  if (pending.length === 0) return [];
  if (!surveysAllowed(app, business)) {
    log.debug("no survey reward: plan without surveys", { programId: program.id, pending: pending.length });
    return [];
  }
  const by = { ...(accrual.staffId ? { staffId: accrual.staffId } : {}), ...(accrual.registerId ? { registerId: accrual.registerId } : {}) };
  const out: Bonus[] = [];
  for (const r of pending.sort((a, b) => a.createdAt - b.createdAt)) {
    const reward = r.reward!;
    const bonus = writeBonus(app, program, customer, reward.counter, "survey", reward.amount, by);
    if (!bonus) {
      log.debug("survey reward waits: no room", { responseId: r.id });
      continue;
    }
    r.rewardStatus = "given";
    log.info("survey reward given", { responseId: r.id, customerId: customer.id, amount: bonus.op.amount });
    out.push(bonus);
  }
  return out;
}

/** `DELETE /guest`: responses of these Customers are deleted (texts may hold personal data). */
export function deleteResponsesOf(app: App, customerIds: ReadonlySet<string>): void {
  for (const [id, r] of app.store.surveyResponses) if (customerIds.has(r.customerId)) app.store.surveyResponses.delete(id);
}

/** A recovery merge: responses follow the surviving Customer (docs/protocol.md «Опросы»). */
export function moveResponses(app: App, fromCustomerId: string, toCustomerId: string): void {
  const all = [...app.store.surveyResponses.values()];
  const survivor = all.filter((r) => r.customerId === toCustomerId);
  const merged = all.filter((r) => r.customerId === fromCustomerId);
  const plan = mergeResponses(survivor, merged);
  for (const { from, to } of plan.takeReward) {
    const src = app.store.surveyResponses.get(from);
    const dst = app.store.surveyResponses.get(to);
    if (src?.reward && dst) {
      dst.reward = src.reward;
      dst.rewardStatus = "pending";
    }
  }
  for (const id of plan.drop) app.store.surveyResponses.delete(id);
  for (const id of plan.move) {
    const r = app.store.surveyResponses.get(id);
    if (r) r.customerId = toCustomerId;
  }
  if (merged.length > 0) log.debug("responses merged", { moved: plan.move.length, dropped: plan.drop.length, rewards: plan.takeReward.length });
}
