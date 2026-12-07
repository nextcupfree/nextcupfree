// Composition root: protocol client, router and providers.
import { createClient } from "@nextcupfree/sdk";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/App.tsx";
import { registerServiceWorker } from "./app/registerServiceWorker.ts";
import { createAppRouter } from "./app/router.tsx";

const root = document.getElementById("root");
if (!root) throw new Error("#root is missing in index.html");

const client = createClient({ baseUrl: "/api/v1" });
registerServiceWorker();

createRoot(root).render(
  <StrictMode>
    <App client={client} router={createAppRouter()} />
  </StrictMode>,
);
