import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_ALLOWED_ORIGINS,
  handlePortfolioRequest,
  parseAllowedOrigins,
} from "../supabase/functions/portfolios/handler.ts";

function makeStore(initial = new Map()) {
  const rows = new Map(initial);
  return {
    rows,
    async consumeAttempt() {
      return true;
    },
    async read(id) {
      return rows.get(id) ?? null;
    },
    async insert(row) {
      if (rows.has(row.portfolio_id)) return { conflict: true };
      rows.set(row.portfolio_id, row);
      return {};
    },
    async update(id, values) {
      const cur = rows.get(id);
      if (!cur) throw new Error("missing");
      rows.set(id, { portfolio_id: id, ...values });
    },
  };
}

const SITE_ORIGIN = "https://andjela-aleksandric.github.io";
const CONFIG = { allowedOrigins: [SITE_ORIGIN], saltPepper: "test-pepper-secret-32-bytes-minimum" };

function post(body, origin = SITE_ORIGIN) {
  const headers = { "Content-Type": "application/json" };
  if (origin !== null) headers.Origin = origin;
  return new Request("https://example.supabase.co/functions/v1/portfolios", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

test("CORS allows only configured site origin and rejects foreign origins", async () => {
  const store = makeStore();

  const preflightOk = await handlePortfolioRequest(
    new Request("https://example.supabase.co/functions/v1/portfolios", {
      method: "OPTIONS",
      headers: { Origin: SITE_ORIGIN },
    }),
    store,
    CONFIG,
  );
  assert.equal(preflightOk.status, 204);
  assert.equal(preflightOk.headers.get("Access-Control-Allow-Origin"), SITE_ORIGIN);
  assert.equal(preflightOk.headers.get("Vary"), "Origin");

  const preflightBad = await handlePortfolioRequest(
    new Request("https://example.supabase.co/functions/v1/portfolios", {
      method: "OPTIONS",
      headers: { Origin: "https://evil.example" },
    }),
    store,
    CONFIG,
  );
  assert.equal(preflightBad.status, 403);
  assert.equal(preflightBad.headers.get("Access-Control-Allow-Origin"), null);

  const postBad = await handlePortfolioRequest(post({ action: "lookup", name: "alpha" }, "https://evil.example"), store, CONFIG);
  assert.equal(postBad.status, 403);
  assert.equal(postBad.headers.get("Access-Control-Allow-Origin"), null);
});

test("lookup returns identical shape and valid 16-byte salt whether profile exists or not", async () => {
  const store = makeStore();

  const missing1 = await handlePortfolioRequest(post({ action: "lookup", name: "nonexistent-profile" }), store, CONFIG);
  assert.equal(missing1.status, 200);
  const bodyMissing1 = await missing1.json();
  assert.deepEqual(Object.keys(bodyMissing1), ["salt"]);
  assert.equal("exists" in bodyMissing1, false);
  assert.equal(Buffer.from(bodyMissing1.salt, "base64").length, 16);

  // Repeated lookup for same nonexistent name returns the same deterministic synthetic salt.
  const missing2 = await handlePortfolioRequest(post({ action: "lookup", name: "nonexistent-profile" }), store, CONFIG);
  const bodyMissing2 = await missing2.json();
  assert.equal(bodyMissing2.salt, bodyMissing1.salt);

  // Create a real profile using the salt returned by lookup.
  const lookupNew = await handlePortfolioRequest(post({ action: "lookup", name: "real-profile" }), store, CONFIG);
  const { salt } = await lookupNew.json();
  const verifier = "a".repeat(64);
  const iv = Buffer.alloc(12, 7).toString("base64");
  const cipher = Buffer.from("encrypted-bytes").toString("base64");

  const saveRes = await handlePortfolioRequest(
    post({ action: "save", name: "real-profile", salt, iv, verifier, cipher, iterations: 600000 }),
    store,
    CONFIG,
  );
  assert.equal(saveRes.status, 200);

  const existing = await handlePortfolioRequest(post({ action: "lookup", name: "real-profile" }), store, CONFIG);
  assert.equal(existing.status, 200);
  const bodyExisting = await existing.json();
  assert.deepEqual(Object.keys(bodyExisting), ["salt"]);
  assert.equal("exists" in bodyExisting, false);
  assert.equal(bodyExisting.salt, salt);
  assert.equal(Buffer.from(bodyExisting.salt, "base64").length, 16);
});

test("load returns uniform 401 for both nonexistent profile and wrong password", async () => {
  const store = makeStore();
  const lookup = await handlePortfolioRequest(post({ action: "lookup", name: "saved-profile" }), store, CONFIG);
  const { salt } = await lookup.json();
  const goodVerifier = "b".repeat(64);
  const badVerifier = "c".repeat(64);
  const iv = Buffer.alloc(12, 3).toString("base64");
  const cipher = Buffer.from("secret-blob").toString("base64");

  await handlePortfolioRequest(
    post({ action: "save", name: "saved-profile", salt, iv, verifier: goodVerifier, cipher, iterations: 600000 }),
    store,
    CONFIG,
  );

  const missingLoad = await handlePortfolioRequest(
    post({ action: "load", name: "unknown-profile", verifier: badVerifier }),
    store,
    CONFIG,
  );
  const wrongPwLoad = await handlePortfolioRequest(
    post({ action: "load", name: "saved-profile", verifier: badVerifier }),
    store,
    CONFIG,
  );

  assert.equal(missingLoad.status, 401);
  assert.equal(wrongPwLoad.status, 401);
  assert.deepEqual(await missingLoad.json(), await wrongPwLoad.json());

  const okLoad = await handlePortfolioRequest(
    post({ action: "load", name: "saved-profile", verifier: goodVerifier }),
    store,
    CONFIG,
  );
  assert.equal(okLoad.status, 200);
  const okBody = await okLoad.json();
  assert.equal(okBody.cipher, cipher);
  assert.equal(okLoad.headers.get("Cache-Control"), "no-store");
});

test("parseAllowedOrigins falls back to GitHub Pages origin", () => {
  assert.deepEqual(parseAllowedOrigins(undefined), DEFAULT_ALLOWED_ORIGINS);
  assert.deepEqual(parseAllowedOrigins("https://a.example/, https://b.example"), ["https://a.example", "https://b.example"]);
});
