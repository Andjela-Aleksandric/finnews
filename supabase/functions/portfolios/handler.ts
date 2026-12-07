export interface PortfolioRow {
  portfolio_id: string;
  display_name: string;
  salt: string;
  verifier: string;
  iv: string;
  cipher: string;
  iterations: number;
  updated_at: string;
}

export interface PortfolioStore {
  consumeAttempt(bucketKey: string, nowIso: string, limit: number, windowSeconds: number): Promise<boolean>;
  read(portfolioId: string): Promise<PortfolioRow | null>;
  insert(row: PortfolioRow): Promise<{ conflict?: boolean }>;
  update(portfolioId: string, values: Omit<PortfolioRow, "portfolio_id">): Promise<void>;
}

export interface HandlerConfig {
  allowedOrigins: string[];
  saltPepper: string;
}

export const DEFAULT_ALLOWED_ORIGINS = ["https://andjela-aleksandric.github.io"];

const encoder = new TextEncoder();

const hex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

async function digest(value: string): Promise<string> {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value))));
}

async function syntheticSalt(pepper: string, profileId: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(pepper),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(`synthetic-salt:${profileId}`)));
  return toBase64(sig.slice(0, 16));
}

function sameSecret(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return mismatch === 0;
}

function validBase64(value: unknown, maxLength: number): boolean {
  return typeof value === "string" && value.length > 0 && value.length <= maxLength && /^[A-Za-z0-9+/]+={0,2}$/.test(value);
}

export function parseAllowedOrigins(raw?: string | null): string[] {
  if (!raw || !raw.trim()) return DEFAULT_ALLOWED_ORIGINS;
  const list = raw
    .split(",")
    .map((item) => item.trim().replace(/\/$/, ""))
    .filter(Boolean);
  return list.length ? list : DEFAULT_ALLOWED_ORIGINS;
}

function buildHeaders(origin: string | null, allowed: boolean): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    Vary: "Origin",
  };
  if (origin && allowed) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Headers"] = "authorization, apikey, content-type";
    headers["Access-Control-Allow-Methods"] = "POST, OPTIONS";
  }
  return headers;
}

export async function handlePortfolioRequest(
  req: Request,
  store: PortfolioStore,
  config: HandlerConfig,
): Promise<Response> {
  const origin = req.headers.get("origin")?.replace(/\/$/, "") || null;
  const originAllowed = origin ? config.allowedOrigins.includes(origin) : false;
  const headers = buildHeaders(origin, originAllowed);
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });

  if (req.method === "OPTIONS") {
    if (!origin || !originAllowed) {
      return json({ error: "Origin not allowed." }, 403);
    }
    return new Response(null, { status: 204, headers });
  }

  if (origin && !originAllowed) {
    return json({ error: "Origin not allowed." }, 403);
  }

  if (req.method !== "POST") {
    return json({ error: "Method not allowed." }, 405);
  }

  let body: Record<string, unknown>;
  try {
    const raw = await req.text();
    if (raw.length > 3_000_000) return json({ error: "Portfolio is too large." }, 413);
    body = JSON.parse(raw);
  } catch {
    return json({ error: "Invalid request." }, 400);
  }

  const action = String(body.action || "");
  const name = typeof body.name === "string" ? body.name.trim().normalize("NFKC") : "";
  if (!name || name.length > 80) return json({ error: "Enter a portfolio name (up to 80 characters)." }, 400);
  if (!["lookup", "save", "load"].includes(action)) return json({ error: "Unsupported action." }, 400);

  const profileId = await digest(name.toLocaleLowerCase("en-US"));
  const ip = req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const bucket = await digest(`${ip}:${profileId}`);

  try {
    const allowed = await store.consumeAttempt(bucket, new Date().toISOString(), 30, 900);
    if (!allowed) return json({ error: "Too many attempts. Wait and try again." }, 429);
  } catch {
    return json({ error: "Cloud service is temporarily unavailable." }, 503);
  }

  let row: PortfolioRow | null;
  try {
    row = await store.read(profileId);
  } catch {
    return json({ error: "Cloud service is temporarily unavailable." }, 503);
  }

  // Uniform response shape whether the profile exists or not.
  if (action === "lookup") {
    const salt = row ? row.salt : await syntheticSalt(config.saltPepper, profileId);
    return json({ salt });
  }

  const verifier = typeof body.verifier === "string" ? body.verifier : "";
  if (!/^[0-9a-f]{64}$/.test(verifier)) return json({ error: "Invalid password proof." }, 400);

  if (action === "load") {
    if (!row || !sameSecret(row.verifier, verifier)) {
      return json({ error: "Name or password is incorrect." }, 401);
    }
    return json({ salt: row.salt, iv: row.iv, cipher: row.cipher, updatedAt: row.updated_at });
  }

  const salt = body.salt;
  const iv = body.iv;
  const cipher = body.cipher;
  const iterations = Number(body.iterations);
  if (!validBase64(salt, 64) || !validBase64(iv, 64) || !validBase64(cipher, 2_800_000) || iterations !== 600000) {
    return json({ error: "Invalid encrypted portfolio data." }, 400);
  }
  try {
    if (atob(String(salt)).length !== 16 || atob(String(iv)).length !== 12) {
      return json({ error: "Invalid encryption parameters." }, 400);
    }
  } catch {
    return json({ error: "Invalid encryption parameters." }, 400);
  }

  const values: Omit<PortfolioRow, "portfolio_id"> = {
    display_name: name,
    salt: String(salt),
    verifier,
    iv: String(iv),
    cipher: String(cipher),
    iterations,
    updated_at: new Date().toISOString(),
  };

  if (row) {
    if (!sameSecret(row.verifier, verifier)) return json({ error: "Name or password is incorrect." }, 401);
    if (row.salt !== salt) return json({ error: "Encryption key mismatch. Reload the saved portfolio first." }, 409);
    try {
      await store.update(profileId, values);
    } catch {
      return json({ error: "Could not save portfolio." }, 503);
    }
  } else {
    try {
      const result = await store.insert({ portfolio_id: profileId, ...values });
      if (result.conflict) {
        return json({ error: "Portfolio was created on another device. Try opening it." }, 409);
      }
    } catch {
      return json({ error: "Could not save portfolio." }, 503);
    }
  }

  return json({ saved: true, updatedAt: values.updated_at });
}
