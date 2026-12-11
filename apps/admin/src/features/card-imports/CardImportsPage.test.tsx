import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cashierSession, docsProgram, errorBody, fakeServer, ownerSession, renderApp, type Handler } from "../../test-utils.tsx";

const saved: { name: string; text: string; type: string }[] = [];
vi.mock("../../shared/download.ts", () => ({
  saveTextFile: (name: string, text: string, type: string) => saved.push({ name, text, type }),
}));

const expiresAt = "2027-03-09T10:00:00Z";
const createdAt = "2026-12-09T10:00:00Z";

type Row = { label?: string; amount: number };
const link = (id: string, row: Row, extra: Record<string, unknown> = {}) => ({
  id,
  programId: "prg_1",
  counter: "stamps",
  amount: row.amount,
  ...(row.label ? { label: row.label } : {}),
  status: "waiting",
  expiresAt,
  createdAt,
  claimUrl: `https://app.example/claim?token=${id}`,
  ...extra,
});

const csvFile = (text: string, name = "cards.csv") => new File([text], name, { type: "text/csv" });

function server(extra: Record<string, Handler> = {}) {
  return fakeServer({
    "GET /entities/program": () => ({ body: { items: [docsProgram(), docsProgram({ id: "prg_off", active: false })] } }),
    "POST /commands/cardImport.create": (call) => {
      const rows = (call.body as { rows: Row[] }).rows;
      return { body: { cardImports: rows.map((row, i) => link(`cim_${i + 1}`, row)) } };
    },
    ...extra,
  });
}

async function open(s = server()) {
  const view = renderApp({ route: "/card-imports", session: ownerSession(), server: s });
  await screen.findByRole("heading", { name: "Card imports" });
  await screen.findByLabelText("CSV file");
  return view;
}

const upload = (text: string) => userEvent.upload(screen.getByLabelText("CSV file"), csvFile(text));

beforeEach(() => {
  saved.length = 0;
});

