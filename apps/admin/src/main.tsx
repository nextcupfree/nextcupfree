// Composition root: protocol client, router and providers.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/App.tsx";
import { createAppClient } from "./app/protocol-watch.ts";
import { createAppRouter } from "./app/router.tsx";

const root = document.getElementById("root");
if (!root) throw new Error("#root is missing in index.html");

createRoot(root).render(
  <StrictMode>
    <App client={createAppClient()} router={createAppRouter()} />
  </StrictMode>,
);
