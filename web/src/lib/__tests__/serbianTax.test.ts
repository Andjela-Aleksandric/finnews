import { describe, expect, it } from "vitest";
import { computeFifoDisposals, computePpOpoLog, exportTaxCsv, groupPpdg3rPeriods } from "../serbianTax";
import type { Transaction } from "../types";

describe("Serbian tax log (PPDG-3R FIFO & PP OPO dividends)", () => {
  it("computes FIFO lots, 10-year holding exemption, and semi-annual PPDG-3R periods", () => {
    const txns: Transaction[] = [
      // Held > 10 years -> exempt!
      { ticker: "VWCE.DE", side: "buy", qty: 10, price: 60, fee: 0, d: "2015-05-01", status: "filled" },
      // Held < 10 years -> taxable 15%
      { ticker: "VWCE.DE", side: "buy", qty: 10, price: 100, fee: 10, d: "2024-02-01", status: "filled" },
      // Sell 15 shares in H1 2026: 10 from 2015 (exempt) + 5 from 2024 (taxable)
      { ticker: "VWCE.DE", side: "sell", qty: 15, price: 140, fee: 15, d: "2026-05-15", status: "filled" },
    ];

    const disposals = computeFifoDisposals(txns);
    expect(disposals).toHaveLength(2);
    expect(disposals[0].exempt10y).toBe(true);
    expect(disposals[0].taxableGain).toBe(0);
    expect(disposals[1].exempt10y).toBe(false);
    // Sell net unit = (15*140 - 15)/15 = 139; buy unit for lot 2 = (10*100 + 10)/10 = 101
    // Gain on 5 shares = 5 * (139 - 101) = 190 -> 15% tax = 28.5
    expect(disposals[1].gainLoss).toBeCloseTo(190, 4);
    expect(disposals[1].period).toBe("2026-H1");
    expect(disposals[1].dueDate).toBe("2026-07-30");

    const periods = groupPpdg3rPeriods(disposals);
    expect(periods).toHaveLength(1);
    expect(periods[0].estimatedTax15).toBeCloseTo(28.5, 4);
    expect(periods[0].exempt10yGain).toBeCloseTo(790, 4);
  });

  it("computes PP OPO 30-day deadline, foreign tax credit, and Serbia top-up", () => {
    const items = computePpOpoLog([
      { id: "1", date: "2026-06-01", ticker: "MSFT", grossAmount: 100, currency: "USD", foreignWht: 30 },
      { id: "2", date: "2026-06-10", ticker: "RACE.MI", grossAmount: 100, currency: "EUR", foreignWht: 10 },
    ]);

    const msft = items.find((x) => x.ticker === "MSFT")!;
    const race = items.find((x) => x.ticker === "RACE.MI")!;
    // US 30% WHT >= 15% Serbia -> 0 top-up
    expect(msft.serbiaTopUp).toBe(0);
    expect(msft.dueDate).toBe("2026-07-01");
    // 10% WHT -> 5% top-up in Serbia
    expect(race.serbiaTopUp).toBeCloseTo(5, 4);
    expect(race.dueDate).toBe("2026-07-10");

    const csv = exportTaxCsv([], items);
    expect(csv).toContain("PP-OPO");
    expect(csv).toContain("RACE.MI");
  });
});
