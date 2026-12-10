// Surveys (docs/protocol.md «Опросы», ADR-0014): question and answer rules, status moves, results and recovery merges.
// Pure functions; answer texts are never logged.
import { invalid } from "../platform/errors.ts";
import type { S } from "../store/store.ts";

export type SurveyStatus = S["SurveyStatus"];
export type QuestionKind = S["SurveyQuestionKind"];
export type StoredQuestion = S["SurveyQuestion"];
export type SurveyReward = S["SurveyReward"];
export type Answer = S["SurveyAnswer"];

export const maxAnswerChars = 1000;
// Control characters except CR and LF.
const control = /[\u0000-\u0009\u000B\u000C\u000E-\u001F\u007F]/;

const choiceKinds: ReadonlySet<QuestionKind> = new Set(["single", "multi"]);
/** The answer field that fits each question kind. */
const valueField: Record<QuestionKind, keyof Answer> = { rating: "rating", single: "choice", multi: "choices", text: "text" };
const valueFields = ["rating", "choice", "choices", "text"] as const;

/** Options are required for choice questions and forbidden otherwise; ids are unique. */
export function validateQuestions(questions: readonly S["SurveyQuestionInput"][]): void {
  const seen = new Set<string>();
  questions.forEach((q, i) => {
    if (seen.has(q.id)) throw invalid(`questions.${i}.id`, "question ids must be unique");
    seen.add(q.id);
    const needsOptions = choiceKinds.has(q.kind);
    if (needsOptions && q.options === undefined) throw invalid(`questions.${i}.options`, `a ${q.kind} question needs options`);
    if (!needsOptions && q.options !== undefined) throw invalid(`questions.${i}.options`, `a ${q.kind} question has no options`);
  });
}

/** Questions as stored: `required` defaults to true. */
export function normalizeQuestions(questions: readonly S["SurveyQuestionInput"][]): StoredQuestion[] {
  return questions.map((q) => ({ id: q.id, kind: q.kind, text: q.text, ...(q.options ? { options: [...q.options] } : {}), required: q.required ?? true }));
}

/** The reward names an active program of the business (`countersOf` gives its counters) and one of its counters. */
export function validateReward(reward: SurveyReward | null | undefined, countersOf: (programId: string) => readonly string[] | undefined): void {
  if (!reward) return;
  const counters = countersOf(reward.programId);
  if (!counters) throw invalid("reward.programId", "the reward needs an active program of the business");
  if (!counters.includes(reward.counter)) throw invalid("reward.counter", "the reward needs a counter of its program");
}

/** `draft` → `active` → `closed`; staying in the same status is no move. */
export function checkTransition(from: SurveyStatus, to: SurveyStatus): void {
  if (from === to) return;
  if ((from === "draft" && to === "active") || (from === "active" && to === "closed")) return;
  throw invalid("status", `a survey cannot move from ${from} to ${to}`);
}

/** Only a draft changes its title, questions and reward. */
export function checkDraftEdit(status: SurveyStatus, patch: Record<string, unknown>): void {
  if (status === "draft") return;
  for (const field of ["title", "questions", "reward"]) {
    if (patch[field] !== undefined) throw invalid(field, "only a draft survey can be changed", { reason: "notDraft" });
  }
}

function answerText(raw: string, field: string): string | undefined {
  const text = raw.trim();
  if (text === "") return undefined;
  if ([...text].length > maxAnswerChars) throw invalid(field, `text must be at most ${maxAnswerChars} characters`);
  if (control.test(text)) throw invalid(field, "text must not contain control characters other than line breaks");
  return text;
}

