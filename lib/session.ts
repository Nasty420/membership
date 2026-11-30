import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";

// SESSION_SECRET must be set server-side only (never exposed to the client).
const secret = new TextEncoder().encode(process.env.SESSION_SECRET);

const COOKIE_NAME = "member_session";
const ACCESS_CHALLENGE_COOKIE_NAME = "member_access_challenge";
const SESSION_TTL_SECONDS = 60 * 60 * 4; // 4 hours
const ACCESS_CHALLENGE_TTL_SECONDS = 60 * 10;

export interface MemberSessionPayload {
  memberId: string; // internal UUID — this is the ONLY identifier trusted downstream
  registrationNumber: string; // for display/logging only, never used to query
}

interface MemberAccessChallengePayload extends MemberSessionPayload {}

/**
 * Issues a signed, httpOnly, server-verified session after a successful
 * registration-number lookup. This is what stands in for "login" — the
 * registration number itself is never reused as an ongoing credential.
 */
export async function createMemberSession(payload: MemberSessionPayload) {
  const token = await new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(secret);

  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

/** A registration-number lookup is not a login. This short-lived cookie only
 * permits the immediately following password/PIN verification screen. */
export async function createMemberAccessChallenge(payload: MemberAccessChallengePayload) {
  const token = await new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${ACCESS_CHALLENGE_TTL_SECONDS}s`)
    .sign(secret);
  const cookieStore = await cookies();
  cookieStore.set(ACCESS_CHALLENGE_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: ACCESS_CHALLENGE_TTL_SECONDS,
  });
}

export async function getMemberAccessChallenge(): Promise<MemberAccessChallengePayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ACCESS_CHALLENGE_COOKIE_NAME)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret);
    if (typeof payload.memberId !== "string" || typeof payload.registrationNumber !== "string") return null;
    return { memberId: payload.memberId, registrationNumber: payload.registrationNumber };
  } catch {
    return null;
  }
}

export async function destroyMemberAccessChallenge() {
  const cookieStore = await cookies();
  cookieStore.delete(ACCESS_CHALLENGE_COOKIE_NAME);
}

/**
 * Reads and verifies the member session cookie. Returns null if missing,
 * expired, or tampered with. Every dashboard API route must call this and
 * use the returned memberId to scope queries — never trust a memberId or
 * registrationNumber passed in from the client (query params, body, etc).
 */
export async function getMemberSession(): Promise<MemberSessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) return null;

  try {
    const { payload } = await jwtVerify(token, secret);
    if (typeof payload.memberId !== "string") return null;
    return {
      memberId: payload.memberId,
      registrationNumber: String(payload.registrationNumber ?? ""),
    };
  } catch {
    return null; // expired or invalid signature
  }
}

export async function destroyMemberSession() {
  const cookieStore = await cookies();
  cookieStore.delete(COOKIE_NAME);
}
