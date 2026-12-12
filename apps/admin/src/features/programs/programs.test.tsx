import { resolveMechanic } from "@nextcupfree/mechanics";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { Session } from "../../shared/types.ts";
import { docsProgram, errorBody, fakeServer, location, ownerSession, pointsProgram, renderApp, sessionWithFeatures, type Handler } from "../../test-utils.tsx";

const stamps = resolveMechanic("stamps");
const points = resolveMechanic("points");
const locations = [location(), location({ id: "loc_2", name: "Мира, 5" })];

function programServer(extra: Record<string, Handler> = {}) {
  return fakeServer({
    "GET /entities/location": () => ({ body: { items: locations } }),
    "GET /entities/program/prg_1": () => ({ body: docsProgram() }),
    ...extra,
  });
}

/** An Owner whose plan has Reminders. */
const withReminders = sessionWithFeatures(["reminders"]);

async function openNew(server: ReturnType<typeof programServer>, session: Session = ownerSession()) {
  const view = renderApp({ route: "/programs/new", session, server });
  await screen.findByRole("form", { name: "New program" });
  return view;
}

async function setRewardTitle(title: string) {
  const field = screen.getByLabelText("Reward");
  await userEvent.clear(field);
  await userEvent.type(field, title);
}

const created = { status: 201, body: docsProgram({ id: "prg_9" }) };

describe("ProgramsPage", () => {
  it("lists Programs with state and where they work", async () => {
    const server = fakeServer({
      "GET /entities/program": () => ({ body: { items: [docsProgram(), docsProgram({ id: "prg_2", active: false, locationIds: ["loc_1"], attrs: { public: { title: "Чай" } } })] } }),
    });
    renderApp({ route: "/programs", session: ownerSession(), server });
    expect(await screen.findByRole("link", { name: /Бесплатный кофе.*Active · All locations/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Чай.*Off · 1 location/ })).toBeTruthy();
    expect(screen.getByText("🔒 Plan limit: 1 active")).toBeTruthy();
  });

  it("asks for the mechanic of a new Program", async () => {
    renderApp({ route: "/programs", session: ownerSession(), server: fakeServer({ "GET /entities/program": () => ({ body: { items: [] } }) }) });
    await userEvent.click(await screen.findByRole("button", { name: "New program" }));
    expect(screen.getByRole("link", { name: /Stamps/ }).getAttribute("href")).toBe("/programs/new?mechanic=stamps");
    expect(screen.getByRole("link", { name: /Points and cashback/ }).getAttribute("href")).toBe("/programs/new?mechanic=points");
  });
});

describe("ProgramEditorPage: points", () => {
  async function openNewPoints(server: ReturnType<typeof programServer>, session: Session = ownerSession()) {
    renderApp({ route: "/programs/new?mechanic=points", session, server });
    await screen.findByRole("form", { name: "New program" });
  }

  it("creates a points Program with cashback, discount and expiry", async () => {
    const server = programServer({ "POST /entities/program": () => created, "GET /entities/program/prg_9": () => ({ body: pointsProgram({ id: "prg_9" }) }) });
    await openNewPoints(server);
    expect(screen.queryByText("After the reward the card starts over.")).toBeNull();
    await userEvent.type(screen.getByLabelText("Expiry, days without visits"), "90");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(server.find("POST /entities/program")).toHaveLength(1));
    expect(server.find("POST /entities/program")[0]?.body).toEqual({ ...points.toProgramConfig({ ...points.defaultConfig, expireAfterDays: 90 }), active: true });
  });

  it("keeps the mechanic when editing a points Program", async () => {
    const program = pointsProgram();
    const server = programServer({
      "GET /entities/program/prg_1": () => ({ body: program }),
      "PATCH /entities/program/prg_1": ({ body }) => ({ body: { ...program, ...(body as object) } }),
    });
    renderApp({ route: "/programs/prg_1", session: ownerSession(), server });
    await screen.findByRole("form", { name: "Program" });
    expect((screen.getByLabelText("Reward 1") as HTMLInputElement).value).toBe("Капучино");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText("Saved.");
    expect(server.find("PATCH /entities/program/prg_1")[0]?.body).toMatchObject({ mechanic: "points", counters: program.counters, rewards: program.rewards });
  });

  it("offers the reminders of the mechanic and the expiring one only with an expiry", async () => {
    const server = programServer({ "POST /entities/program": () => created, "GET /entities/program/prg_9": () => ({ body: pointsProgram({ id: "prg_9" }) }) });
    await openNewPoints(server, withReminders);
    expect(screen.queryByRole("switch", { name: "One stamp left" })).toBeNull();
    expect(screen.getByRole("switch", { name: "Reward is waiting" })).toBeTruthy();
    expect(screen.queryByRole("switch", { name: "Expiring soon" })).toBeNull();
    await userEvent.type(screen.getByLabelText("Expiry, days without visits"), "90");
    await userEvent.click(screen.getByRole("switch", { name: "Expiring soon" }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(server.find("POST /entities/program")).toHaveLength(1));
    expect(server.find("POST /entities/program")[0]?.body).toMatchObject({ reminders: { expiring: { beforeDays: 3 } } });
  });
});

