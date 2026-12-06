type JoseModule = typeof import("jose");
const loadJose = () =>
  new Function('return import("jose")')() as Promise<JoseModule>;

// Ensure static file tracers (e.g., Vercel NFT) include "jose" in the serverless bundle
// without executing require("jose") at runtime in CommonJS.
if (process.env.__NFT_TRACE_NEVER__ === "1") {
  void import("jose");
}

const GOOGLE_AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";

let cachedGoogleJwks: ReturnType<JoseModule["createRemoteJWKSet"]> | null = null;

function getGoogleJwks(jose: JoseModule) {
  if (!cachedGoogleJwks) {
    cachedGoogleJwks = jose.createRemoteJWKSet(new URL(GOOGLE_JWKS_URL));
  }
  return cachedGoogleJwks;
}

export interface GoogleUserClaims {
  sub: string;
  email: string;
  name: string;
  picture?: string;
}

export interface OidcProvider {
  buildAuthUrl(params: {
    clientId: string;
    redirectUri: string;
    state: string;
    nonce: string;
    codeChallenge: string;
  }): string;
  exchangeCodeAndVerifyIdToken(params: {
    code: string;
    codeVerifier: string;
    clientId: string;
    clientSecret: string;
    redirectUri: string;
    expectedNonce: string;
  }): Promise<GoogleUserClaims>;
}

export const googleOidcProvider: OidcProvider = {
  buildAuthUrl({ clientId, redirectUri, state, nonce, codeChallenge }) {
    const url = new URL(GOOGLE_AUTH_ENDPOINT);
    url.searchParams.set("client_id", clientId);
    url.searchParams.set("redirect_uri", redirectUri);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", "openid email profile");
    url.searchParams.set("state", state);
    url.searchParams.set("nonce", nonce);
    url.searchParams.set("code_challenge", codeChallenge);
    url.searchParams.set("code_challenge_method", "S256");
    url.searchParams.set("access_type", "online");
    return url.toString();
  },

  async exchangeCodeAndVerifyIdToken({
    code,
    codeVerifier,
    clientId,
    clientSecret,
    redirectUri,
    expectedNonce,
  }) {
    const body = new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
      code_verifier: codeVerifier,
    });

    const tokenResponse = await fetch(GOOGLE_TOKEN_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });

    if (!tokenResponse.ok) {
      throw new Error(`Google token exchange failed with status ${tokenResponse.status}`);
    }

    const tokenJson = (await tokenResponse.json()) as { id_token?: string };
    if (!tokenJson.id_token) {
      throw new Error("Google token response did not include an id_token");
    }

    const jose = await loadJose();
    const { payload } = await jose.jwtVerify(tokenJson.id_token, getGoogleJwks(jose), {
      issuer: ["https://accounts.google.com", "accounts.google.com"],
      audience: clientId,
    });

    if (payload.nonce !== expectedNonce) {
      throw new Error("OIDC nonce mismatch");
    }
    if (typeof payload.sub !== "string" || typeof payload.email !== "string") {
      throw new Error("OIDC ID token missing required subject or email claim");
    }

    return {
      sub: payload.sub,
      email: payload.email,
      name: typeof payload.name === "string" && payload.name.length > 0 ? payload.name : payload.email,
      picture: typeof payload.picture === "string" ? payload.picture : undefined,
    };
  },
};

export const mockOidcProvider: OidcProvider = {
  buildAuthUrl({ redirectUri, state }) {
    const url = new URL(redirectUri);
    url.searchParams.set("code", "local-preview-demo-code");
    url.searchParams.set("state", state);
    return url.toString();
  },

  async exchangeCodeAndVerifyIdToken() {
    return {
      sub: "local-preview-user-1",
      email: "demo@dinachari.local",
      name: "Dinachari Demo",
    };
  },
};
