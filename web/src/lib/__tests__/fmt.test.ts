import { describe, expect, it } from "vitest";
import { big, eur, itAi, itDesc, itSum, itTitle, num, pct } from "../fmt";
import type { NewsItem } from "../types";

describe("formatting helpers", () => {
  it("formats numbers, percentages, EUR amounts, and large values", () => {
    expect(num(null)).toBe("-");
    expect(num(12.345, 2, "en")).toBe("12.35");
    expect(num(12.345, 2, "sr")).toBe("12,35");
    expect(pct(0.0525, 2, "en")).toBe("+5.25%");
    expect(pct(-0.012, 1, "en")).toBe("-1.2%");
    expect(pct(null)).toBe("-");
    expect(eur(1234.56, 0, "en")).toBe("€1,235");
    expect(eur(-42.4, 0, "sr")).toBe("-42 €");
    expect(big(1_500_000_000_000, "en")).toBe("1.5T");
    expect(big(25_400_000_000, "en")).toBe("25.4B");
    expect(big(12_000_000, "sr")).toBe("12,0 mil.");
  });

  it("picks localized titles, descriptions, AI summaries, and fallback summaries", () => {
    const item: NewsItem = {
      id: "1",
      s: "Reuters",
      c: "Tržišta",
      l: "en",
      t: "ECB holds rates steady",
      d: "Original English description.",
      p: "2026-04-10T10:00:00Z",
      tr: { sr: ["ECB zadržava kamate", "Srpski opis vesti."] },
      b: {
        sr: "Sažetak na srpskom.",
        en: "Summary in English.",
      },
    };

    expect(itTitle(item, "sr")).toBe("ECB zadržava kamate");
    expect(itTitle(item, "en")).toBe("ECB holds rates steady");
    expect(itDesc(item, "sr")).toBe("Srpski opis vesti.");
    expect(itDesc(item, "en")).toBe("Original English description.");
    expect(itAi(item, "sr")).toBe("Sažetak na srpskom.");
    expect(itSum(item, "en")).toBe("Summary in English.");
  });
});
