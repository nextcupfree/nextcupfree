import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { createMemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AppProviders } from "../../app/App.tsx";
import { routes } from "../../app/router.tsx";
import { credentialJson, installCredentials, requestOptions, uninstallCredentials } from "../../test-webauthn.ts";
import { cashierSession, errorBody, fakeServer, ownerSession, renderApp } from "../../test-utils.tsx";

afterEach(uninstallCredentials);

describe("sign-in by email link", () => {
  it("sends a link and shows the same answer for any address", async () => {
    const server = fakeServer({ "POST /auth/email-link": () => ({ status: 202 }) });
    renderApp({ route: "/sign-in", server });
    await userEvent.type(await screen.findByLabelText("Email"), " anna@example.com ");
    await userEvent.click(screen.getByRole("button", { name: "Email me a sign-in link" }));
    expect(await screen.findByText(/If anna@example.com can be used/)).toBeTruthy();
    expect(server.find("POST /auth/email-link")[0]?.body).toEqual({ email: "anna@example.com" });
  });

  it("asks for an email before sending", async () => {
    const server = fakeServer();
    renderApp({ route: "/sign-in", server });
    await userEvent.click(await screen.findByRole("button", { name: "Email me a sign-in link" }));
    expect(screen.getByText("Enter an email.")).toBeTruthy();
    expect(server.find("POST /auth/email-link")).toHaveLength(0);
  });

  it("shows the wait time when rate limited", async () => {
    const server = fakeServer({ "POST /auth/email-link": () => ({ status: 429, body: errorBody("RATE_LIMITED", { retryAfterSeconds: 30 }) }) });
    renderApp({ route: "/sign-in", server });
    await userEvent.type(await screen.findByLabelText("Email"), "anna@example.com");
    await userEvent.click(screen.getByRole("button", { name: "Email me a sign-in link" }));
    expect(await screen.findByText("Too often. Try again in 30 s.")).toBeTruthy();
  });
});

describe("sign-in link from the email", () => {
  it("verifies the token once, strips it and opens the app", async () => {
    const server = fakeServer({ "POST /auth/email-link/verify": () => ({ body: cashierSession() }) });
    const router = createMemoryRouter(routes, { initialEntries: ["/sign-in?token=tok_0123456789abcdef"] });
    render(
      <StrictMode>
        <AppProviders client={server.client} locale="en">
          <RouterProvider router={router} />
        </AppProviders>
      </StrictMode>,
    );
    await waitFor(() => expect(router.state.location.pathname).toBe("/registers"));
    expect(router.state.location.search).toBe("");
    expect(server.find("POST /auth/email-link/verify")).toHaveLength(1);
    expect(server.find("POST /auth/email-link/verify")[0]?.body).toEqual({ token: "tok_0123456789abcdef" });
  });

  it.each(["UNAUTHENTICATED", "VALIDATION_FAILED"])("explains an expired or used link (%s)", async (code) => {
    const server = fakeServer({ "POST /auth/email-link/verify": () => ({ status: code === "UNAUTHENTICATED" ? 401 : 400, body: errorBody(code) }) });
    const { router } = renderApp({ route: `/sign-in?token=tok_expired_${code}`, server });
    expect(await screen.findByText("The link has expired or was already used. Request a new one.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Email me a sign-in link" })).toBeTruthy();
    expect(router.state.location.search).toBe("");
  });

  it("shows other errors as they are", async () => {
    const server = fakeServer({ "POST /auth/email-link/verify": () => ({ status: 429, body: errorBody("RATE_LIMITED", { retryAfterSeconds: 5 }) }) });
    renderApp({ route: "/sign-in?token=tok_rate_limited_1", server });
    expect(await screen.findByText("Too often. Try again in 5 s.")).toBeTruthy();
  });

  it("verifies a new link even when someone is already signed in", async () => {
    const server = fakeServer({ "POST /auth/email-link/verify": () => ({ body: ownerSession() }) });
    const { router } = renderApp({ route: "/sign-in?token=tok_switch_account", server, session: cashierSession() });
    await waitFor(() => expect(server.find("POST /auth/email-link/verify")).toHaveLength(1));
    await waitFor(() => expect(router.state.location.pathname).not.toBe("/sign-in"));
  });
});

