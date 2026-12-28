// WebAuthn passkeys (staff sign-in and guest recovery), verified with @simplewebauthn/server.
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "#webauthn";
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from "@simplewebauthn/server";
import type { App } from "../app.ts";
import { invalid, unauthenticated } from "../platform/errors.ts";
import { newId } from "../platform/ids.ts";
import { logger } from "../platform/log.ts";
import type { ChallengePurpose, ChallengeRec, PasskeyRec, S } from "../store/store.ts";

const log = logger("passkeys");
const challengeTtlMs = 5 * 60 * 1000;
const rpName = "nextcupfree";

/** RP ID: the host of the calling page (its Origin), else the mock's own host. */
function rpIdOf(app: App, origin: string | undefined): string {
  try {
    return new URL(origin ?? app.baseUrl).hostname;
  } catch {
    return new URL(app.baseUrl).hostname;
  }
}

function saveChallenge(app: App, challenge: string, purpose: ChallengePurpose, rpID: string, subjectId?: string): string {
  const rec: ChallengeRec = { id: newId("chl"), challenge, purpose, rpID, expiresAt: app.clock.now() + challengeTtlMs, ...(subjectId ? { subjectId } : {}) };
  app.store.challenges.set(rec.id, rec);
  return rec.id;
}

/** Takes a challenge once; VALIDATION_FAILED when unknown, used, expired or of another purpose. */
function takeChallenge(app: App, id: string, purpose: ChallengePurpose, subjectId?: string): ChallengeRec {
  const rec = app.store.challenges.get(id);
  app.store.challenges.delete(id);
  if (!rec || rec.purpose !== purpose || app.clock.now() >= rec.expiresAt || (subjectId !== undefined && rec.subjectId !== subjectId)) {
    log.warn("challenge rejected", { purpose });
    throw invalid("challengeId", "unknown or expired challenge");
  }
  return rec;
}

export async function registrationOptions(
  app: App,
  purpose: "staff-register" | "guest-register",
  subject: { id: string; name: string; passkeys: PasskeyRec[] },
  origin: string | undefined,
): Promise<S["PasskeyOptions"]> {
  const rpID = rpIdOf(app, origin);
  const options = await generateRegistrationOptions({
    rpName,
    rpID,
    userName: subject.name,
    userID: new TextEncoder().encode(subject.id),
    attestationType: "none",
    excludeCredentials: subject.passkeys.map((p) => ({ id: p.id, ...(p.transports ? { transports: p.transports } : {}) })),
    authenticatorSelection: { residentKey: "required", userVerification: "preferred" },
  });
  log.debug("registration options", { purpose, rpID });
  return { challengeId: saveChallenge(app, options.challenge, purpose, rpID, subject.id), options: options as unknown as Record<string, unknown> };
}

export async function verifyRegistration(
  app: App,
  purpose: "staff-register" | "guest-register",
  subjectId: string,
  input: S["PasskeyVerifyInput"],
): Promise<PasskeyRec> {
  const challenge = takeChallenge(app, input.challengeId, purpose, subjectId);
  let result;
  try {
    result = await verifyRegistrationResponse({
      response: input.credential as unknown as RegistrationResponseJSON,
      expectedChallenge: challenge.challenge,
      expectedOrigin: [...app.allowedOrigins()],
      expectedRPID: challenge.rpID,
      requireUserVerification: false,
    });
  } catch (err) {
    log.warn("registration failed", { purpose, reason: err instanceof Error ? err.message : String(err) });
    throw invalid("credential", "passkey registration could not be verified");
  }
  if (!result.verified) throw invalid("credential", "passkey registration could not be verified");
  const { credential } = result.registrationInfo;
  const passkey: PasskeyRec = {
    id: credential.id,
    publicKey: credential.publicKey,
    counter: credential.counter,
    ...(credential.transports ? { transports: credential.transports } : {}),
    ...(input.name !== undefined ? { name: input.name } : {}),
    createdAt: app.clock.now(),
  };
  log.info("passkey registered", { purpose, subjectId });
  return passkey;
}

export async function authenticationOptions(app: App, purpose: "staff-login" | "guest-login", origin: string | undefined): Promise<S["PasskeyOptions"]> {
  const rpID = rpIdOf(app, origin);
  const options = await generateAuthenticationOptions({ rpID, userVerification: "preferred" });
  return { challengeId: saveChallenge(app, options.challenge, purpose, rpID), options: options as unknown as Record<string, unknown> };
}

/** Verifies an assertion against the owner's stored passkey; UNAUTHENTICATED when it does not match. */
export async function verifyAuthentication(
  app: App,
  purpose: "staff-login" | "guest-login",
  input: S["PasskeyVerifyInput"],
  find: (credentialId: string) => PasskeyRec | undefined,
): Promise<PasskeyRec> {
  const challenge = takeChallenge(app, input.challengeId, purpose);
  const credentialId = (input.credential as { id?: unknown }).id;
  const passkey = typeof credentialId === "string" ? find(credentialId) : undefined;
  if (!passkey) {
    log.warn("unknown passkey", { purpose });
    throw unauthenticated("unknown passkey");
  }
  let result;
  try {
    result = await verifyAuthenticationResponse({
      response: input.credential as unknown as AuthenticationResponseJSON,
      expectedChallenge: challenge.challenge,
      expectedOrigin: [...app.allowedOrigins()],
      expectedRPID: challenge.rpID,
      credential: { id: passkey.id, publicKey: passkey.publicKey as Uint8Array<ArrayBuffer>, counter: passkey.counter, ...(passkey.transports ? { transports: passkey.transports } : {}) },
      requireUserVerification: false,
    });
  } catch (err) {
    log.warn("assertion failed", { purpose, reason: err instanceof Error ? err.message : String(err) });
    throw unauthenticated("passkey could not be verified");
  }
  if (!result.verified) throw unauthenticated("passkey could not be verified");
  passkey.counter = result.authenticationInfo.newCounter;
  log.info("passkey verified", { purpose });
  return passkey;
}

export function passkeyView(p: PasskeyRec): S["Passkey"] {
  return { id: p.id, ...(p.name !== undefined ? { name: p.name } : {}), createdAt: new Date(p.createdAt).toISOString() };
}
