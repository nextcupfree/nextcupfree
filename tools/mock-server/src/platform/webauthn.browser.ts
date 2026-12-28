// `#webauthn` for the in-browser mock: passkeys are off.
import { notImplemented } from "./errors.ts";

const off = (): Promise<never> => Promise.reject(notImplemented("passkeys"));

export const generateAuthenticationOptions = off;
export const generateRegistrationOptions = off;
export const verifyAuthenticationResponse = off;
export const verifyRegistrationResponse = off;
