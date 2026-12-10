import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { leaveTo } from "../../shared/leave.ts";
import { card, errorBody, fakeServer, meta, renderApp } from "../../test-utils.tsx";
import { RecoverySection } from "./RecoverySection.tsx";

function installCredentials(credential: unknown) {
  vi.stubGlobal("PublicKeyCredential", function PublicKeyCredential() {});
  const create = vi.fn(async () => credential);
  const get = vi.fn(async () => credential);
  Object.defineProperty(navigator, "credentials", { value: { create, get }, configurable: true });
  return { create, get };
}

const credentialJson = { id: "cred", rawId: "AQ", type: "public-key", response: {}, clientExtensionResults: {} };
const fakeCredential = { toJSON: () => credentialJson };
const creationOptions = { challenge: "AQID", rp: { name: "n" }, user: { id: "AQ", name: "g", displayName: "g" }, pubKeyCredParams: [] };

function renderSection(server: ReturnType<typeof fakeServer>) {
  return renderApp({ route: "/s", server, routes: [{ path: "/s", element: <RecoverySection /> }] });
}

vi.mock("../../shared/leave.ts", () => ({ leaveTo: vi.fn() }));

afterEach(() => {
  vi.mocked(leaveTo).mockClear();
  vi.unstubAllGlobals();
  delete (navigator as { credentials?: unknown }).credentials;
});

