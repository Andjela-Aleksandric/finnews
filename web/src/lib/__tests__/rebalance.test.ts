import { describe, expect, it } from "vitest";
import {
  EMPTY_REBALANCE_SETTINGS,
  FRENCH_FTT_RULE,
  appliesFrenchFtt,
  computeTopUpPlan,
  isBrokerFeesConfigured,
} from "../rebalance";
import type { StockItem, ValuedPosition } from "../types";

const stockMap: Record<string, StockItem> = {
  "VWCE.DE": { ticker: "VWCE.DE", name: "Vanguard FTSE All-World", currency: "EUR", etf: true },
  "MC.PA": { ticker: "MC.PA", name: "LVMH", currency: "EUR", country: "France" },
  MSFT: { ticker: "MSFT", name: "Microsoft", currency: "USD", country: "United States" },
};

const samplePositions: ValuedPosition[] = [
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
    day: 0,
    dayEur: 0,
    series: [],
    rate: 1,
  },
  {
    ticker: "MC.PA",
    qty: 2,
    cost: 1400,
    realized: 0,
    price: 700,
    currency: "EUR",
    value: 1400,
    avg: 700,
    pl: 0,
    plPct: 0,
    day: 0,
    dayEur: 0,
    series: [],
    rate: 1,
  },
];

describe("rebalance & top-up calculator", () => {
  it("has zero hardcoded target percentages or broker fees by default", () => {
    expect(Object.keys(EMPTY_REBALANCE_SETTINGS.assetTargets)).toHaveLength(0);
    expect(Object.keys(EMPTY_REBALANCE_SETTINGS.tickerTargets)).toHaveLength(0);
    expect(isBrokerFeesConfigured(EMPTY_REBALANCE_SETTINGS.brokerFees)).toBe(false);
  });

  it("allocates top-up to underweight targets and flags unconfigured broker fees", () => {
    const plan = computeTopUpPlan(
      1000,
      samplePositions,
      [],
      {
        assetTargets: { etf: 70, equity: 30 },
        tickerTargets: { "VWCE.DE": 70, "MC.PA": 30 },
        brokerFees: EMPTY_REBALANCE_SETTINGS.brokerFees,
      },
      stockMap,
    );

    expect(plan.feesConfigured).toBe(false);
    // Current total = 7400 (VWCE 6000 = 81%, MC.PA 1400 = 19%). After +1000 = 8400.
    // Target MC.PA = 30% of 8400 = 2520 (deficit 1120). Target VWCE = 70% = 5880 (no deficit).
    // All 1000 EUR goes to MC.PA!
    const mc = plan.tickerSuggestions.find((x) => x.key === "MC.PA");
    expect(mc?.suggestedEur).toBeCloseTo(1000, 4);
    expect(mc?.brokerFeeEur).toBeNull();
    // French FTT 0.40% applies to MC.PA
    expect(appliesFrenchFtt("MC.PA", stockMap["MC.PA"])).toBe(true);
    expect(mc?.frenchFttEur).toBeCloseTo(1000 * FRENCH_FTT_RULE.rate, 4);
  });

  it("computes broker commission, minimum, exchange fee, FX fee, and French FTT when configured", () => {
    const plan = computeTopUpPlan(
      1000,
      samplePositions,
      [],
      {
        assetTargets: { etf: 50, equity: 50 },
        tickerTargets: { "VWCE.DE": 50, "MC.PA": 25, MSFT: 25 },
        brokerFees: { commissionPct: 0.2, commissionMinEur: 5, exchangeFeeEur: 2, fxPct: 0.5 },
      },
      stockMap,
    );

    expect(plan.feesConfigured).toBe(true);
    const msft = plan.tickerSuggestions.find((x) => x.key === "MSFT");
    expect(msft).toBeDefined();
    expect(msft!.suggestedEur).toBeGreaterThan(0);
    // Min commission 5 + exchange fee 2 = 7 EUR; FX fee = 0.5% of gross
    expect(msft!.brokerFeeEur).toBeCloseTo(7, 2);
    expect(msft!.fxFeeEur).toBeCloseTo(msft!.suggestedEur * 0.005, 4);
    expect(msft!.frenchFttEur).toBe(0);
  });
});