describe("CardImportsPage upload", () => {
  it("previews the rows and sends them to the active Program", async () => {
    const s = server();
    await open(s);
    expect(screen.queryByLabelText("Counter")).toBeNull();
    await upload("﻿label;amount\r\nКарта 101;4\r\nАнна;2\r\n");
    const preview = await screen.findByRole("table", { name: "Preview" });
    expect(within(preview).getAllByRole("row")).toHaveLength(3);
    expect(within(preview).getByText("Карта 101")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Import 2 cards" }));
    expect(await screen.findByText(/Links are shown only now/)).toBeTruthy();
    const call = s.find("POST /commands/cardImport.create")[0];
    expect(call?.body).toEqual({ programId: "prg_1", counter: "stamps", rows: [{ label: "Карта 101", amount: 4 }, { label: "Анна", amount: 2 }] });
    expect(call?.headers.get("idempotency-key")).toBeTruthy();

    await userEvent.click(screen.getByRole("button", { name: "Download the file with links" }));
    expect(saved[0]?.name).toMatch(/\.csv$/);
    expect(saved[0]?.text).toBe(
      "﻿label;amount;link;expiresAt\r\n" +
        `Карта 101;4;https://app.example/claim?token=cim_1;${expiresAt}\r\n` +
        `Анна;2;https://app.example/claim?token=cim_2;${expiresAt}\r\n`,
    );
  });

  it("marks wrong rows and keeps the button off", async () => {
    const s = server();
    await open(s);
    await upload("label;amount\nКарта 101;4\nАнна;2\nКарта 103;abc\nКарта 104;7\n");
    const preview = await screen.findByRole("table", { name: "Preview" });
    expect(within(preview).getByText("Not a whole number")).toBeTruthy();
    expect(within(preview).getByText("From 1 to 6")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Import 4 cards" }) as HTMLButtonElement).disabled).toBe(true);
    expect(s.find("POST /commands/cardImport.create")).toHaveLength(0);
  });

  it("explains a file with extra columns", async () => {
    await open();
    await upload("Карта;1;лишнее\n");
    expect(await screen.findByText("Line 1 has extra columns: the file needs label and amount.")).toBeTruthy();
  });

  it("asks to split a file over 1000 rows", async () => {
    await open();
    await upload(Array.from({ length: 1001 }, (_, i) => `Карта ${i};1`).join("\n"));
    expect(await screen.findByText(/Split the file: at most 1000 rows/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Import 1,001 cards" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("reuses the key when retrying after a network failure", async () => {
    let calls = 0;
    const s = server({
      "POST /commands/cardImport.create": (call) => {
        calls++;
        if (calls === 1) return { status: 500, body: errorBody("INTERNAL") };
        const rows = (call.body as { rows: Row[] }).rows;
        return { body: { cardImports: rows.map((row, i) => link(`cim_${i + 1}`, row)) } };
      },
    });
    await open(s);
    await upload("Карта 1;1\n");
    await userEvent.click(await screen.findByRole("button", { name: "Import 1 card" }));
    await userEvent.click(await screen.findByRole("button", { name: "Retry" }));
    await screen.findByText(/Links are shown only now/);
    const keys = s.find("POST /commands/cardImport.create").map((c) => c.headers.get("idempotency-key"));
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
  });

  it("marks the row the server refuses", async () => {
    const s = server({
      "POST /commands/cardImport.create": () => ({ status: 400, body: errorBody("VALIDATION_FAILED", { field: "rows.1.amount", limit: 3 }) }),
    });
    await open(s);
    await upload("Карта 1;1\nКарта 2;5\n");
    await userEvent.click(await screen.findByRole("button", { name: "Import 2 cards" }));
    const preview = screen.getByRole("table", { name: "Preview" });
    expect(await within(preview).findByText("From 1 to 3")).toBeTruthy();
  });

  it("explains the quota", async () => {
    const q = server({ "POST /commands/cardImport.create": () => ({ status: 422, body: errorBody("QUOTA_EXCEEDED", { quota: "cardImports.max", limit: 10000 }) }) });
    await open(q);
    await upload("Карта 1;1\n");
    await userEvent.click(await screen.findByRole("button", { name: "Import 1 card" }));
    expect(await screen.findByText(/At most 10,000 cards can wait/)).toBeTruthy();
  });

  it("asks for the counter when the Program has several", async () => {
    const two = docsProgram({ counters: { stamps: {}, points: { carryOver: true } } as never });
    const s = server({ "GET /entities/program": () => ({ body: { items: [two] } }) });
    await open(s);
    const select = screen.getByLabelText("Counter") as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.textContent)).toEqual(["Stamps", "Points"]);
    await userEvent.selectOptions(select, "points");
    await upload("Карта 1;500\n");
    await userEvent.click(await screen.findByRole("button", { name: "Import 1 card" }));
    await screen.findByText(/Links are shown only now/);
    expect(s.find("POST /commands/cardImport.create")[0]?.body).toMatchObject({ counter: "points", rows: [{ label: "Карта 1", amount: 500 }] });
  });

  it("downloads a sample file", async () => {
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Download a sample" }));
    expect(saved[0]?.text.startsWith("﻿label;amount\r\n")).toBe(true);
  });
});

describe("CardImportsPage list", () => {
  const items = [
    link("cim_1", { label: "Карта 101", amount: 4 }, { status: "claimed", claimUrl: undefined, claimedAt: createdAt, customerId: "cus_1" }),
    link("cim_2", { label: "Анна", amount: 2 }, { claimUrl: undefined }),
  ];

  it("lists newest first with filters on the server", async () => {
    const s = server({ "GET /entities/card-import": () => ({ body: { items } }) });
    await open(s);
    const list = await screen.findByRole("table", { name: "Card imports" });
    const rows = within(list).getAllByRole("row").slice(1);
    expect(rows[0]?.textContent).toContain("Анна");
    expect(rows[1]?.textContent).toContain("Claimed");
    await userEvent.selectOptions(screen.getByLabelText("Status"), "waiting");
    await userEvent.type(screen.getByLabelText("Search by label"), "Ан");
    await waitFor(() => {
      const last = s.find("GET /entities/card-import").at(-1);
      expect(decodeURIComponent(last?.search ?? "")).toContain('{"field":"status","op":"eq","value":"waiting"}');
      expect(decodeURIComponent(last?.search ?? "")).toContain('{"field":"label","op":"contains","value":"Ан"}');
    });
  });

  it("says honestly which rows are shown past 1000", async () => {
    const page = (cursor: string | null) => {
      const start = cursor ? Number(cursor) : 0;
      const rows = Array.from({ length: 200 }, (_, i) => link(`cim_${start + i}`, { label: `Карта ${start + i}`, amount: 1 }, { claimUrl: undefined }));
      return { items: rows, nextCursor: String(start + 200) };
    };
    const s = server({ "GET /entities/card-import": (call) => ({ body: page(new URLSearchParams(call.search).get("cursor")) }) });
    await open(s);
    expect(await screen.findByText("The first 1000 uploaded are shown. Narrow the search or the status.")).toBeTruthy();
  });

  it("searches once the Owner stops typing", async () => {
    const s = server({ "GET /entities/card-import": () => ({ body: { items } }) });
    await open(s);
    await screen.findByRole("table", { name: "Card imports" });
    const before = s.find("GET /entities/card-import").length;
    await userEvent.type(screen.getByLabelText("Search by label"), "Карта");
    await waitFor(() => expect(decodeURIComponent(s.find("GET /entities/card-import").at(-1)?.search ?? "")).toContain('"value":"Карта"'));
    expect(s.find("GET /entities/card-import").length - before).toBe(1);
  });

  it("issues a new link with a QR code", async () => {
    const s = server({
      "GET /entities/card-import": () => ({ body: { items } }),
      "POST /commands/cardImport.link": () => ({ body: link("cim_2", { label: "Анна", amount: 2 }, { claimUrl: "https://app.example/claim?token=new" }) }),
    });
    await open(s);
    const list = await screen.findByRole("table", { name: "Card imports" });
    expect(within(list).getAllByRole("button", { name: "New link" })).toHaveLength(1);
    await userEvent.click(within(list).getByRole("button", { name: "New link" }));
    const dialog = await screen.findByRole("dialog", { name: "New link: Анна" });
    expect((within(dialog).getByLabelText("Link") as HTMLInputElement).value).toBe("https://app.example/claim?token=new");
    expect(within(dialog).getByRole("img", { name: "QR code of the link" })).toBeTruthy();
    expect(s.find("POST /commands/cardImport.link")[0]?.body).toEqual({ cardImportId: "cim_2" });
  });

  it("deletes after confirmation", async () => {
    const s = server({ "GET /entities/card-import": () => ({ body: { items } }), "DELETE /entities/card-import/cim_2": () => ({ status: 204 }) });
    await open(s);
    const list = await screen.findByRole("table", { name: "Card imports" });
    await userEvent.click(within(list).getAllByRole("button", { name: "Delete" })[0] as HTMLElement);
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(s.find("DELETE /entities/card-import/cim_2")).toHaveLength(1));
  });

  it("is for the Owner only", async () => {
    const { router } = renderApp({ route: "/card-imports", session: cashierSession(), server: server() });
    await waitFor(() => expect(router.state.location.pathname).toBe("/registers"));
  });
});
