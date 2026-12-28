// Fixed local addresses of the E2E run. The apps are opened as `localhost` (the server's
// Origin check allows exactly these origins); the mock listens on loopback.

/** Mock server port: not 4010, so a developer's running mock does not clash. */
export const mockPort = 4110;
export const mockUrl = `http://127.0.0.1:${mockPort}`;
/**
 * The server under test: the mock unless `E2E_SERVER_URL` names a testmode build of another server
 * (for example `http://127.0.0.1:18080`). Both previews proxy `/api` to it.
 */
export const serverUrl = process.env["E2E_SERVER_URL"]?.replace(/\/+$/, "") || mockUrl;
/** True when the run starts and uses the bundled mock server. */
export const onMock = serverUrl === mockUrl;
/** Specs with this tag need a mock-only `/_dev/*` page and are skipped against another server. */
export const mockOnlyTag = "@mock-only";
/** Guest app production build served by `vite preview`. */
export const guestUrl = "http://localhost:4173";
/** Admin app production build served by `vite preview`. */
export const adminUrl = "http://localhost:4174";
/** The live demo's production build served by `vite preview`; it needs no server. */
export const demoUrl = "http://localhost:4175";
