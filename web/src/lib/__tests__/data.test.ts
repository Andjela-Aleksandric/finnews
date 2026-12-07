import { describe, expect, it } from "vitest";
import { dedupe, relevance, series } from "../data";
import type { NewsItem, PriceMap } from "../types";

describe("data helpers", () => {
  it("decompresses compact price date series correctly", () => {
    const prices: PriceMap = {
      "VWCE.DE": {
        d0: "2025-12-30",
        d: ["12-30", "12-31", "2026-01-02", "02-01", "02-03"],
        c: [120, 121, 122, 125, 126],
      },
    };
    const pts = series(prices, "VWCE.DE");
    expect(pts).toEqual([
      { time: "2025-12-30", value: 120 },
      { time: "2025-12-31", value: 121 },
      { time: "2026-01-02", value: 122 },
      { time: "2026-02-01", value: 125 },
      { time: "2026-02-03", value: 126 },
    ]);
    expect(series(prices, "MISSING")).toEqual([]);
  });

  it("clusters duplicate headlines and prefers higher-trust source", () => {
    const items: NewsItem[] = [
      {
        id: "a",
        s: "Yahoo Finance",
        c: "Tržišta",
        l: "en",
        t: "European Central Bank keeps deposit rate unchanged at meeting",
        p: "2026-04-10T10:00:00Z",
      },
      {
        id: "b",
        s: "Reuters",
        c: "Tržišta",
        l: "en",
        t: "European Central Bank keeps deposit rate unchanged after meeting",
        p: "2026-04-10T10:05:00Z",
      },
      {
        id: "c",
        s: "CNBC",
        c: "Tech",
        l: "en",
        t: "Nvidia announces new datacenter GPU architecture",
        p: "2026-04-10T09:00:00Z",
      },
    ];

    const out = dedupe(items, 10);
    expect(out.kept).toHaveLength(2);
    expect(out.kept[0].id).toBe("a");
    expect(out.extra["a"]).toBe(1);
    expect(out.kept[1].id).toBe("c");
  });

  it("scores fresher and higher-priority items above stale low-priority ones", () => {
    const fresh: NewsItem = {
      id: "fresh",
      s: "Reuters",
      c: "Tržišta",
      l: "en",
      t: "Fresh breaking news",
      p: new Date().toISOString(),
      k: 5,
    };
    const old: NewsItem = {
      id: "old",
      s: "Blog",
      c: "Tržišta",
      l: "en",
      t: "Old update",
      p: new Date(Date.now() - 10 * 864e5).toISOString(),
      k: 2,
    };
    expect(relevance(fresh, 7)).toBeGreaterThan(relevance(old, 7));
  });
});