describe("RecoverySection", () => {
  it("lists linked methods and saves a passkey", async () => {
    const { create } = installCredentials(fakeCredential);
    let passkeys = 0;
    const server = fakeServer({
      "GET /guest/recovery": () => ({ body: { passkeys: Array.from({ length: passkeys }, (_, i) => ({ id: `pk_${i}`, createdAt: "2026-12-01T10:00:00Z" })), social: [] } }),
      "POST /guest/recovery/passkey/register/options": () => ({ body: { challengeId: "chl_1", options: creationOptions } }),
      "POST /guest/recovery/passkey/register/verify": () => {
        passkeys += 1;
        return { body: { id: "pk_0", createdAt: "2026-12-08T10:00:00Z" } };
      },
    });
    renderSection(server);
    expect(await screen.findByText("No recovery method is linked.")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Save with a passkey" }));
    expect(await screen.findByText("Passkey saved.")).toBeTruthy();
    expect(create).toHaveBeenCalledTimes(1);
    expect(server.find("POST /guest/recovery/passkey/register/verify")[0]?.body).toEqual({ challengeId: "chl_1", credential: credentialJson });
    expect(await screen.findByText("Passkeys: 1")).toBeTruthy();
  });

  it("stays quiet when the guest closes the passkey sheet", async () => {
    installCredentials(null);
    (navigator.credentials.create as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new DOMException("closed", "NotAllowedError"));
    const server = fakeServer({
      "GET /guest/recovery": () => ({ body: { passkeys: [], social: [] } }),
      "POST /guest/recovery/passkey/register/options": () => ({ body: { challengeId: "chl_1", options: creationOptions } }),
    });
    renderSection(server);
    await userEvent.click(await screen.findByRole("button", { name: "Save with a passkey" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Save with a passkey" })).toBeTruthy());
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("links an email and confirms it was sent", async () => {
    const server = fakeServer({
      "GET /guest/recovery": () => ({ body: { passkeys: [], social: [] } }),
      "POST /guest/recovery/email": () => ({ status: 202 }),
    });
    renderSection(server);
    const [linkField] = await screen.findAllByLabelText("Email");
    await userEvent.type(linkField as HTMLElement, " guest@example.com ");
    await userEvent.click(screen.getByRole("button", { name: "Link email" }));
    expect(await screen.findByText("Check your inbox: the link is valid for 15 minutes.")).toBeTruthy();
    expect(server.find("POST /guest/recovery/email")[0]?.body).toEqual({ email: "guest@example.com" });
  });

  it("lists linked accounts, unlinks one and offers the others", async () => {
    let social = [{ provider: "yandex", linkedAt: "2026-12-01T10:00:00Z" }];
    const server = fakeServer({
      "GET /meta": () => ({ body: { ...meta, socialProviders: ["telegram", "yandex", "vk"] } }),
      "GET /guest/recovery": () => ({ body: { passkeys: [], social } }),
      "DELETE /guest/recovery/social/yandex": () => {
        social = [];
        return { status: 204 };
      },
      "POST /guest/recovery/social/vk/start": () => ({ body: { authorizeUrl: "https://id.vk.com/authorize?x=1", expiresAt: "2026-12-10T10:10:00Z" } }),
    });
    renderSection(server);
    expect(await screen.findByText("Account linked: Yandex ID")).toBeTruthy();
    const link = await screen.findByRole("group", { name: "Link an account" });
    expect([...link.querySelectorAll(".ncf-social__name")].map((n) => n.textContent)).toEqual(["Telegram", "VK ID"]);
    await userEvent.click(screen.getByRole("button", { name: "Unlink" }));
    await waitFor(() => expect(screen.queryByText("Account linked: Yandex ID")).toBeNull());
    expect(server.find("DELETE /guest/recovery/social/yandex")).toHaveLength(1);

    const restore = screen.getByRole("group", { name: "Restore cards with" });
    await userEvent.click([...restore.querySelectorAll("button")].find((b) => b.textContent?.includes("VK ID")) as HTMLElement);
    await waitFor(() => expect(leaveTo).toHaveBeenCalledWith("https://id.vk.com/authorize?x=1"));
    expect(server.find("POST /guest/recovery/social/vk/start")[0]?.body).toEqual({ returnTo: "/" });
  });

  it("offers only restoring on a device without a guest", async () => {
    const server = fakeServer({ "GET /guest/recovery": () => ({ status: 401, body: errorBody("UNAUTHENTICATED") }) });
    renderSection(server);
    expect(await screen.findByText("Restore my cards")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Link email" })).toBeNull();
    expect(screen.getByRole("button", { name: "Send link" })).toBeTruthy();
  });

  it("restores cards with a passkey", async () => {
    installCredentials(fakeCredential);
    const server = fakeServer({
      "GET /guest/recovery": () => ({ status: 401, body: errorBody("UNAUTHENTICATED") }),
      "POST /guest/recovery/passkey/login/options": () => ({ body: { challengeId: "chl_2", options: { challenge: "AQ" } } }),
      "POST /guest/recovery/passkey/login/verify": () => ({ body: { cards: [card()] } }),
      "GET /guest/cards": () => ({ body: { cards: [card()] } }),
    });
    const { router } = renderApp({ route: "/recovery-test", server, routes: [{ path: "/recovery-test", element: <RecoverySection /> }, { path: "/", element: <p>home</p> }] });
    await userEvent.click(await screen.findByRole("button", { name: "Restore with a passkey" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(server.find("POST /guest/recovery/passkey/login/verify")[0]?.body).toEqual({ challengeId: "chl_2", credential: credentialJson });
  });

  it("explains that recovery is not implemented", async () => {
    const server = fakeServer({ "GET /guest/recovery": () => ({ status: 501, body: errorBody("NOT_IMPLEMENTED") }) });
    renderSection(server);
    expect(await screen.findByText("Card recovery is not available yet.")).toBeTruthy();
  });
});

describe("RecoverPage", () => {
  it("verifies the email token once and removes it from the URL", async () => {
    const server = fakeServer({
      "POST /guest/recovery/email/verify": () => ({ body: { cards: [card()] } }),
      "GET /guest/cards": () => ({ body: { cards: [card()] } }),
    });
    const { router } = renderApp({ route: "/recover?token=tok1", server });
    expect(await screen.findByText("Your cards are restored.")).toBeTruthy();
    expect(server.find("POST /guest/recovery/email/verify")).toHaveLength(1);
    expect(server.find("POST /guest/recovery/email/verify")[0]?.body).toEqual({ token: "tok1" });
    expect(router.state.location.search).toBe("");
  });

  it("explains an expired link", async () => {
    const server = fakeServer({ "POST /guest/recovery/email/verify": () => ({ status: 401, body: errorBody("UNAUTHENTICATED") }) });
    renderApp({ route: "/recover?token=old", server });
    expect(await screen.findByText("The link has expired or was already used. Request a new one.")).toBeTruthy();
  });

  it("explains a link without a token", async () => {
    renderApp({ route: "/recover" });
    expect(await screen.findByText("The link has no recovery code.")).toBeTruthy();
  });
});
