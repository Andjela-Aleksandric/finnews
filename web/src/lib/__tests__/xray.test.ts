import { describe, expect, it } from "vitest";
import { computeMwr, computeTwr, computeXray, type LookthroughDoc } from "../xray";
import type { StockItem, Transaction, ValuedPosition } from "../types";

const lookthrough: LookthroughDoc = {
  etfs: {
    "VWCE.DE": {
      source: "Vanguard official holdings",
      as_of: "2026-12-06",
      coverage: 0.99,
      holdings_count: 3500,
      sectors: { Technology: 0.25, Financials: 0.16, Healthcare: 0.11 },
      regions: { US: 0.62, Europe: 0.15, Emerging: 0.10, "Developed Asia": 0.13 },
      currencies: { USD: 0.62, EUR: 0.08, JPY: 0.06, Other: 0.24 },
      top_holdings: [
        { t: "NVDA", n: "NVIDIA Corp.", w: 0.045 },
        { t: "MSFT", n: "Microsoft Corp.", w: 0.040 },
      ],
    },
    "SXR8.DE": {
      source: "iShares official holdings CSV",
      as_of: "2026-12-06",
      coverage: 0.99,
      holdings_count: 503,
      sectors: { Technology: 0.32, Financials: 0.13 },
      regions: { US: 1.0 },
      currencies: { USD: 1.0 },
      top_holdings: [
        { t: "NVDA", n: "NVIDIA Corp.", w: 0.070 },
        { t: "MSFT", n: "Microsoft Corp.", w: 0.065 },
      ],
    },
  },
};

const stockMap: Record<string, StockItem> = {
  "VWCE.DE": { ticker: "VWCE.DE", name: "Vanguard FTSE All-World (Acc)", currency: "EUR", etf: true },
  "SXR8.DE": { ticker: "SXR8.DE", name: "iShares Core S&P 500 (Acc)", currency: "EUR", etf: true },
};

describe("portfolio X-ray analytics", () => {
  it("computes true USD exposure for EUR-traded Xetra ETFs and ETF overlap", () => {
    const positions: ValuedPosition[] = [
      {
        ticker: "VWCE.DE",
        qty: 50,
        cost: 5000,
        realized: 0,
        price: 120,
        currency: "EUR",
        value: 6000,
        avg: 100,
        pl: 1000,
        plPct: 0.2,
        day: 0.01,
        dayEur: 60,
        series: [],
        rate: 1,
      },
      {
        ticker: "SXR8.DE",
        qty: 8,
        cost: 3500,
        realized: 0,
        price: 500,
        currency: "EUR",
        value: 4000,
        avg: 437.5,
        pl: 500,
        plPct: 0.14,
        day: 0.01,
        dayEur: 40,
        series: [],
        rate: 1,
      },
    ];

    const xray = computeXray(positions, [], lookthrough, stockMap);
    // True USD exposure: (6000*0.62 + 4000*1.0) / 10000 = 77.2%
    expect(xray.trueUsdPct).toBeCloseTo(0.772, 3);
    expect(xray.eurTradedUsdPct).toBeCloseTo(0.772, 3);
    // Overlap between VWCE.DE and SXR8.DE on NVDA (min 0.045, 0.070) + MSFT (min 0.040, 0.065) = 8.5%
    expect(xray.overlapPairs).toHaveLength(1);
    expect(xray.overlapPairs[0].overlapPct).toBeCloseTo(0.085, 3);
    expect(xray.sharedCompanies.length).toBeGreaterThanOrEqual(2);
  });

  it("computes TWR and annualized MWR (XIRR)", () => {
    const twr = computeTwr([
      { time: "2025-12-08", value: 10000, sec: 10000 },
      { time: "2026-12-08", value: 11500, sec: 11500 },
    ]);
    expect(twr).toBeCloseTo(0.15, 4);

    const txns: Transaction[] = [
      { ticker: "VWCE.DE", side: "buy", qty: 100, price: 100, fee: 0, d: "2025-12-08", status: "filled" },
    ];
    const mwr = computeMwr(txns, 11000, "2026-12-08");
    expect(mwr).not.toBeNull();
    expect(mwr!).toBeCloseTo(0.10, 2);
  });
});
