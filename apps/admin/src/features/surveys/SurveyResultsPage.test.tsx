import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { fakeServer, filterOf, renderApp, sessionWithFeatures, survey, surveyResponse, type Handler } from "../../test-utils.tsx";

const results = {
  surveyId: "srv_1",
  responses: 4,
  questions: [
    { questionId: "taste", kind: "rating", answered: 4, average: 4.25, counts: [0, 0, 1, 1, 2] },
    { questionId: "drink", kind: "single", answered: 4, counts: [3, 1, 0] },
    { questionId: "more", kind: "text", answered: 2 },
  ],
};

const texts = [
  surveyResponse({ id: "srs_2", answers: [{ questionId: "taste", rating: 5 }, { questionId: "more", text: "Сырники" }], createdAt: "2026-12-09T10:00:00Z" }),
  surveyResponse({ id: "srs_1", answers: [{ questionId: "taste", rating: 3 }, { questionId: "more", text: "Овсяное молоко" }], createdAt: "2026-12-08T10:00:00Z" }),
];

function server(extra: Record<string, Handler> = {}) {
  return fakeServer({
    "GET /entities/survey/srv_1": () => ({ body: survey({ status: "active", responses: 4 }) }),
    "GET /surveys/srv_1/results": () => ({ body: results }),
    "GET /entities/survey-response": () => ({ body: { items: texts } }),
    ...extra,
  });
}

describe("SurveyResultsPage", () => {
  it("shows counts with percents as text, the average rating and the text answers newest first", async () => {
    const s = server();
    renderApp({ route: "/surveys/srv_1/results", session: sessionWithFeatures(["surveys"]), server: s });
    expect(await screen.findByRole("heading", { name: "Как вам у нас?" })).toBeTruthy();
    expect(screen.getByText("4 responses")).toBeTruthy();
    const taste = screen.getByRole("region", { name: "Оцените вкус кофе" });
    expect(within(taste).getByText("Average: 4.3")).toBeTruthy();
    expect(within(taste).getByText("5 — 2 (50%)")).toBeTruthy();
    const drink = screen.getByRole("region", { name: "Что берёте чаще?" });
    expect(within(drink).getByText("Капучино — 3 (75%)")).toBeTruthy();
    expect(within(drink).getByText("Американо — 0 (0%)")).toBeTruthy();
    const more = screen.getByRole("region", { name: "Что добавить в меню?" });
    expect(within(more).getByText("2 answers")).toBeTruthy();
    expect(within(more).getAllByRole("listitem").map((li) => li.textContent)).toEqual([expect.stringContaining("Сырники"), expect.stringContaining("Овсяное молоко")]);
    expect(filterOf(s.find("GET /entities/survey-response")[0]!)).toEqual([{ field: "surveyId", op: "eq", value: "srv_1" }]);
    expect(screen.getByRole("link", { name: "Invite by push" }).getAttribute("href")).toBe("/broadcasts/new?survey=srv_1");
  });

  it("loads more text answers", async () => {
    let page = 0;
    const s = server({
      "GET /entities/survey-response": () =>
        ++page === 1 ? { body: { items: [texts[0]], nextCursor: "c2" } } : { body: { items: [texts[1]] } },
    });
    renderApp({ route: "/surveys/srv_1/results", session: sessionWithFeatures(["surveys"]), server: s });
    const more = await screen.findByRole("region", { name: "Что добавить в меню?" });
    expect(within(more).getAllByRole("listitem")).toHaveLength(1);
    await userEvent.click(screen.getByRole("button", { name: "Show more" }));
    await waitFor(() => expect(within(more).getAllByRole("listitem")).toHaveLength(2));
    expect(new URLSearchParams(s.find("GET /entities/survey-response")[1]!.search).get("cursor")).toBe("c2");
  });

  it("shows an empty state and no invitation for a closed survey", async () => {
    const s = server({
      "GET /entities/survey/srv_1": () => ({ body: survey({ status: "closed" }) }),
      "GET /surveys/srv_1/results": () => ({ body: { surveyId: "srv_1", responses: 0, questions: [] } }),
      "GET /entities/survey-response": () => ({ body: { items: [] } }),
    });
    renderApp({ route: "/surveys/srv_1/results", session: sessionWithFeatures(["surveys"]), server: s });
    expect(await screen.findByText("No responses yet.")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Invite by push" })).toBeNull();
  });
});