/** Checks one answer against its question; undefined for an empty text (no answer). */
function checkAnswer(q: StoredQuestion, a: Answer, at: string): Answer | undefined {
  const own = valueField[q.kind];
  for (const f of valueFields) {
    if (f !== own && a[f] !== undefined) throw invalid(`${at}.${f}`, `a ${q.kind} question takes ${own}`);
  }
  const options = q.options?.length ?? 0;
  switch (q.kind) {
    case "rating":
      if (a.rating === undefined) throw invalid(at, "the answer has no rating");
      if (!Number.isInteger(a.rating) || a.rating < 1 || a.rating > 5) throw invalid(`${at}.rating`, "rating is 1 to 5");
      return { questionId: q.id, rating: a.rating };
    case "single":
      if (a.choice === undefined) throw invalid(at, "the answer has no choice");
      if (!Number.isInteger(a.choice) || a.choice < 0 || a.choice >= options) throw invalid(`${at}.choice`, "choice is an option index");
      return { questionId: q.id, choice: a.choice };
    case "multi": {
      const choices = a.choices;
      if (choices === undefined) throw invalid(at, "the answer has no choices");
      const unique = new Set(choices);
      if (choices.length === 0 || unique.size !== choices.length || choices.some((c) => !Number.isInteger(c) || c < 0 || c >= options)) {
        throw invalid(`${at}.choices`, "choices are unique option indexes, at least one");
      }
      return { questionId: q.id, choices: [...choices] };
    }
    case "text": {
      if (a.text === undefined) throw invalid(at, "the answer has no text");
      const text = answerText(a.text, `${at}.text`);
      return text === undefined ? undefined : { questionId: q.id, text };
    }
  }
}

/** The stored answers in input order (texts trimmed, empty texts dropped), or a refusal (docs/protocol.md «Опросы»). */
export function validateAnswers(questions: readonly StoredQuestion[], answers: readonly Answer[]): Answer[] {
  const byId = new Map(questions.map((q) => [q.id, q]));
  const seen = new Set<string>();
  const out: Answer[] = [];
  answers.forEach((a, i) => {
    const q = byId.get(a.questionId);
    if (!q || seen.has(a.questionId)) throw invalid(`answers.${i}.questionId`, q ? "a question is answered once" : "unknown question");
    seen.add(a.questionId);
    const stored = checkAnswer(q, a, `answers.${i}`);
    if (stored) out.push(stored);
  });
  const answered = new Set(out.map((a) => a.questionId));
  const missing = questions.find((q) => q.required && !answered.has(q.id));
  if (missing) throw invalid("answers", "a required question has no answer", { reason: "required", questionId: missing.id });
  return out;
}

/** `GET /surveys/{id}/results`: counts of the stored answers per question. */
export function surveyResults(surveyId: string, questions: readonly StoredQuestion[], responses: readonly (readonly Answer[])[]): S["SurveyResults"] {
  return {
    surveyId,
    responses: responses.length,
    questions: questions.map((q) => {
      const answers = responses.flatMap((r) => r.filter((a) => a.questionId === q.id));
      const base = { questionId: q.id, kind: q.kind, answered: answers.length };
      switch (q.kind) {
        case "rating": {
          const counts = [0, 0, 0, 0, 0];
          let sum = 0;
          for (const a of answers) {
            counts[(a.rating ?? 1) - 1]! += 1;
            sum += a.rating ?? 0;
          }
          return answers.length > 0 ? { ...base, average: sum / answers.length, counts } : { ...base, counts };
        }
        case "single":
        case "multi": {
          const counts = (q.options ?? []).map(() => 0);
          for (const a of answers) for (const c of a.choices ?? (a.choice === undefined ? [] : [a.choice])) counts[c]! += 1;
          return { ...base, counts };
        }
        case "text":
          return base;
      }
    }),
  };
}

type MergeRow = { id: string; surveyId: string; reward?: SurveyReward; rewardStatus?: "pending" | "given" };

/**
 * A recovery merge of two Customers: answers of the merged Customer move to the survivor, except to a
 * survey both answered — there the survivor's answer stays and the other is dropped; its pending reward
 * moves to the survivor's answer only when that one has no reward.
 */
export function mergeResponses(survivor: readonly MergeRow[], merged: readonly MergeRow[]) {
  const kept = new Map(survivor.map((r) => [r.surveyId, r]));
  const out = { move: [] as string[], drop: [] as string[], takeReward: [] as Array<{ from: string; to: string }> };
  for (const r of merged) {
    const own = kept.get(r.surveyId);
    if (!own) {
      out.move.push(r.id);
      continue;
    }
    out.drop.push(r.id);
    if (r.rewardStatus === "pending" && own.rewardStatus === undefined) out.takeReward.push({ from: r.id, to: own.id });
  }
  return out;
}
