// The guest's answers to a Survey (docs/protocol.md «Опросы»): drafts per question, the answers sent
// to the server and the refusals that end the survey. Answers are never logged.
import { ProtocolError } from "@nextcupfree/sdk";
import { defineMessages } from "@nextcupfree/ui";
import type { SurveyAnswer, SurveyQuestion } from "../../shared/types.ts";

export const surveyMessages = defineMessages({
  ru: {
    "survey.close": "Закрыть",
    "survey.progress": "Вопрос {n} из {total}",
    "survey.optional": "(необязательно)",
    "survey.star": "{n} из 5",
    "survey.counter": "{count} / 1000",
    "survey.required": "Ответьте на вопрос, чтобы продолжить.",
    "survey.back": "Назад",
    "survey.next": "Далее",
    "survey.send": "Отправить",
    "survey.sending": "Отправляем…",
    "survey.thanks": "Спасибо!",
    "survey.thanksNote": "Ответы увидит только владелец.",
    "survey.done": "Готово",
  },
  en: {
    "survey.close": "Close",
    "survey.progress": "Question {n} of {total}",
    "survey.optional": "(optional)",
    "survey.star": "{n} of 5",
    "survey.counter": "{count} / 1000",
    "survey.required": "Answer this question to continue.",
    "survey.back": "Back",
    "survey.next": "Next",
    "survey.send": "Send",
    "survey.sending": "Sending…",
    "survey.thanks": "Thank you!",
    "survey.thanksNote": "Only the owner will see your answers.",
    "survey.done": "Done",
  },
  kk: {
    "survey.close": "Жабу",
    "survey.progress": "Сұрақ {n} / {total}",
    "survey.optional": "(міндетті емес)",
    "survey.star": "5 ішінен {n}",
    "survey.counter": "{count} / 1000",
    "survey.required": "Жалғастыру үшін сұраққа жауап беріңіз.",
    "survey.back": "Артқа",
    "survey.next": "Келесі",
    "survey.send": "Жіберу",
    "survey.sending": "Жіберіп жатырмыз…",
    "survey.thanks": "Рақмет!",
    "survey.thanksNote": "Жауаптарды тек иесі көреді.",
    "survey.done": "Дайын",
  },
  uz: {
    "survey.close": "Yopish",
    "survey.progress": "Savol {n} / {total}",
    "survey.optional": "(ixtiyoriy)",
    "survey.star": "5 dan {n}",
    "survey.counter": "{count} / 1000",
    "survey.required": "Davom etish uchun savolga javob bering.",
    "survey.back": "Orqaga",
    "survey.next": "Keyingi",
    "survey.send": "Yuborish",
    "survey.sending": "Yuborilmoqda…",
    "survey.thanks": "Rahmat!",
    "survey.thanksNote": "Javoblarni faqat egasi koʻradi.",
    "survey.done": "Tayyor",
  },
  de: {
    "survey.close": "Schließen",
    "survey.progress": "Frage {n} von {total}",
    "survey.optional": "(optional)",
    "survey.star": "{n} von 5",
    "survey.counter": "{count} / 1000",
    "survey.required": "Beantworten Sie die Frage, um fortzufahren.",
    "survey.back": "Zurück",
    "survey.next": "Weiter",
    "survey.send": "Senden",
    "survey.sending": "Wird gesendet…",
    "survey.thanks": "Vielen Dank!",
    "survey.thanksNote": "Nur der Inhaber sieht Ihre Antworten.",
    "survey.done": "Fertig",
  },
});

/** Longest text answer the server accepts. */
export const maxTextChars = 1000;
export const ratings = [1, 2, 3, 4, 5] as const;

/** What the guest has entered for one question: a rating, an option index, option indexes or text. */
export type Draft = number | readonly number[] | string;
export type Drafts = Readonly<Record<string, Draft>>;

/** The answer to send for a question, or `undefined` when it has none (blank text is no answer). */
export function answerOf(question: SurveyQuestion, draft: Draft | undefined): SurveyAnswer | undefined {
  const questionId = question.id;
  switch (question.kind) {
    case "rating":
      return typeof draft === "number" && draft >= 1 && draft <= 5 ? { questionId, rating: draft } : undefined;
    case "single":
      return typeof draft === "number" ? { questionId, choice: draft } : undefined;
    case "multi":
      return Array.isArray(draft) && draft.length > 0 ? { questionId, choices: [...draft].sort((a, b) => a - b) } : undefined;
    case "text": {
      const text = typeof draft === "string" ? draft.trim() : "";
      return text === "" ? undefined : { questionId, text };
    }
  }
}

/** Answers in question order; questions without an answer are left out. */
export function answersOf(questions: readonly SurveyQuestion[], drafts: Drafts): SurveyAnswer[] {
  return questions.flatMap((question) => {
    const answer = answerOf(question, drafts[question.id]);
    return answer ? [answer] : [];
  });
}

/** True when the question may be left: it is optional or has an answer. */
export function canLeave(question: SurveyQuestion, draft: Draft | undefined): boolean {
  return !question.required || answerOf(question, draft) !== undefined;
}

/** Options picked in a multiple choice after toggling `index`. */
export function toggled(draft: Draft | undefined, index: number): readonly number[] {
  const current = Array.isArray(draft) ? draft : [];
  return current.includes(index) ? current.filter((i) => i !== index) : [...current, index];
}

/** Characters as the guest sees them (an emoji is one). */
export const charCount = (text: string) => [...text].length;

/**
 * Refusals after which the survey can no longer be answered here: it was already answered (maybe on
 * another device), it is no longer active, or the plan lost surveys. The cards are refreshed then.
 */
export function endsSurvey(error: unknown): boolean {
  if (!(error instanceof ProtocolError)) return false;
  if (error.code === "FEATURE_NOT_IN_PLAN") return true;
  const reason = error.details["reason"];
  return error.code === "VALIDATION_FAILED" && (reason === "answered" || reason === "notActive");
}

/** The required question the server found without an answer, if that is the refusal. */
export function missingQuestionOf(error: unknown): string | undefined {
  if (!(error instanceof ProtocolError) || error.code !== "VALIDATION_FAILED") return undefined;
  const { field, reason, questionId } = error.details;
  return field === "answers" && reason === "required" && typeof questionId === "string" ? questionId : undefined;
}
