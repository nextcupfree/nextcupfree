// Fixed local addresses of the E2E run. The apps are opened as `localhost` (the mock's
// Origin check allows exactly these origins); the mock listens on loopback.

/** Mock server port: not 4010, so a developer's running mock does not clash. */
export const mockPort = 4110;
export const mockUrl = `http://127.0.0.1:${mockPort}`;
/** Guest app production build served by `vite preview`. */
export const guestUrl = "http://localhost:4173";
/** Admin app production build served by `vite preview`. */
export const adminUrl = "http://localhost:4174";
