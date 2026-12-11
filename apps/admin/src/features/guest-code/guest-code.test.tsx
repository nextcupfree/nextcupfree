import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { cashierSession, customerEntity, docsProgram, errorBody, fakeServer, location, register, renderApp, type Handler } from "../../test-utils.tsx";

vi.mock("@nextcupfree/ui", async (importOriginal) => {
  const ui = await importOriginal<typeof import("@nextcupfree/ui")>();
  /** Camera stand-in: buttons emit a decoded text or a camera error. */
  function QrScanner({ onResult, onError, paused }: { onResult: (text: string) => void; onError?: (kind: "no-camera") => void; paused?: boolean }) {
    return (
      <div>
        <button disabled={paused} onClick={() => onResult(" GC-42 ")}>
          fake scan
        </button>
        <button onClick={() => onError?.("no-camera")}>fake camera error</button>
      </div>
    );
  }
  return { ...ui, QrScanner };
});

function lookupServer(lookup: Handler) {
  return fakeServer({
    "GET /entities/register/reg_1": () => ({ body: register() }),
    "GET /entities/location/loc_1": () => ({ body: location() }),
    "GET /entities/program": () => ({ body: { items: [docsProgram()] } }),
    "GET /registers/reg_1/scans": () => ({ body: { items: [] } }),
    "POST /registers/reg_1/lookup": lookup,
  });
}

async function openLookup(server: ReturnType<typeof lookupServer>) {
  const view = renderApp({ route: "/registers/reg_1", session: cashierSession(), server });
  await userEvent.click(await screen.findByRole("button", { name: "Guest code" }));
  return view;
}

const found: Handler = () => ({ body: customerEntity({ id: "cus_7", marker: "🐙 07" }) });

describe("Guest code lookup", () => {
  it("finds the Customer by a code typed by hand and opens the panel", async () => {
    const server = lookupServer(found);
    const { router } = await openLookup(server);
    await userEvent.type(screen.getByLabelText("Or enter the code by hand"), " gc-42 ");
    await userEvent.click(screen.getByRole("button", { name: "Find" }));
    expect(await screen.findByRole("region", { name: "Customer 🐙 07" })).toBeTruthy();
    expect(server.find("POST /registers/reg_1/lookup")[0]?.body).toEqual({ guestCode: "gc-42" });
    expect(router.state.location.search).toBe("?customer=cus_7");
    expect(screen.queryByRole("region", { name: "Find a customer by Guest code" })).toBeNull();
  });

  it("looks up a scanned code exactly once", async () => {
    const server = lookupServer(found);
    await openLookup(server);
    await userEvent.click(screen.getByRole("button", { name: "fake scan" }));
    await screen.findByRole("region", { name: "Customer 🐙 07" });
    expect(server.find("POST /registers/reg_1/lookup")).toHaveLength(1);
    expect(server.find("POST /registers/reg_1/lookup")[0]?.body).toEqual({ guestCode: "GC-42" });
  });

  it.each([
    [404, "NOT_FOUND"],
    [400, "VALIDATION_FAILED"],
  ])("explains an unknown or expired code (%s)", async (status, code) => {
    await openLookup(lookupServer(() => ({ status, body: errorBody(code) })));
    await userEvent.click(screen.getByRole("button", { name: "fake scan" }));
    expect(await screen.findByText("Code not found or expired — ask the guest to refresh it.")).toBeTruthy();
  });

  it("sends a Wallet Pass code as is and says the Wallet card works too", async () => {
    const server = lookupServer(found);
    await openLookup(server);
    expect(screen.getByText(/QR code on the guest's card in Apple Wallet or Google Wallet works too/)).toBeTruthy();
    await userEvent.type(screen.getByLabelText("Or enter the code by hand"), "0123456789ABCDEFGHJKMNPQRS");
    await userEvent.click(screen.getByRole("button", { name: "Find" }));
    await screen.findByRole("region", { name: "Customer 🐙 07" });
    expect(server.find("POST /registers/reg_1/lookup")[0]?.body).toEqual({ guestCode: "0123456789ABCDEFGHJKMNPQRS" });
  });

  it("asks for a code before looking up", async () => {
    const server = lookupServer(found);
    await openLookup(server);
    await userEvent.click(screen.getByRole("button", { name: "Find" }));
    expect(screen.getByText("Enter the code.")).toBeTruthy();
    expect(server.find("POST /registers/reg_1/lookup")).toHaveLength(0);
  });

  it("falls back to manual entry when the camera fails", async () => {
    await openLookup(lookupServer(found));
    await userEvent.click(screen.getByRole("button", { name: "fake camera error" }));
    expect(screen.getByText("The camera is not available — enter the code by hand.")).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("Or enter the code by hand")));
  });
});
