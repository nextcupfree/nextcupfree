import { type Context, enc } from "./context.ts";
import type { Ok } from "./types.ts";

/**
 * Survey results of the Owner. Surveys and their responses themselves are
 * entities (`survey`, `survey-response`) read and changed through `entities`.
 */
export function surveys({ t }: Context) {
  return {
    /** Counts of the stored answers of one Survey; text answers come from the `survey-response` list. */
    results: (surveyId: string): Promise<Ok<"getSurveyResults">> => t.request("GET", `/surveys/${enc(surveyId)}/results`),
  };
}
