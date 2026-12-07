import { describe, expect, it } from "vitest";
import { assetValues, eurRsd, history, positions, valuation } from "../portfolio";
import type { PortfolioState, PriceMap, StockItem } from "../types";

const samplePrices: PriceMap = {
  "EURUSD=X": { d0: "2026-04-01", d: ["04-01", "04-02", "04-03"], c: [1.08, 1.1, 1.1] },
  "EURRSD=X": { d0: "2026-04-01", d: ["04-01", "04-02", "04-03"], c: [117.1, 117.2, 117.3] },
  "GC=F": { d0: "2026-04-01", d: ["04-01", "04-02", "04-03"], c: [2160, 2200, 2310] },
  "VWCE.DE": { d0: "2026-04-01", d: ["04-01", "04-02", "04-03"], c: [120, 125, 130] },
  MSFT: { d0: "2026-04-01", d: ["04-01", "04-02", "04-03"], c: [400, 420, 440] },
};

const stockMap: Record<string, StockItem> = {
  "VWCE.DE": { ticker: "VWCE.DE", name: "Vanguard FTSE All-World", currency: "EUR" },
  MSFT: { ticker: "MSFT", name: "Microsoft", currency: "USD" },
};

describe("portfolio calculations", () => {
  it("computes average cost, partial sells, realized P&L, and ignores pending orders", () => {
    const state: Pick<PortfolioState, "txns"> = {
      txns: [
        { ticker: "VWCE.DE", side: "buy", qty: 10, price: 100, fee: 10, d: "2026-01-10", status: "filled" },
        { ticker: "VWCE.DE", side: "buy", qty: 10, price: 120, fee: 10, d: "2026-02-10", status: "filled" },
        { ticker: "VWCE.DE", side: "sell", qty: 5, price: 130, fee: 5, d: "2026-03-10", status: "filled" },
        { ticker: "VWCE.DE", side: "buy", qty: 50, price: 90, fee: 0, d: "2026-04-01", status: "pending" },
        { ticker: "CLOSED.DE", side: "buy", qty: 2, price: 50, fee: 0, d: "2026-01-01", status: "filled" },
        { ticker: "CLOSED.DE", side: "sell", qty: 2, price: 60, fee: 0, d: "2026-01-05", status: "filled" },
      ],
    };

    const pos = positions(state);
    expect(pos).toHaveLength(1);
    // Total cost before sell: 10*100+10 + 10*120+10 = 2220 for 20 shares -> avg 111
    // Sell 5 @ 130 - 5 fee = 645; cost basis sold = 5 * 111 = 555 -> realized = 90
    // Remaining: 15 shares, cost = 1665
    expect(pos[0].ticker).toBe("VWCE.DE");
    expect(pos[0].qty).toBe(15);
    expect(pos[0].cost).toBeCloseTo(1665, 6);
    expect(pos[0].realized).toBeCloseTo(90, 6);
  });

  it("values EUR and USD positions in EUR and sorts by market value", () => {
    const state: Pick<PortfolioState, "txns"> = {
      txns: [
        { ticker: "VWCE.DE", side: "buy", qty: 10, price: 100, fee: 0, d: "2026-01-10", status: "filled" },
        { ticker: "MSFT", side: "buy", qty: 5, price: 380, fee: 0, d: "2026-01-15", status: "filled" },
      ],
    };

    const vals = valuation(state, samplePrices, stockMap);
    expect(vals).toHaveLength(2);
    // MSFT: 5 * 440 / 1.1 = 2000 EUR; VWCE.DE: 10 * 130 = 1300 EUR
    expect(vals[0].ticker).toBe("MSFT");
    expect(vals[0].value).toBeCloseTo(2000, 6);
    expect(vals[0].day).toBeCloseTo(440 / 420 - 1, 6);
    expect(vals[1].ticker).toBe("VWCE.DE");
    expect(vals[1].value).toBeCloseTo(1300, 6);
    expect(vals[1].pl).toBeCloseTo(300, 6);
  });

  it("values gold, RSD cash, and accrued bond interest", () => {
    expect(eurRsd(samplePrices)).toBeCloseTo(117.3, 6);
    expect(eurRsd({})).toBe(117.2);

    const start = new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10);
    const state: Pick<PortfolioState, "assets"> = {
      assets: [
        { kind: "gold", name: "Gold", amount: 1000, currency: "EUR", gold_base: 2000 },
        { kind: "cash", name: "RSD", amount: 117300, currency: "RSD" },
        { kind: "bond", name: "RS Bond", amount: 1000, currency: "EUR", rate: 0.05, start },
      ],
    };

    const av = assetValues(state, samplePrices);
    // Latest goldEur = 2310 / 1.1 = 2100 -> 1000 * 2100 / 2000 = 1050
    expect(av[0].value).toBeCloseTo(1050, 4);
    expect(av[1].value).toBeCloseTo(1000, 4);
    expect(av[2].value).toBeGreaterThan(1049);
    expect(av[2].value).toBeLessThan(1051);
  });

  it("builds portfolio history across aligned trading dates", () => {
    const state: Pick<PortfolioState, "txns" | "assets"> = {
      txns: [
        { ticker: "VWCE.DE", side: "buy", qty: 10, price: 100, fee: 0, d: "2026-01-10", status: "filled" },
      ],
      assets: [{ kind: "cash", name: "Cash", amount: 500, currency: "EUR" }],
    };

    const h = history(state, samplePrices, stockMap, 3650);
    expect(h).toHaveLength(3);
    expect(h[0]).toEqual({ time: "2026-04-01", sec: 1200, value: 1700 });
    expect(h[2]).toEqual({ time: "2026-04-03", sec: 1300, value: 1800 });
  });
});