describe("sign-in with a passkey", () => {
  it("signs in with the browser's passkey", async () => {
    const { get } = installCredentials();
    const server = fakeServer({
      "POST /auth/passkey/login/options": () => ({ body: { challengeId: "ch_1", options: requestOptions } }),
      "POST /auth/passkey/login/verify": () => ({ body: cashierSession() }),
    });
    const { router } = renderApp({ route: "/sign-in", server });
    await userEvent.click(await screen.findByRole("button", { name: "Sign in with a passkey" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/registers"));
    expect(get).toHaveBeenCalledTimes(1);
    expect(server.find("POST /auth/passkey/login/verify")[0]?.body).toEqual({ challengeId: "ch_1", credential: credentialJson });
  });

  it("stays quiet when the passkey sheet is closed", async () => {
    const { get } = installCredentials();
    get.mockRejectedValueOnce(new DOMException("closed", "NotAllowedError"));
    const server = fakeServer({ "POST /auth/passkey/login/options": () => ({ body: { challengeId: "ch_1", options: requestOptions } }) });
    renderApp({ route: "/sign-in", server });
    await userEvent.click(await screen.findByRole("button", { name: "Sign in with a passkey" }));
    await waitFor(() => expect(get).toHaveBeenCalled());
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText(/not available|not known/)).toBeNull();
  });

  it("shows passkeys as unavailable when the server does not implement them", async () => {
    installCredentials();
    const server = fakeServer({ "POST /auth/passkey/login/options": () => ({ status: 501, body: errorBody("NOT_IMPLEMENTED") }) });
    renderApp({ route: "/sign-in", server });
    await userEvent.click(await screen.findByRole("button", { name: "Sign in with a passkey" }));
    expect(await screen.findByText("Passkey sign-in is not available.")).toBeTruthy();
  });

  it("is hidden without WebAuthn", async () => {
    renderApp({ route: "/sign-in" });
    await screen.findByRole("heading", { name: "Staff sign-in" });
    expect(screen.queryByRole("button", { name: "Sign in with a passkey" })).toBeNull();
  });
});

describe("Business sign-up", () => {
  it("sends email, Business name and the UI language", async () => {
    const server = fakeServer({ "POST /auth/sign-up": () => ({ status: 202 }) });
    renderApp({ route: "/sign-up", server, locale: "ru" });
    await userEvent.type(await screen.findByLabelText("Название бизнеса"), "  Кофейня  ");
    await userEvent.type(screen.getByLabelText("Email владельца"), "owner@example.com");
    await userEvent.click(screen.getByRole("button", { name: "Зарегистрироваться" }));
    expect(await screen.findByText("Проверьте почту")).toBeTruthy();
    expect(server.find("POST /auth/sign-up")[0]?.body).toEqual({ email: "owner@example.com", businessName: "Кофейня", locale: "ru" });
  });

  it("blocks an empty form", async () => {
    const server = fakeServer();
    renderApp({ route: "/sign-up", server });
    await userEvent.click(await screen.findByRole("button", { name: "Sign up" }));
    expect(screen.getByText("Fill in this field.")).toBeTruthy();
    expect(screen.getByText("Enter an email.")).toBeTruthy();
    expect(server.find("POST /auth/sign-up")).toHaveLength(0);
  });
});

describe("invite acceptance", () => {
  it("sends the token from the link with email and name", async () => {
    const server = fakeServer({ "POST /auth/invite/accept": () => ({ status: 202 }) });
    renderApp({ route: "/invite/inv_0123456789abcdef", server });
    await userEvent.type(await screen.findByLabelText("Your name"), "Борис");
    await userEvent.type(screen.getByLabelText("Your email"), "boris@example.com");
    await userEvent.click(screen.getByRole("button", { name: "Accept the invite" }));
    expect(await screen.findByText("Check your email")).toBeTruthy();
    expect(server.find("POST /auth/invite/accept")[0]?.body).toEqual({ token: "inv_0123456789abcdef", email: "boris@example.com", displayName: "Борис" });
  });

  it("blocks a missing name", async () => {
    const server = fakeServer();
    renderApp({ route: "/invite/inv_0123456789abcdef", server });
    await userEvent.type(await screen.findByLabelText("Your email"), "boris@example.com");
    await act(async () => {
      await userEvent.click(screen.getByRole("button", { name: "Accept the invite" }));
    });
    expect(screen.getByText("Fill in this field.")).toBeTruthy();
    expect(server.find("POST /auth/invite/accept")).toHaveLength(0);
  });
});
