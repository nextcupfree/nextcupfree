import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { errorBody, fakeServer, renderWithProviders } from "../../test-utils.tsx";
import { InstallPanel } from "./InstallPanel.tsx";

function manifestHref(): string {
  return (document.getElementById("ncf-manifest") as HTMLLinkElement).getAttribute("href") ?? "";
}

describe("InstallPanel", () => {
  beforeEach(() => {
    document.head.insertAdjacentHTML("beforeend", '<link rel="manifest" id="ncf-manifest" href="/manifest.webmanifest">');
  });

  afterEach(() => {
    document.getElementById("ncf-manifest")?.remove();
  });

  it("shows the steps and points the manifest at the Install link", async () => {
    const server = fakeServer({
      "POST /guest/install-links": () => ({ body: { manifestUrl: "/api/v1/manifest/tok1", expiresAt: new Date(Date.now() + 600_000).toISOString() } }),
    });
    renderWithProviders(<InstallPanel />, { server });
    expect(screen.getByText("Add the app to your Home Screen")).toBeTruthy();
    expect(screen.getByText("Choose “Add to Home Screen” and tap “Add”.")).toBeTruthy();
    await waitFor(() => expect(manifestHref()).toBe("/api/v1/manifest/tok1"));
  });

  it("asks for a link branded with the business of the card", async () => {
    const server = fakeServer({
      "POST /guest/install-links": () => ({ body: { manifestUrl: "/api/v1/manifest/tok1", expiresAt: new Date(Date.now() + 600_000).toISOString() } }),
    });
    renderWithProviders(<InstallPanel businessId="bus_1" />, { server });
    await waitFor(() => expect(manifestHref()).toBe("/api/v1/manifest/tok1"));
    expect(server.find("POST /guest/install-links")[0]?.body).toEqual({ businessId: "bus_1" });
  });

  it("requests a new link when the current one expires", async () => {
    let n = 0;
    const server = fakeServer({
      "POST /guest/install-links": () => {
        n += 1;
        return { body: { manifestUrl: `/api/v1/manifest/tok${n}`, expiresAt: new Date(Date.now() + (n === 1 ? 30 : 600_000)).toISOString() } };
      },
    });
    renderWithProviders(<InstallPanel />, { server });
    await waitFor(() => expect(manifestHref()).toBe("/api/v1/manifest/tok2"));
  });

  it("keeps the static manifest and warns when Install links are not implemented", async () => {
    const server = fakeServer({ "POST /guest/install-links": () => ({ status: 501, body: errorBody("NOT_IMPLEMENTED") }) });
    renderWithProviders(<InstallPanel />, { server });
    expect(await screen.findByText(/the installed app will start with an empty card/)).toBeTruthy();
    expect(manifestHref()).toBe("/manifest.webmanifest");
  });
});
