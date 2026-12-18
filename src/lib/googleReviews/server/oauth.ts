// OAuth 2.0 con Google para el Perfil de empresa (scope business.manage).
// Flujo: /oauth/start arma la URL (con `state` firmado) → Google → /oauth/callback
// canjea el `code` por un refresh token, que se guarda cifrado.

import { createHmac, randomBytes, timingSafeEqual } from "crypto";

export const GOOGLE_SCOPES = [
  "openid",
  "email",
  "https://www.googleapis.com/auth/business.manage",
];

export const REQUIRED_ENV = ["GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET"] as const;

const STATE_TTL_MS = 15 * 60 * 1000;
export const CALLBACK_PATH = "/api/google-reviews/oauth/callback";

function clientId(): string {
  const v = process.env.GOOGLE_OAUTH_CLIENT_ID?.trim();
  if (!v) throw new Error("Falta GOOGLE_OAUTH_CLIENT_ID en el servidor");
  return v;
}

function clientSecret(): string {
  const v = process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim();
  if (!v) throw new Error("Falta GOOGLE_OAUTH_CLIENT_SECRET en el servidor");
  return v;
}

export function redirectUriFor(origin: string): string {
  return `${origin}${CALLBACK_PATH}`;
}

export function productionRedirectUri(): string | null {
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return host ? redirectUriFor(`https://${host}`) : null;
}

// --- state firmado (evita que otro sitio nos "conecte" una cuenta ajena) ---

const b64url = (buf: Buffer) => buf.toString("base64url");

function sign(payload: string): string {
  return b64url(createHmac("sha256", clientSecret()).update(payload).digest());
}

export function createState(uid: string): string {
  const payload = b64url(
    Buffer.from(JSON.stringify({ uid, exp: Date.now() + STATE_TTL_MS, n: b64url(randomBytes(8)) }))
  );
  return `${payload}.${sign(payload)}`;
}

/** Devuelve el uid de quien inició la conexión, o null si el state no vale. */
export function verifyState(state: string | null): string | null {
  if (!state) return null;
  const [payload, sig] = state.split(".");
  if (!payload || !sig) return null;
  try {
    const expected = Buffer.from(sign(payload));
    const given = Buffer.from(sig);
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (typeof data.uid !== "string" || typeof data.exp !== "number") return null;
    if (Date.now() > data.exp) return null;
    return data.uid;
  } catch {
    return null;
  }
}

export function buildAuthUrl(origin: string, state: string): string {
  const params = new URLSearchParams({
    client_id: clientId(),
    redirect_uri: redirectUriFor(origin),
    response_type: "code",
    scope: GOOGLE_SCOPES.join(" "),
    // offline + consent: así Google siempre devuelve refresh token.
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

type TTokenResponse = {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  scope?: string;
  id_token?: string;
  error?: string;
  error_description?: string;
};

async function tokenRequest(body: Record<string, string>): Promise<TTokenResponse> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body),
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as TTokenResponse;
  if (!res.ok || data.error) {
    const msg = data.error_description || data.error || `HTTP ${res.status}`;
    if (data.error === "invalid_grant") {
      throw new GoogleAuthExpiredError(
        "Google dio de baja el permiso. Volvé a conectar la cuenta de Google."
      );
    }
    throw new Error(`Google rechazó el pedido de token: ${msg}`);
  }
  return data;
}

export class GoogleAuthExpiredError extends Error {}

export async function exchangeCode(origin: string, code: string) {
  const data = await tokenRequest({
    code,
    client_id: clientId(),
    client_secret: clientSecret(),
    redirect_uri: redirectUriFor(origin),
    grant_type: "authorization_code",
  });
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? null,
    scope: data.scope ?? "",
    email: emailFromIdToken(data.id_token),
  };
}

export async function refreshAccessToken(refreshToken: string): Promise<string> {
  const data = await tokenRequest({
    refresh_token: refreshToken,
    client_id: clientId(),
    client_secret: clientSecret(),
    grant_type: "refresh_token",
  });
  return data.access_token;
}

export async function revokeToken(token: string): Promise<void> {
  await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    cache: "no-store",
  }).catch(() => undefined);
}

/**
 * El id_token llega directo de Google por TLS en el canje del code, así que
 * alcanza con leer el email (no hace falta verificar la firma).
 */
function emailFromIdToken(idToken?: string): string | null {
  if (!idToken) return null;
  try {
    const payload = JSON.parse(Buffer.from(idToken.split(".")[1], "base64url").toString("utf8"));
    return typeof payload.email === "string" ? payload.email : null;
  } catch {
    return null;
  }
}
