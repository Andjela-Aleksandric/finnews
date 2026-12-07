import { afterEach, describe, expect, it, vi } from "vitest";
import {
  backupName,
  itemCount,
  loadCloudPortfolio,
  peekCloudPortfolio,
  portfolioCloudConfigured,
  saveCloudPortfolio,
} from "../portfolioCloud";
import type { PortfolioState } from "../types";

const sampleState: PortfolioState = {
  version: 1,
  changed: "2026-04-10T12:00:00.000Z",
  txns: [
    { ticker: "VWCE.DE", side: "buy", qty: 5, price: 120, fee: 5, d: "2026-04-01", status: "filled" },
  ],
  assets: [{ kind: "cash", name: "EUR", amount: 500, currency: "EUR" }],
  watchlist: [],
  reader: null,
};

describe("portfolioCloud client encryption and error handling", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("reports configuration status and helper utilities", () => {
    vi.stubEnv("VITE_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("VITE_SUPABASE_ANON_KEY", "anon-key");
    expect(portfolioCloudConfigured()).toBe(true);
    expect(backupName("moj-profil")).toBe("moj-profil · prethodna verzija");
    expect(itemCount(sampleState)).toBe(2);
  });

  it("encrypts and decrypts portfolio round-trip without leaking plaintext to server", async () => {
    vi.stubEnv("VITE_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("VITE_SUPABASE_ANON_KEY", "anon-key");

    const saltBytes = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);
    const saltB64 = btoa(String.fromCharCode(...saltBytes));
    let stored: { iv: string; cipher: string; verifier: string } | null = null;

    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
      const req = JSON.parse(String(init?.body || "{}"));
      if (req.action === "lookup") {
        return new Response(JSON.stringify({ salt: saltB64 }), { status: 200 });
      }
      if (req.action === "save") {
        // Server must never see plaintext ticker or asset name
        expect(JSON.stringify(req)).not.toContain("VWCE.DE");
        stored = { iv: req.iv, cipher: req.cipher, verifier: req.verifier };
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      if (req.action === "load") {
        if (!stored || req.verifier !== stored.verifier) {
          return new Response(JSON.stringify({ error: "auth" }), { status: 401 });
        }
        return new Response(JSON.stringify({ iv: stored.iv, cipher: stored.cipher }), { status: 200 });
      }
      return new Response("{}", { status: 400 });
    });

    await saveCloudPortfolio("anđela", "vrlo-jaka-lozinka-123", sampleState);
    expect(stored).not.toBeNull();

    const loaded = await loadCloudPortfolio("anđela", "vrlo-jaka-lozinka-123");
    expect(loaded.txns).toEqual(sampleState.txns);
    expect(loaded.assets).toEqual(sampleState.assets);
    expect(loaded.cloudName).toBe("anđela");

    // Wrong password -> uniform auth error, peekCloudPortfolio returns null
    const peekWrong = await peekCloudPortfolio("anđela", "pogresna-lozinka-999");
    expect(peekWrong).toBeNull();
    expect(fetchMock).toHaveBeenCalled();
  });

  it("maps 503/540 paused Supabase responses to unavailable error", async () => {
    vi.stubEnv("VITE_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("VITE_SUPABASE_ANON_KEY", "anon-key");
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 540 }));

    await expect(loadCloudPortfolio("profil", "lozinka-duza-od-10")).rejects.toMatchObject({
      code: "unavailable",
    });
  });
});
