import { describe, expect, it } from "vitest";
import { evaluateWatchlistAlerts, normalizeWatchlist } from "../watchlist";
import type { NewsItem } from "../types";

describe("watchlist alert rules", () => {
  it("normalizes legacy string tickers and structured rule objects", () => {
    const res = normalizeWatchlist([
      "msft",
      { ticker: "NVDA", dropPct: 4, alertEarnings: true, alertNews: false },
      { ticker: "MSFT", dropPct: 5 }, // duplicate ignored
    ]);
    expect(res).toHaveLength(2);
    expect(res[0]).toEqual({ ticker: "MSFT", dropPct: null, alertEarnings: true, alertNews: true });
    expect(res[1]).toEqual({ ticker: "NVDA", dropPct: 4, alertEarnings: true, alertNews: false, note: undefined });
  });

  it("triggers drop, earnings, and news alerts when thresholds match", () => {
    const rules = [
      { ticker: "NVDA", dropPct: 3, alertEarnings: true, alertNews: true },
      { ticker: "MSFT", dropPct: 5, alertEarnings: true, alertNews: true },
    ];
    const movers = {
      NVDA: { n: "NVIDIA", p: 130, c: "USD", r1d: -0.042, earn: "2026-12-10" },
      MSFT: { n: "Microsoft", p: 420, c: "USD", r1d: -0.01, earn: "2027-01-25" },
    };
    const news: NewsItem[] = [
      {
        id: "n1",
        s: "Reuters",
        c: "Vesti",
        l: "en",
        t: "MSFT announces major cloud expansion",
        p: "2026-12-08T06:00:00Z",
        k: 7,
        tk: "MSFT",
        tr: { sr: ["MSFT najavljuje veliko širenje oblaka"] },
      },
    ];

    const alerts = evaluateWatchlistAlerts(rules, movers, news, "2026-12-08");
    expect(alerts.map((a) => `${a.ticker}:${a.kind}`)).toEqual(["NVDA:drop", "NVDA:earnings", "MSFT:news"]);
    expect(alerts[0].detailSr).toContain("4.20%");
    expect(alerts[2].newsId).toBe("n1");
  });
});
