export const SESSION_COOKIE_NAME = "nkb_session";
export const SESSION_TOKEN_HEADER_NAME = "x-nkb-session-token";

export type SessionPayload = {
  workspaceId: string;
  userId: string | null;
  email: string | null;
  displayName: string | null;
  issuedAt: number;
};

const FALLBACK_DEV_SECRET = "note-kb-local-dev-session-secret-change-in-prod";

export function getSessionSecret(): string {
  const secret = process.env.NOTE_KB_SESSION_SECRET?.trim();
  if (secret) {
    return secret;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("NOTE_KB_SESSION_SECRET must be configured in production.");
  }
  return FALLBACK_DEV_SECRET;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((input.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  const encoded = new TextEncoder().encode(secret);
  return crypto.subtle.importKey(
    "raw",
    encoded,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

export function createGuestWorkspaceId(): string {
  return `ws-${crypto.randomUUID()}`;
}

export async function signSessionToken(payload: SessionPayload): Promise<string> {
  const jsonBytes = new TextEncoder().encode(JSON.stringify(payload));
  const body = bytesToBase64Url(jsonBytes);
  const key = await importHmacKey(getSessionSecret());
  const sigBuffer = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
  const sig = bytesToBase64Url(new Uint8Array(sigBuffer));
  return `${body}.${sig}`;
}

export async function verifySessionToken(
  token: string | undefined | null,
): Promise<SessionPayload | null> {
  if (!token || typeof token !== "string") return null;
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) return null;
  const body = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!body || !sig) return null;

  try {
    const key = await importHmacKey(getSessionSecret());
    const sigBytes = base64UrlToBytes(sig);
    const sigBuffer = sigBytes.buffer.slice(
      sigBytes.byteOffset,
      sigBytes.byteOffset + sigBytes.byteLength,
    ) as ArrayBuffer;
    const valid = await crypto.subtle.verify(
      "HMAC",
      key,
      sigBuffer,
      new TextEncoder().encode(body),
    );
    if (!valid) return null;
    const decoded = new TextDecoder().decode(base64UrlToBytes(body));
    const parsed = JSON.parse(decoded) as Partial<SessionPayload>;
    if (!parsed || typeof parsed.workspaceId !== "string" || !parsed.workspaceId) {
      return null;
    }
    return {
      workspaceId: parsed.workspaceId,
      userId: typeof parsed.userId === "string" ? parsed.userId : null,
      email: typeof parsed.email === "string" ? parsed.email : null,
      displayName: typeof parsed.displayName === "string" ? parsed.displayName : null,
      issuedAt: typeof parsed.issuedAt === "number" ? parsed.issuedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 365,
  };
}