describe("ProgramEditorPage", () => {
  it("creates a Program from the default config, active, everywhere", async () => {
    const server = programServer({ "POST /entities/program": () => created, "GET /entities/program/prg_9": () => ({ body: docsProgram({ id: "prg_9" }) }) });
    const { router } = await openNew(server);
    expect(screen.getByText("After the reward the card starts over.")).toBeTruthy();
    await setRewardTitle("Бесплатный кофе");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/programs/prg_9"));
    const expected = stamps.toProgramConfig({ ...stamps.defaultConfig, reward: { ...stamps.defaultConfig.reward, title: "Бесплатный кофе" } });
    expect(server.find("POST /entities/program")[0]?.body).toEqual({ ...expected, active: true });
  });

  it("shows the created Program, not an empty new form, after saving", async () => {
    const saved = docsProgram({ id: "prg_9", attrs: { public: { title: "Бесплатный кофе" } } });
    const server = programServer({ "POST /entities/program": () => ({ status: 201, body: saved }), "GET /entities/program/prg_9": () => ({ body: saved }) });
    await openNew(server);
    await setRewardTitle("Бесплатный кофе");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("form", { name: "Program" })).toBeTruthy();
    expect((screen.getByLabelText("Reward") as HTMLInputElement).value).toBe("Бесплатный кофе");
    expect(screen.getByText("Saved.")).toBeTruthy();
    expect(screen.queryByRole("form", { name: "New program" })).toBeNull();
  });

  it("blocks saving an invalid config", async () => {
    const server = programServer({ "POST /entities/program": () => created });
    await openNew(server);
    await setRewardTitle("Кофе");
    const welcome = screen.getByLabelText("Welcome stamps");
    await userEvent.clear(welcome);
    await userEvent.type(welcome, "6");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText("A whole number from 0, less than the reward cost")).toBeTruthy();
    expect(screen.getByText("Fix the errors in the form.")).toBeTruthy();
    expect(server.find("POST /entities/program")).toHaveLength(0);
  });

  it("restricts a Program to chosen Locations", async () => {
    const server = programServer({ "POST /entities/program": () => created });
    await openNew(server);
    await setRewardTitle("Кофе");
    await userEvent.click(screen.getByRole("radio", { name: "Chosen locations" }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText("Choose at least one location.")).toBeTruthy();
    expect(server.find("POST /entities/program")).toHaveLength(0);
    await userEvent.click(screen.getByRole("checkbox", { name: "Мира, 5" }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(server.find("POST /entities/program")).toHaveLength(1));
    expect(server.find("POST /entities/program")[0]?.body).toMatchObject({ locationIds: ["loc_2"], active: true });
  });

  it("keeps fields it does not edit when saving an existing Program", async () => {
    const program = docsProgram({
      counters: { stamps: { maxPerOperation: 3, welcome: 1 }, visits: { maxPerDay: 1 } },
      rewards: [...docsProgram().rewards, { id: "visit-gift", counter: "visits", cost: 10 }],
      locationIds: ["loc_1"],
    });
    const server = programServer({
      "GET /entities/program/prg_1": () => ({ body: program }),
      "PATCH /entities/program/prg_1": ({ body }) => ({ body: { ...program, ...(body as object) } }),
    });
    renderApp({ route: "/programs/prg_1", session: ownerSession(), server });
    await screen.findByRole("form", { name: "Program" });
    await setRewardTitle("Капучино");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Saved.")).toBeTruthy();
    const body = server.find("PATCH /entities/program/prg_1")[0]?.body as Record<string, unknown>;
    // The free plan has no Reminders: the rules are not sent.
    expect(Object.keys(body).sort()).toEqual(["active", "assetPack", "counters", "locationIds", "mechanic", "rewards"]);
    expect(body["counters"]).toMatchObject({ visits: { maxPerDay: 1 } });
    expect(body["rewards"]).toContainEqual({ id: "visit-gift", counter: "visits", cost: 10 });
    expect(body["locationIds"]).toEqual(["loc_1"]);
  });

  it("goes back to all Locations with null and shows All after saving", async () => {
    const server = programServer({
      "GET /entities/program/prg_1": () => ({ body: docsProgram({ locationIds: ["loc_1"] }) }),
      "PATCH /entities/program/prg_1": () => ({ body: docsProgram() }),
    });
    renderApp({ route: "/programs/prg_1", session: ownerSession(), server });
    await userEvent.click(await screen.findByRole("radio", { name: "All locations" }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText("Saved.");
    expect((server.find("PATCH /entities/program/prg_1")[0]?.body as Record<string, unknown>)["locationIds"]).toBeNull();
    expect((screen.getByRole("radio", { name: "All locations" }) as HTMLInputElement).checked).toBe(true);
  });

  it("turns a Program off after confirmation", async () => {
    const server = programServer({ "DELETE /entities/program/prg_1": () => ({ status: 204 }), "GET /entities/program": () => ({ body: { items: [] } }) });
    const { router } = renderApp({ route: "/programs/prg_1", session: ownerSession(), server });
    await userEvent.click(await screen.findByRole("button", { name: "Turn off" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(/balances and the operation log are kept/)).toBeTruthy();
    await userEvent.click(within(dialog).getByRole("button", { name: "Turn off" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/programs"));
    expect(server.find("DELETE /entities/program/prg_1")).toHaveLength(1);
  });

  it.each([
    ["counters.stamps.welcome", "Welcome stamps"],
    ["rewards.0.cost", "Stamps needed for the reward"],
  ])("marks the field the server refused (%s)", async (field, label) => {
    const server = programServer({ "POST /entities/program": () => ({ status: 400, body: errorBody("VALIDATION_FAILED", { field }) }) });
    await openNew(server);
    await setRewardTitle("Кофе");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.getByLabelText(label).getAttribute("aria-invalid")).toBe("true"));
  });

  it("marks the Location choice when the server refuses locationIds", async () => {
    const server = programServer({ "POST /entities/program": () => ({ status: 400, body: errorBody("VALIDATION_FAILED", { field: "locationIds.0" }) }) });
    await openNew(server);
    await setRewardTitle("Кофе");
    await userEvent.click(screen.getByRole("radio", { name: "Chosen locations" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Мира, 5" }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Check the chosen locations.")).toBeTruthy();
  });

  it("explains the plan limit of active Programs", async () => {
    const server = programServer({ "POST /entities/program": () => ({ status: 403, body: errorBody("QUOTA_EXCEEDED", { quota: "programs.max", limit: 1 }) }) });
    await openNew(server);
    await setRewardTitle("Кофе");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText(/The plan limit is reached \(1 active\)/)).toBeTruthy();
  });

  describe("reminders", () => {
    it("keeps the rules read-only without the plan feature reminders", async () => {
      const program = docsProgram({ reminders: { winBack: { afterDays: 60 } } });
      const server = programServer({
        "GET /entities/program/prg_1": () => ({ body: program }),
        "PATCH /entities/program/prg_1": ({ body }) => ({ body: { ...program, ...(body as object) } }),
      });
      renderApp({ route: "/programs/prg_1", session: ownerSession(), server });
      await screen.findByRole("form", { name: "Program" });
      expect(screen.getByText(/Reminders are on the paid plan and in the Trial/)).toBeTruthy();
      for (const link of screen.getAllByRole("link", { name: "About the plan" })) expect(link.getAttribute("href")).toBe("/plan");
      expect((screen.getByRole("switch", { name: "We miss you" }) as HTMLButtonElement).disabled).toBe(true);
      expect((screen.getByLabelText("“We miss you” after, days") as HTMLInputElement).disabled).toBe(true);
      await setRewardTitle("Капучино");
      await userEvent.click(screen.getByRole("button", { name: "Save" }));
      expect(await screen.findByText("Saved.")).toBeTruthy();
      expect(server.find("PATCH /entities/program/prg_1")[0]?.body).not.toHaveProperty("reminders");
    });

    it("creates a Program with every Reminder off and sends no rules", async () => {
      const server = programServer({ "POST /entities/program": () => created, "GET /entities/program/prg_9": () => ({ body: docsProgram({ id: "prg_9" }) }) });
      await openNew(server, withReminders);
      expect(screen.getByRole("switch", { name: "One stamp left" }).getAttribute("aria-checked")).toBe("false");
      expect(screen.getByRole("switch", { name: "Reward is waiting" }).getAttribute("aria-checked")).toBe("false");
      expect(screen.getByRole("switch", { name: "We miss you" }).getAttribute("aria-checked")).toBe("false");
      await setRewardTitle("Кофе");
      await userEvent.click(screen.getByRole("button", { name: "Save" }));
      await waitFor(() => expect(server.find("POST /entities/program")).toHaveLength(1));
      expect(server.find("POST /entities/program")[0]?.body).not.toHaveProperty("reminders");
    });

    it("creates a Program with the Reminders turned on", async () => {
      const server = programServer({ "POST /entities/program": () => created, "GET /entities/program/prg_9": () => ({ body: docsProgram({ id: "prg_9" }) }) });
      await openNew(server, withReminders);
      await setRewardTitle("Кофе");
      await userEvent.click(screen.getByRole("switch", { name: "We miss you" }));
      await userEvent.click(screen.getByRole("button", { name: "Save" }));
      await waitFor(() => expect(server.find("POST /entities/program")).toHaveLength(1));
      expect(server.find("POST /entities/program")[0]?.body).toMatchObject({ reminders: { winBack: { afterDays: 30 } } });
    });

    it("saves only the rules that are on, and {} when all are off", async () => {
      const program = docsProgram({ reminders: { almostThere: { afterDays: 5 }, winBack: { afterDays: 60 } } });
      const server = programServer({
        "GET /entities/program/prg_1": () => ({ body: program }),
        "PATCH /entities/program/prg_1": ({ body }) => ({ body: { ...program, ...(body as object) } }),
      });
      renderApp({ route: "/programs/prg_1", session: withReminders, server });
      await screen.findByRole("form", { name: "Program" });
      expect((screen.getByLabelText("“One stamp left” after, days") as HTMLInputElement).value).toBe("5");
      const days = screen.getByLabelText("“We miss you” after, days");
      await userEvent.clear(days);
      await userEvent.type(days, "45");
      await userEvent.click(screen.getByRole("switch", { name: "Reward is waiting" }));
      await userEvent.click(screen.getByRole("button", { name: "Save" }));
      await screen.findByText("Saved.");
      expect(server.find("PATCH /entities/program/prg_1")[0]?.body).toMatchObject({
        reminders: { almostThere: { afterDays: 5 }, rewardWaiting: { afterDays: 3 }, winBack: { afterDays: 45 } },
      });

      for (const name of ["One stamp left", "Reward is waiting", "We miss you"]) await userEvent.click(screen.getByRole("switch", { name }));
      await userEvent.click(screen.getByRole("button", { name: "Save" }));
      await waitFor(() => expect(server.find("PATCH /entities/program/prg_1")).toHaveLength(2));
      expect((server.find("PATCH /entities/program/prg_1")[1]?.body as Record<string, unknown>)["reminders"]).toEqual({});
    });

    it("blocks saving days out of range", async () => {
      const server = programServer({ "POST /entities/program": () => created });
      await openNew(server, withReminders);
      await setRewardTitle("Кофе");
      await userEvent.click(screen.getByRole("switch", { name: "We miss you" }));
      const days = screen.getByLabelText("“We miss you” after, days");
      await userEvent.clear(days);
      await userEvent.type(days, "400");
      await userEvent.click(screen.getByRole("button", { name: "Save" }));
      expect(screen.getByText("A whole number from 7 to 365")).toBeTruthy();
      expect(screen.getByText("Fix the errors in the form.")).toBeTruthy();
      expect(server.find("POST /entities/program")).toHaveLength(0);
    });

    it("marks the days the server refused", async () => {
      const server = programServer({ "POST /entities/program": () => ({ status: 400, body: errorBody("VALIDATION_FAILED", { field: "reminders.winBack.afterDays" }) }) });
      await openNew(server, withReminders);
      await setRewardTitle("Кофе");
      await userEvent.click(screen.getByRole("switch", { name: "We miss you" }));
      await userEvent.click(screen.getByRole("button", { name: "Save" }));
      await waitFor(() => expect(screen.getByLabelText("“We miss you” after, days").getAttribute("aria-invalid")).toBe("true"));
    });
  });

  describe("referrals and tiers", () => {
    const withEngagement = sessionWithFeatures(["referrals", "tiers"]);
    const engaged = docsProgram({
      referral: { counter: "stamps", referrerBonus: 2, friendBonus: 1, maxPer30Days: 10 },
      tiers: {
        basis: "visits",
        periodDays: 180,
        levels: [
          { id: "silver", threshold: 5, bonusPercent: 50, attrs: { public: { title: "Серебро" } } },
          { id: "gold", threshold: 15, bonusPercent: 100, attrs: { public: { title: "Золото" } } },
        ],
      },
    });
    const engagedServer = () =>
      programServer({
        "GET /entities/program/prg_1": () => ({ body: engaged }),
        "PATCH /entities/program/prg_1": ({ body }) => ({ body: { ...engaged, ...(body as object) } }),
      });

    it("keeps both read-only without the plan features and sends neither", async () => {
      const server = engagedServer();
      renderApp({ route: "/programs/prg_1", session: ownerSession(), server });
      await screen.findByRole("form", { name: "Program" });
      expect(screen.getByText(/Invite a friend works on the paid plan and in the Trial/)).toBeTruthy();
      expect(screen.getByText(/Tiers work on the paid plan and in the Trial/)).toBeTruthy();
      expect((screen.getByRole("switch", { name: "Guests invite friends" }) as HTMLButtonElement).disabled).toBe(true);
      expect((screen.getByRole("switch", { name: "Customer tiers" }) as HTMLButtonElement).disabled).toBe(true);
      expect((screen.getByLabelText("Bonus to the referrer") as HTMLInputElement).value).toBe("2");
      await userEvent.click(screen.getByRole("button", { name: "Save" }));
      await screen.findByText("Saved.");
      const body = server.find("PATCH /entities/program/prg_1")[0]?.body as Record<string, unknown>;
      expect(body).not.toHaveProperty("referral");
      expect(body).not.toHaveProperty("tiers");
    });

    it("creates a Program with referrals and tiers", async () => {
      const server = programServer({ "POST /entities/program": () => created, "GET /entities/program/prg_9": () => ({ body: docsProgram({ id: "prg_9" }) }) });
      await openNew(server, withEngagement);
      await setRewardTitle("Кофе");
      await userEvent.click(screen.getByRole("switch", { name: "Guests invite friends" }));
      await userEvent.click(screen.getByRole("switch", { name: "Customer tiers" }));
      await userEvent.click(screen.getByRole("button", { name: "Save" }));
      await waitFor(() => expect(server.find("POST /entities/program")).toHaveLength(1));
      expect(server.find("POST /entities/program")[0]?.body).toMatchObject({
        referral: { counter: "stamps", referrerBonus: 1, friendBonus: 1, maxPer30Days: 5 },
        tiers: { basis: "visits", periodDays: 365, levels: [{ id: "level-1", threshold: 5, bonusPercent: 50, attrs: { public: { title: "Silver" } } }] },
      });
    });

    it("creates a Program without either when they are off", async () => {
      const server = programServer({ "POST /entities/program": () => created, "GET /entities/program/prg_9": () => ({ body: docsProgram({ id: "prg_9" }) }) });
      await openNew(server, withEngagement);
      await setRewardTitle("Кофе");
      await userEvent.click(screen.getByRole("button", { name: "Save" }));
      await waitFor(() => expect(server.find("POST /entities/program")).toHaveLength(1));
      const body = server.find("POST /entities/program")[0]?.body as Record<string, unknown>;
      expect(body).not.toHaveProperty("referral");
      expect(body).not.toHaveProperty("tiers");
    });

    it("saves edited blocks and null to turn them off", async () => {
      const server = engagedServer();
      renderApp({ route: "/programs/prg_1", session: withEngagement, server });
      await screen.findByRole("form", { name: "Program" });
      const cap = screen.getByLabelText("Bonuses per referrer in 30 days, at most");
      await userEvent.clear(cap);
      await userEvent.type(cap, "3");
      await userEvent.click(screen.getByRole("button", { name: "Save" }));
      await screen.findByText("Saved.");
      expect(server.find("PATCH /entities/program/prg_1")[0]?.body).toMatchObject({
        referral: { counter: "stamps", referrerBonus: 2, friendBonus: 1, maxPer30Days: 3 },
        tiers: engaged.tiers,
      });

      await userEvent.click(screen.getByRole("switch", { name: "Guests invite friends" }));
      await userEvent.click(screen.getByRole("switch", { name: "Customer tiers" }));
      await userEvent.click(screen.getByRole("button", { name: "Save" }));
      await waitFor(() => expect(server.find("PATCH /entities/program/prg_1")).toHaveLength(2));
      expect(server.find("PATCH /entities/program/prg_1")[1]?.body).toMatchObject({ referral: null, tiers: null });
    });

    it("blocks saving tiers whose thresholds do not grow", async () => {
      const server = engagedServer();
      renderApp({ route: "/programs/prg_1", session: withEngagement, server });
      await screen.findByRole("form", { name: "Program" });
      const threshold = within(screen.getByRole("group", { name: "Level 2" })).getByLabelText("Visits from");
      await userEvent.clear(threshold);
      await userEvent.type(threshold, "5");
      await userEvent.click(screen.getByRole("button", { name: "Save" }));
      expect(screen.getByText("Fix the errors in the form.")).toBeTruthy();
      expect(server.find("PATCH /entities/program/prg_1")).toHaveLength(0);
    });

    it.each([
      ["referral.friendBonus", () => screen.getByLabelText("Bonus to the friend")],
      ["tiers.levels.1.threshold", () => within(screen.getByRole("group", { name: "Level 2" })).getByLabelText("Visits from")],
      ["tiers.periodDays", () => screen.getByLabelText("Count over the last, days")],
    ])("marks the field the server refused (%s)", async (field, input) => {
      const refusing = programServer({
        "GET /entities/program/prg_1": () => ({ body: engaged }),
        "PATCH /entities/program/prg_1": () => ({ status: 400, body: errorBody("VALIDATION_FAILED", { field }) }),
      });
      renderApp({ route: "/programs/prg_1", session: withEngagement, server: refusing });
      await screen.findByRole("form", { name: "Program" });
      expect(input().getAttribute("aria-invalid")).not.toBe("true");
      await userEvent.click(screen.getByRole("button", { name: "Save" }));
      await waitFor(() => expect(input().getAttribute("aria-invalid")).toBe("true"));
    });
  });

  describe("happy hours and birthday", () => {
    const withBoth = sessionWithFeatures(["happyHours", "birthday"]);
    const happy = docsProgram({
      happyHours: { windows: [{ days: [1, 2, 3, 4, 5], from: "15:00", to: "17:00", bonusPercent: 100 }] },
      birthday: { windowDays: 7, counter: "stamps", amount: 2, greeting: true },
    });
    const happyServer = () =>
      programServer({
        "GET /entities/program/prg_1": () => ({ body: happy }),
        "PATCH /entities/program/prg_1": ({ body }) => ({ body: { ...happy, ...(body as object) } }),
      });

    it("keeps both read-only without the plan features and sends neither", async () => {
      const server = happyServer();
      renderApp({ route: "/programs/prg_1", session: ownerSession(), server });
      await screen.findByRole("form", { name: "Program" });
      expect(screen.getByText(/Happy hours work on the paid plan and in the Trial/)).toBeTruthy();
      expect(screen.getByText(/The birthday gift works on the paid plan and in the Trial/)).toBeTruthy();
      expect((screen.getByRole("switch", { name: "Bonus at chosen hours" }) as HTMLButtonElement).disabled).toBe(true);
      await userEvent.click(screen.getByRole("button", { name: "Save" }));
      await screen.findByText("Saved.");
      const body = server.find("PATCH /entities/program/prg_1")[0]?.body as Record<string, unknown>;
      expect(body).not.toHaveProperty("happyHours");
      expect(body).not.toHaveProperty("birthday");
    });

    it("saves both blocks and null to turn them off", async () => {
      const server = happyServer();
      renderApp({ route: "/programs/prg_1", session: withBoth, server });
      await screen.findByRole("form", { name: "Program" });
      await userEvent.click(screen.getByRole("button", { name: "Save" }));
      await screen.findByText("Saved.");
      expect(server.find("PATCH /entities/program/prg_1")[0]?.body).toMatchObject({ happyHours: happy.happyHours, birthday: happy.birthday });
      await userEvent.click(screen.getByRole("switch", { name: "Bonus at chosen hours" }));
      await userEvent.click(screen.getByRole("switch", { name: "Birthday gift" }));
      await userEvent.click(screen.getByRole("button", { name: "Save" }));
      await waitFor(() => expect(server.find("PATCH /entities/program/prg_1")).toHaveLength(2));
      expect(server.find("PATCH /entities/program/prg_1")[1]?.body).toMatchObject({ happyHours: null, birthday: null });
    });

    it.each([
      ["happyHours.windows.0.to", () => within(screen.getByRole("group", { name: "Window 1" })).getByLabelText("To")],
      ["birthday.amount", () => screen.getByLabelText("Gift amount")],
      ["birthday.text", () => screen.getByLabelText("Text for the guest and the cashier")],
      ["birthday.windowDays", () => screen.getByLabelText("Days before and after the birthday")],
    ])("marks the field the server refused (%s)", async (field, input) => {
      const refusing = programServer({
        "GET /entities/program/prg_1": () => ({ body: happy }),
        "PATCH /entities/program/prg_1": () => ({ status: 400, body: errorBody("VALIDATION_FAILED", { field }) }),
      });
      renderApp({ route: "/programs/prg_1", session: withBoth, server: refusing });
      await screen.findByRole("form", { name: "Program" });
      await userEvent.click(screen.getByRole("button", { name: "Save" }));
      await waitFor(() => expect(input().getAttribute("aria-invalid")).toBe("true"));
    });
  });

  it("previews the guest's card", async () => {
    await openNew(programServer());
    expect(within(screen.getByRole("region", { name: "What the guest sees" })).getAllByRole("img").length).toBeGreaterThan(0);
  });
});
