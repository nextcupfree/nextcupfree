import { screen, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { createMemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AppProviders } from "../../app/App.tsx";
import { business, customer, docsProgram, errorBody, fakeServer, renderApp } from "../../test-utils.tsx";
import { ScanPage } from "./ScanPage.tsx";

const scanResult = { scan: { id: "scn_1" }, business, customer: customer({ balances: { prg_1: { stamps: 1 } } }), programs: [docsProgram] };

function Card() {
  return <h1>card page</h1>;
}

const routes = [
  { path: "/q/:registerCode", element: <ScanPage /> },
  { path: "/cards/:businessId", element: <Card /> },
];

describe("ScanPage", () => {
  it("scans once (also under StrictMode) and replaces itself with the card", async () => {
    const server = fakeServer({ "POST /guest/scan": () => ({ body: scanResult }) });
    const router = createMemoryRouter(routes, { initialEntries: ["/", "/q/ABCD2345"], initialIndex: 1 });
    render(
      <StrictMode>
        <AppProviders client={server.client} locale="en">
          <RouterProvider router={router} />
        </AppProviders>
      </StrictMode>,
    );
    expect(await screen.findByRole("heading", { name: "card page" })).toBeTruthy();
    expect(router.state.location.pathname).toBe("/cards/bus_1");
    expect(router.state.location.state).toEqual({ justScanned: true });
    expect(router.state.historyAction).toBe("REPLACE");
    expect(server.find("POST /guest/scan")).toHaveLength(1);
    expect(server.find("POST /guest/scan")[0]?.body).toEqual({ registerCode: "ABCD2345" });
  });

  it("loads the full cards after a scan on a fresh start, so the card keeps its birthday", async () => {
    const birthday = { month: 3, day: 16, setAt: "2027-01-10T09:00:00Z", changeableAt: "2028-01-10T09:00:00Z" };
    const program = { ...docsProgram, birthday: { windowDays: 7, counter: "stamps", amount: 2 } };
    const server = fakeServer({
      "POST /guest/scan": () => ({ body: { ...scanResult, programs: [program] } }),
      "GET /guest/cards": () => ({ body: { cards: [{ business, customer: scanResult.customer, programs: [program], marketingConsent: true, birthday }] } }),
    });
    renderApp({ route: "/q/ABCD2345", server });
    // The button says «My details» only when the card has a name or a birthday.
    expect(await screen.findByRole("button", { name: "My details" })).toBeTruthy();
    expect(server.find("GET /guest/cards")).toHaveLength(1);
  });

  it("explains an inactive register code", async () => {
    const server = fakeServer({ "POST /guest/scan": () => ({ status: 404, body: errorBody("NOT_FOUND") }) });
    renderApp({ route: "/q/NOPE", server, routes });
    expect(await screen.findByText("This QR code is not active. Please ask the cashier to check it.")).toBeTruthy();
  });

  it("offers a retry for network failures", async () => {
    let calls = 0;
    const server = fakeServer({
      "POST /guest/scan": () => {
        calls += 1;
        return calls === 1 ? { status: 500, body: errorBody("INTERNAL") } : { body: scanResult };
      },
    });
    renderApp({ route: "/q/ABCD2345", server, routes });
    (await screen.findByRole("button", { name: "Retry" })).click();
    await waitFor(() => expect(screen.getByRole("heading", { name: "card page" })).toBeTruthy());
  });
});
