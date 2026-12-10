import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { docsProgram, errorBody, fakeServer, ownerSession, renderApp, sessionWithFeatures, survey, type Handler } from "../../test-utils.tsx";

const paid = () => sessionWithFeatures(["surveys"]);
const twoCounters = docsProgram({
  id: "prg_2",
  counters: {
    stamps: { maxPerOperation: 3, maxPerDay: 5, cooldownMinutes: 0 },
    bonus: { maxPerOperation: 3, maxPerDay: 5, cooldownMinutes: 0 },
  },
});

function server(extra: Record<string, Handler> = {}) {
  return fakeServer({
    "GET /entities/program": () => ({ body: { items: [docsProgram(), twoCounters] } }),
    "GET /entities/survey/srv_1": () => ({ body: survey() }),
    ...extra,
  });
}

const question = (n: number) => screen.getByRole("group", { name: `Question ${n}` });

async function type(field: HTMLElement, value: string) {
  await userEvent.clear(field);
  await userEvent.type(field, value);
}

async function openDraft(s: ReturnType<typeof server>, session = paid()) {
  const view = renderApp({ route: "/surveys/srv_1", session, server: s });
  await screen.findByRole("form", { name: "Survey" });
  return view;
}

describe("SurveyEditorPage", () => {
  it("creates a draft with questions of every kind and a reward", async () => {
    const s = server({ "POST /entities/survey": () => ({ body: survey({ id: "srv_9" }) }), "GET /entities/survey/srv_9": () => ({ body: survey({ id: "srv_9" }) }) });
    const { router } = renderApp({ route: "/surveys/new", session: paid(), server: s });
    await screen.findByRole("form", { name: "New survey" });
    await type(screen.getByLabelText("Title"), "Как вам у нас?");
    expect(screen.getByText("14/80")).toBeTruthy();
    await type(within(question(1)).getByLabelText("Question text"), "Оцените вкус кофе");
    expect((within(question(1)).getByLabelText("Answer type") as HTMLSelectElement).value).toBe("rating");

    await userEvent.click(screen.getByRole("button", { name: "Add question" }));
    await type(within(question(2)).getByLabelText("Question text"), "Что берёте чаще?");
    await userEvent.selectOptions(within(question(2)).getByLabelText("Answer type"), "single");
    await type(within(question(2)).getByLabelText("Option 1"), "Капучино");
    await type(within(question(2)).getByLabelText("Option 2"), "Латте");
    await userEvent.click(within(question(2)).getByRole("button", { name: "Add option" }));
    await type(within(question(2)).getByLabelText("Option 3"), "Американо");

    await userEvent.click(screen.getByRole("button", { name: "Add question" }));
    await type(within(question(3)).getByLabelText("Question text"), "Что добавить в меню?");
    await userEvent.selectOptions(within(question(3)).getByLabelText("Answer type"), "text");
    await userEvent.click(within(question(3)).getByRole("switch", { name: "Answer required" }));

    await userEvent.click(screen.getByRole("switch", { name: "Reward for answers" }));
    expect((screen.getByLabelText("Program") as HTMLSelectElement).value).toBe("prg_1");
    await type(screen.getByLabelText("Amount"), "2");
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/surveys/srv_9"));
    expect(s.find("POST /entities/survey")[0]?.body).toEqual({
      title: "Как вам у нас?",
      questions: [
        { id: "q1", kind: "rating", text: "Оцените вкус кофе", required: true },
        { id: "q2", kind: "single", text: "Что берёте чаще?", options: ["Капучино", "Латте", "Американо"], required: true },
        { id: "q3", kind: "text", text: "Что добавить в меню?", required: false },
      ],
      showAfterAccrual: true,
      reward: { programId: "prg_1", counter: "stamps", amount: 2 },
    });
  });

  it("allows at most 5 questions and 2 to 6 options", async () => {
    renderApp({ route: "/surveys/new", session: paid(), server: server() });
    await screen.findByRole("form", { name: "New survey" });
    for (let i = 0; i < 4; i++) await userEvent.click(screen.getByRole("button", { name: "Add question" }));
    expect((screen.getByRole("button", { name: "Add question" }) as HTMLButtonElement).disabled).toBe(true);
    await userEvent.selectOptions(within(question(1)).getByLabelText("Answer type"), "multi");
    expect(within(question(1)).queryByRole("button", { name: "Remove option 1" })).toBeNull();
    for (let i = 0; i < 4; i++) await userEvent.click(within(question(1)).getByRole("button", { name: "Add option" }));
    expect(within(question(1)).getByLabelText("Option 6")).toBeTruthy();
    expect((within(question(1)).getByRole("button", { name: "Add option" }) as HTMLButtonElement).disabled).toBe(true);
    await userEvent.click(within(question(5)).getByRole("button", { name: "Remove question 5" }));
    expect(screen.queryByRole("group", { name: "Question 5" })).toBeNull();
  });

  it("asks for the counter when the reward program has several", async () => {
    const s = server({ "POST /entities/survey": () => ({ body: survey({ id: "srv_9" }) }) });
    renderApp({ route: "/surveys/new", session: paid(), server: s });
    await screen.findByRole("form", { name: "New survey" });
    await type(screen.getByLabelText("Title"), "Опрос");
    await type(within(question(1)).getByLabelText("Question text"), "Вкус?");
    await userEvent.click(screen.getByRole("switch", { name: "Reward for answers" }));
    expect(screen.queryByLabelText("Counter")).toBeNull();
    await userEvent.selectOptions(screen.getByLabelText("Program"), "prg_2");
    await userEvent.selectOptions(screen.getByLabelText("Counter"), "bonus");
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(s.find("POST /entities/survey")).toHaveLength(1));
    expect(s.find("POST /entities/survey")[0]?.body).toMatchObject({ reward: { programId: "prg_2", counter: "bonus", amount: 1 } });
  });

  it("checks the form before saving", async () => {
    const s = server();
    renderApp({ route: "/surveys/new", session: paid(), server: s });
    await screen.findByRole("form", { name: "New survey" });
    await userEvent.selectOptions(within(question(1)).getByLabelText("Answer type"), "single");
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    expect(await screen.findByText("Enter a title.")).toBeTruthy();
    expect(within(question(1)).getByText("Enter the question.")).toBeTruthy();
    expect(within(question(1)).getByText("Fill in every option.")).toBeTruthy();
    expect(s.find("POST /entities/survey")).toHaveLength(0);
  });

  it("shows server refusals at their fields", async () => {
    const s = server({
      "PATCH /entities/survey/srv_1": () => ({ status: 400, body: errorBody("VALIDATION_FAILED", { field: "questions.1.options" }) }),
    });
    await openDraft(s);
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    expect(await within(question(2)).findByText("Add 2 to 6 different options.")).toBeTruthy();
  });

  it("edits a draft and removes the reward", async () => {
    const withReward = survey({ reward: { programId: "prg_1", counter: "stamps", amount: 1 } });
    const s = server({
      "GET /entities/survey/srv_1": () => ({ body: withReward }),
      "PATCH /entities/survey/srv_1": () => ({ body: survey() }),
    });
    await openDraft(s);
    expect((within(question(2)).getByLabelText("Option 3") as HTMLInputElement).value).toBe("Американо");
    await userEvent.click(screen.getByRole("switch", { name: "Reward for answers" }));
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await screen.findByText("Saved.");
    expect(s.find("PATCH /entities/survey/srv_1")[0]?.body).toMatchObject({ title: "Как вам у нас?", reward: null, questions: withReward.questions });
  });

  it("starts a draft after a confirmation and explains another active survey", async () => {
    let attempt = 0;
    const s = server({
      "PATCH /entities/survey/srv_1": (call) =>
        ++attempt === 1
          ? { status: 400, body: errorBody("VALIDATION_FAILED", { field: "status", reason: "anotherActive" }) }
          : { body: survey({ status: (call.body as { status: "active" }).status, activatedAt: "2026-12-10T10:00:00Z" }) },
    });
    await openDraft(s);
    await userEvent.click(screen.getByRole("button", { name: "Start survey" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Start" }));
    expect(await screen.findByText("Another survey is already active. Close it first.")).toBeTruthy();
    expect(s.find("PATCH /entities/survey/srv_1")[0]?.body).toEqual({ status: "active" });
    await userEvent.click(screen.getByRole("button", { name: "Start survey" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Start" }));
    expect(await screen.findByText("Active")).toBeTruthy();
  });

  it("locks the questions of an active survey, keeps the prompt switch, closes it and links to the results and the invitation", async () => {
    const s = server({
      "GET /entities/survey/srv_1": () => ({ body: survey({ status: "active", responses: 3 }) }),
      "PATCH /entities/survey/srv_1": (call) => ({ body: survey({ status: "active", responses: 3, ...(call.body as object) }) }),
    });
    await openDraft(s);
    expect((screen.getByLabelText("Title") as HTMLInputElement).disabled).toBe(true);
    expect((within(question(1)).getByLabelText("Question text") as HTMLInputElement).disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Add question" })).toBeNull();
    expect(screen.getByRole("link", { name: "Results" }).getAttribute("href")).toBe("/surveys/srv_1/results");
    expect(screen.getByRole("link", { name: "Invite by push" }).getAttribute("href")).toBe("/broadcasts/new?survey=srv_1");
    expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
    await userEvent.click(screen.getByRole("switch", { name: "Offer after a purchase" }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText("Saved.");
    expect(s.find("PATCH /entities/survey/srv_1")[0]?.body).toEqual({ showAfterAccrual: false });
    await userEvent.click(screen.getByRole("button", { name: "Close survey" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Close survey" }));
    await waitFor(() => expect(s.find("PATCH /entities/survey/srv_1").at(-1)?.body).toEqual({ status: "closed" }));
  });

  it("deletes a closed survey after a confirmation", async () => {
    const s = server({
      "GET /entities/survey/srv_1": () => ({ body: survey({ status: "closed" }) }),
      "DELETE /entities/survey/srv_1": () => ({ status: 204 }),
    });
    const { router } = await openDraft(s);
    expect(screen.queryByRole("button", { name: "Close survey" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/surveys"));
  });

  it("saves drafts on the free plan but locks the start", async () => {
    await openDraft(server(), ownerSession());
    expect(screen.getByText(/Surveys are on the paid plan and in the Trial/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Start survey 🔒" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Save draft" }) as HTMLButtonElement).disabled).toBe(false);
  });
});
