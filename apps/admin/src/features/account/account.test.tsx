import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { rememberedRegister, rememberRegister } from "../../shared/current-register.ts";
import { cashier, cashierSession, errorBody, fakeServer, owner, ownerSession, renderApp } from "../../test-utils.tsx";
import { credentialJson, creationOptions, installCredentials, uninstallCredentials } from "../../test-webauthn.ts";

afterEach(uninstallCredentials);

const options = () => ({ body: { challengeId: "ch_1", options: creationOptions } });

describe("AccountPage", () => {
  it("shows the Staff member and the Business", async () => {
    renderApp({ route: "/account", session: cashierSession() });
    expect(await screen.findByText("Борис")).toBeTruthy();
    expect(screen.getByText("Cashier · cashier@example.com")).toBeTruthy();
    expect(screen.getByText("Business: Кофейня A")).toBeTruthy();
  });

  it("adds a passkey with a device name", async () => {
    const { create } = installCredentials();
    const server = fakeServer({
      "POST /auth/passkey/register/options": options,
      "POST /auth/passkey/register/verify": () => ({ body: { id: "pk_1", name: "Tablet", createdAt: "2026-12-08T10:00:00Z" } }),
    });
    renderApp({ route: "/account", session: ownerSession(), server });
    await userEvent.type(await screen.findByLabelText("Device name"), "Tablet");
    await userEvent.click(screen.getByRole("button", { name: "Add a passkey" }));
    expect(await screen.findByText("Passkey added. Use it next time you sign in.")).toBeTruthy();
    expect(create).toHaveBeenCalledTimes(1);
    expect(server.find("POST /auth/passkey/register/verify")[0]?.body).toEqual({ challengeId: "ch_1", credential: credentialJson, name: "Tablet" });
  });

  it("says nothing when the passkey sheet is closed", async () => {
    const { create } = installCredentials();
    create.mockRejectedValueOnce(new DOMException("closed", "NotAllowedError"));
    const server = fakeServer({ "POST /auth/passkey/register/options": options });
    renderApp({ route: "/account", session: ownerSession(), server });
    await userEvent.click(await screen.findByRole("button", { name: "Add a passkey" }));
    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(screen.queryByText(/Passkey added|not available/)).toBeNull();
    expect(server.find("POST /auth/passkey/register/verify")).toHaveLength(0);
  });

  it("shows passkeys as unavailable on NOT_IMPLEMENTED", async () => {
    installCredentials();
    const server = fakeServer({ "POST /auth/passkey/register/options": () => ({ status: 501, body: errorBody("NOT_IMPLEMENTED") }) });
    renderApp({ route: "/account", session: ownerSession(), server });
    await userEvent.click(await screen.findByRole("button", { name: "Add a passkey" }));
    expect(await screen.findByText("Passkeys are not available yet.")).toBeTruthy();
  });

  it("signs out, forgets the Register and returns to sign-in", async () => {
    rememberRegister("reg_1");
    const server = fakeServer({ "POST /auth/logout": () => ({ status: 204 }) });
    const { router } = renderApp({ route: "/account", session: ownerSession(), server });
    await userEvent.click(await screen.findByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/sign-in"));
    expect(server.find("POST /auth/logout")).toHaveLength(1);
    expect(rememberedRegister()).toBeNull();
  });
});

describe("AccountPage language", () => {
  // The header has a language select too; these tests use the one of the page.
  const page = () => within(screen.getByRole("main"));

  it("switches the language and saves it as the Staff member's own locale", async () => {
    const server = fakeServer({ "PATCH /entities/staff/stf_cashier": () => ({ body: cashier({ locale: "de" }) }) });
    renderApp({ route: "/account", session: cashierSession(), server });
    await userEvent.selectOptions(await page().findByRole("combobox", { name: "Language" }), "Deutsch");
    await waitFor(() => expect(server.find("PATCH /entities/staff/stf_cashier")).toHaveLength(1));
    expect(server.find("PATCH /entities/staff/stf_cashier")[0]?.body).toEqual({ locale: "de" });
    expect((page().getByRole("combobox", { name: "Sprache" }) as HTMLSelectElement).value).toBe("de");
    expect(document.documentElement.lang).toBe("de");
    expect(localStorage.getItem("ncf.admin.locale")).toBe("de");
  });

  it("keeps the local choice when the server cannot be reached", async () => {
    const server = fakeServer({
      "PATCH /entities/staff/stf_owner": () => {
        throw new TypeError("Failed to fetch");
      },
    });
    renderApp({ route: "/account", session: ownerSession(), server });
    await userEvent.selectOptions(await page().findByRole("combobox", { name: "Language" }), "Қазақша");
    await waitFor(() => expect(server.find("PATCH /entities/staff/stf_owner")).toHaveLength(1));
    expect(server.find("PATCH /entities/staff/stf_owner")[0]?.body).toEqual({ locale: "kk" });
    expect((page().getByRole("combobox", { name: "Тіл" }) as HTMLSelectElement).value).toBe("kk");
    expect(localStorage.getItem("ncf.admin.locale")).toBe("kk");
  });

  it("does not patch when the language is already the Staff member's", async () => {
    const server = fakeServer({ "PATCH /entities/staff/stf_owner": () => ({ body: owner({ locale: "ru" }) }) });
    renderApp({ route: "/account", session: ownerSession({ locale: "en" }), server });
    expect(((await page().findByRole("combobox", { name: "Language" })) as HTMLSelectElement).value).toBe("en");
    expect(server.find("PATCH /entities/staff/stf_owner")).toHaveLength(0);
  });
});
