// The survey editor's form: conversion to and from the protocol, client checks and server field paths.
import type { ProgramEntity, Survey, SurveyQuestionInput } from "../../shared/types.ts";

export type QuestionKind = SurveyQuestionInput["kind"];
export const questionKinds: readonly QuestionKind[] = ["rating", "single", "multi", "text"];
export const maxQuestions = 5;
export const minOptions = 2;
export const maxOptions = 6;
export const titleMax = 80;
export const questionMax = 200;
export const optionMax = 60;
export const maxAmount = 1000;

export type QuestionForm = { id: string; kind: QuestionKind; text: string; options: string[]; required: boolean };
export type SurveyForm = {
  title: string;
  questions: QuestionForm[];
  showAfterAccrual: boolean;
  reward: boolean;
  programId: string;
  counter: string;
  amount: number | undefined;
};

export const hasOptions = (kind: QuestionKind) => kind === "single" || kind === "multi";

/** The first `q<n>` not used by another question (ids are stable keys of the answers). */
export function nextQuestionId(questions: readonly { id: string }[]): string {
  const used = new Set(questions.map((q) => q.id));
  let n = 1;
  while (used.has(`q${n}`)) n++;
  return `q${n}`;
}

export function newQuestion(questions: readonly { id: string }[]): QuestionForm {
  return { id: nextQuestionId(questions), kind: "rating", text: "", options: [], required: true };
}

/** Counters of a program, in the program's order. */
export const countersOf = (program: ProgramEntity | undefined): string[] => (program ? Object.keys(program.counters) : []);

export function formOf(survey: Survey | undefined, programs: readonly ProgramEntity[]): SurveyForm {
  const first = programs[0];
  const reward = survey?.reward;
  return {
    title: survey?.title ?? "",
    questions: survey
      ? survey.questions.map((q) => ({ id: q.id, kind: q.kind, text: q.text, options: [...(q.options ?? [])], required: q.required }))
      : [newQuestion([])],
    showAfterAccrual: survey?.showAfterAccrual ?? true,
    reward: reward !== undefined,
    programId: reward?.programId ?? first?.id ?? "",
    counter: reward?.counter ?? countersOf(first)[0] ?? "",
    amount: reward?.amount ?? 1,
  };
}

/** The question with its kind changed: a choice question gets two empty options to fill in. */
export function withKind(q: QuestionForm, kind: QuestionKind): QuestionForm {
  const options = hasOptions(kind) && q.options.length < minOptions ? [...q.options, ...Array<string>(minOptions - q.options.length).fill("")] : q.options;
  return { ...q, kind, options };
}

export function questionsInput(form: SurveyForm): SurveyQuestionInput[] {
  return form.questions.map((q) => ({
    id: q.id,
    kind: q.kind,
    text: q.text.trim(),
    ...(hasOptions(q.kind) ? { options: q.options.map((o) => o.trim()) } : {}),
    required: q.required,
  }));
}

export function rewardInput(form: SurveyForm) {
  return form.reward ? { programId: form.programId, counter: form.counter, amount: form.amount ?? 0 } : undefined;
}

export type QuestionErrors = { text?: "required"; options?: "required" | "invalid" };
export type FormErrors = { title?: "required"; questions: QuestionErrors[]; amount?: "invalid" };

export function checkForm(form: SurveyForm): FormErrors {
  const questions = form.questions.map((q): QuestionErrors => {
    const out: QuestionErrors = {};
    if (q.text.trim() === "") out.text = "required";
    if (hasOptions(q.kind)) {
      const options = q.options.map((o) => o.trim());
      if (options.some((o) => o === "")) out.options = "required";
      else if (new Set(options).size !== options.length || options.length < minOptions || options.length > maxOptions) out.options = "invalid";
    }
    return out;
  });
  const errors: FormErrors = { questions };
  if (form.title.trim() === "") errors.title = "required";
  if (form.reward && (form.amount === undefined || !Number.isInteger(form.amount) || form.amount < 1 || form.amount > maxAmount)) errors.amount = "invalid";
  return errors;
}

export const isValid = (e: FormErrors) => e.title === undefined && e.amount === undefined && e.questions.every((q) => q.text === undefined && q.options === undefined);

/** Where a `details.field` of a refusal points in the form. */
export type FieldTarget =
  | { kind: "title" }
  | { kind: "question"; index: number; part: "options" | "text" }
  | { kind: "reward"; part: "programId" | "counter" | "amount" }
  | { kind: "other" };

export function targetOf(field: string | undefined): FieldTarget {
  if (field === "title") return { kind: "title" };
  const q = /^questions\.(\d+)(?:\.(\w+))?/.exec(field ?? "");
  if (q) return { kind: "question", index: Number(q[1]), part: q[2] === "options" ? "options" : "text" };
  const r = /^reward\.(programId|counter|amount)$/.exec(field ?? "");
  if (r) return { kind: "reward", part: r[1] as "programId" | "counter" | "amount" };
  return { kind: "other" };
}
