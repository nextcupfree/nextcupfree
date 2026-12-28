import { afterEach, describe, expect, it } from "vitest";
import { type Running, start } from "../server.ts";
import { loadConfig } from "../platform/config.ts";
import { emailLink } from "./emails-panel.ts";

const config = { adminAppUrl: "http://localhost:5174", guestAppUrl: "http://localhost:5173" };

describe("emailLink", () => {
  it("opens the admin sign-in page for staff emails", () => {
    for (const kind of ["sign-in", "sign-up", "invite"] as const)
      expect(emailLink({ kind, token: "t0k" }, config)).toBe("http://localhost:5174/sign-in?token=t0k");
  });

  it("opens the unread low ratings without a token", () => {
    expect(emailLink({ kind: "low-rating" }, config)).toBe("http://localhost:5174/feedback?rating=low&status=unread");
  });

  it("opens the guest recovery page for guest recovery emails", () => {
    expect(emailLink({ kind: "guest-recovery", token: "a b" }, config)).toBe("http://localhost:5173/recover?token=a+b");
  });
});

describe("GET /_dev/emails", () => {
  let running: Running | undefined;
  afterEach(async () => {
    await running?.close();
    running = undefined;
  });

  it("lists a sign-up email with its admin link", async () => {
    running = await start(loadConfig({ PORT: "0" }));
    const signUp = await fetch(`${running.url}/api/v1/auth/sign-up`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:5174" },
      body: JSON.stringify({ email: "owner@example.com", businessName: "Кофейня", locale: "de" }),
    });
    expect(signUp.status).toBe(202);
    const [email] = running.app.store.emails;
    const html = await (await fetch(`${running.url}/_dev/emails`)).text();
    expect(html).toContain("owner@example.com");
    expect(html).toContain(`<td lang="de">Bestätigen Sie Ihre Registrierung</td><td>de</td>`);
    expect(html).toContain(`href="http://localhost:5174/sign-in?token=${email?.token}"`);
  });

  it("is absent without test support", async () => {
    running = await start(loadConfig({ PORT: "0", MOCK_TEST_SUPPORT: "0" }));
    expect((await fetch(`${running.url}/_dev/emails`)).status).toBe(404);
  });
});
