import { LanguageSwitcher } from "@nextcupfree/ui";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { AccountPage } from "../features/account/AccountPage.tsx";
import { fakeServer, ownerSession, type FakeServer } from "../test-utils.tsx";
import type { Session } from "../shared/types.ts";
import { AppProviders } from "./App.tsx";
import { localeStorageKey } from "./locale.ts";

// Without a fixed `locale`, as in the app: the device choice, else the browser, else the Staff locale.
function renderAccount(session: Session, server: FakeServer = fakeServer()) {
  render(
    <AppProviders client={server.client} session={session}>
      <MemoryRouter>
        <AccountPage />
      </MemoryRouter>
    </AppProviders>,
  );
  return server;
}

const select = () => screen.getByRole("combobox") as HTMLSelectElement;

describe("StaffLocale", () => {
  it("adopts the Staff member's language when the device has no choice", async () => {
    const server = renderAccount(ownerSession({ locale: "kk" }));
    await waitFor(() => expect(select().value).toBe("kk"));
    expect(screen.getByRole("combobox", { name: "Тіл" })).toBeTruthy();
    expect(localStorage.getItem(localeStorageKey)).toBeNull();
    expect(server.find("PATCH /entities/staff/stf_owner")).toHaveLength(0);
  });

  it("keeps the device choice over the Staff member's language", async () => {
    localStorage.setItem(localeStorageKey, "de");
    renderAccount(ownerSession({ locale: "kk" }));
    expect(await screen.findByRole("combobox", { name: "Sprache" })).toBeTruthy();
    expect(select().value).toBe("de");
  });

  it("does not save a choice made while signed out", async () => {
    const server = fakeServer();
    render(
      <AppProviders client={server.client} session={null}>
        <LanguageSwitcher />
      </AppProviders>,
    );
    await userEvent.selectOptions(select(), "uz");
    expect(select().value).toBe("uz");
    expect(localStorage.getItem(localeStorageKey)).toBe("uz");
    expect(server.calls.filter((call) => call.method === "PATCH")).toHaveLength(0);
  });
});

