import type { Locale } from "@nextcupfree/ui";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { errorBody, fakeServer, ownerSession, renderWithProviders, sessionWithFeatures, type Handler } from "../../test-utils.tsx";
import { ExportButton } from "./ExportButton.tsx";

const saved: { name: string; text: string; type: string }[] = [];
vi.mock("../../shared/download.ts", () => ({
  saveTextFile: (name: string, text: string, type: string) => saved.push({ name, text, type }),
}));

const filters = [
  { field: "createdAt", op: "gte" as const, value: "-30d" },
  { field: "locationId", op: "eq" as const, value: "loc_1" },
];
const paid = sessionWithFeatures(["export"]);
const csv = (body: string) => new Response(body, { status: 200, headers: { "content-type": "text/csv; charset=utf-8" } });

function server(count = 2, extra: Record<string, Handler> = {}) {
  return fakeServer({
    "POST /query": () => ({ body: { columns: [{ name: "count", type: "number" }], rows: [[count]], truncated: false } }),
    "POST /export": () => csv("﻿id;customerId\r\nscn_1;cus_1\r\n"),
    ...extra,
  });
}

function renderButton(s = server(), { session = paid, locale = "en" as Locale } = {}) {
  return renderWithProviders(<ExportButton dataset="scans" filters={filters} timeZone="Europe/Moscow" />, { server: s, session, locale });
}

describe("ExportButton", () => {
  beforeEach(() => {
    saved.length = 0;
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-08T21:30:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("is locked without the export feature and sends nothing", async () => {
    const s = server();
    renderButton(s, { session: ownerSession() });
    const button = screen.getByRole("button", { name: /Export rows \(CSV\)/ });
    expect(button.textContent).toContain("🔒");
    expect(screen.getByText("Export is available on a paid plan")).toBeTruthy();
    expect(screen.getByRole("link", { name: "About the plan" }).getAttribute("href")).toBe("/plan");
    await userEvent.click(button);
    expect(s.find("POST /query")).toHaveLength(0);
    expect(s.find("POST /export")).toHaveLength(0);
  });

  it("counts the rows, then exports them as a CSV file", async () => {
    const s = server();
    renderButton(s);
    await userEvent.click(screen.getByRole("button", { name: "Export rows (CSV)" }));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(s.find("POST /query")[0]?.body).toEqual({ dataset: "scans", measures: ["count"], filters, timeZone: "Europe/Moscow" });
    expect(s.find("POST /export")[0]?.body).toEqual({ dataset: "scans", filters, format: "csv", delimiter: ",", timeZone: "Europe/Moscow" });
    expect(s.calls.map((c) => `${c.method} ${c.path}`).filter((k) => k !== "GET /meta")).toEqual(["POST /query", "POST /export"]);
    // the local date of the business, not UTC
    expect(saved[0]?.name).toBe("nextcupfree-scans-2026-12-09.csv");
    expect(saved[0]?.type).toBe("text/csv;charset=utf-8");
    expect(saved[0]?.text).toBe("﻿id;customerId\r\nscn_1;cus_1\r\n");
  });

  it("uses a semicolon for Russian spreadsheets", async () => {
    const s = server();
    renderButton(s, { locale: "ru" });
    await userEvent.click(screen.getByRole("button", { name: "Выгрузить строки (CSV)" }));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(s.find("POST /export")[0]?.body).toMatchObject({ delimiter: ";" });
  });

  // Spreadsheets split columns on "," only in English locales; elsewhere the comma is the decimal separator.
  it.each([
    ["en", ","],
    ["ru", ";"],
    ["kk", ";"],
    ["uz", ";"],
    ["de", ";"],
  ] as const)("uses the delimiter of %s spreadsheets: %s", async (locale, delimiter) => {
    const s = server();
    renderButton(s, { locale });
    await userEvent.click(screen.getByRole("button", { name: /CSV/ }));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(s.find("POST /export")[0]?.body).toMatchObject({ delimiter });
  });

  it("writes the BOM once", async () => {
    renderButton(server(2, { "POST /export": () => csv("﻿﻿id\r\n") }));
    await userEvent.click(screen.getByRole("button", { name: "Export rows (CSV)" }));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]?.text).toBe("﻿id\r\n");
  });

  it("asks before exporting only the first rows", async () => {
    const s = server(12500);
    renderButton(s);
    await userEvent.click(screen.getByRole("button", { name: "Export rows (CSV)" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/first 10,000 rows of 12,500/)).toBeTruthy();
    await userEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(s.find("POST /export")).toHaveLength(0);
    expect(saved).toHaveLength(0);

    await userEvent.click(screen.getByRole("button", { name: "Export rows (CSV)" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Export" }));
    await waitFor(() => expect(saved).toHaveLength(1));
  });

  it("shows the lock when the server refuses the feature", async () => {
    renderButton(server(2, { "POST /export": () => ({ status: 403, body: errorBody("FEATURE_NOT_IN_PLAN", { feature: "export" }) }) }));
    await userEvent.click(screen.getByRole("button", { name: "Export rows (CSV)" }));
    expect(await screen.findByText("Export is available on a paid plan")).toBeTruthy();
    expect(saved).toHaveLength(0);
  });

  it("offers a retry after other errors", async () => {
    let failures = 1;
    const s = server(2, { "POST /export": () => (failures-- > 0 ? { status: 500, body: errorBody("INTERNAL") } : csv("﻿id\r\n")) });
    renderButton(s);
    await userEvent.click(screen.getByRole("button", { name: "Export rows (CSV)" }));
    await userEvent.click(await screen.findByRole("button", { name: "Retry" }));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(s.find("POST /export")).toHaveLength(2);
  });
});
