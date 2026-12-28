// `#spec` for the in-browser mock: routes and parameter types, without body schemas (`routes-only.ts`).
import { routesSpec } from "../generated/routes.ts";
import type { Spec } from "./contract.ts";

export const loadSpec = (): Spec => routesSpec as Spec;
