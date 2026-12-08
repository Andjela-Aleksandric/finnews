import { describe, expect, it } from "vitest";
import {
  getPaperNote,
  isProfileUnlocked,
  matchesFocusFilter,
  paperToBibtex,
  paperToRis,
  papersToBibtex,
  papersToRis,
  setPaperNote,
  type ResearchPaper,
} from "../researchTools";
import type { PortfolioState } from "../types";

const SAMPLE_DFL: ResearchPaper = {
  id: "W1",
  t: "Decision-Focused Learning for Portfolio Optimization",
  a: "Jane Doe, John Smith",
  v: "Journal of Machine Learning Research",
  y: "2026-04-12",
  u: "https://doi.org/10.1234/jmlr.2026.01",
  ab: "We study predict-then-optimize pipelines with mean-variance portfolio allocation.",
};

const SAMPLE_ANFIS: ResearchPaper = {
  id: "W2",
  t: "Adaptive Neuro-Fuzzy Inference Systems for Volatility Forecasting",
  a: "Marko Petrović",
  v: "Expert Systems with Applications",
  y: "2025-11-01",
  u: "https://arxiv.org/abs/2511.00001",
  ab: "ANFIS combined with Interpolative Boolean Algebra improves regime switching.",
};

describe("researchTools focus filters", () => {
  it("matches DFL, ANFIS, IBA, and portfolio optimization without false positives", () => {
    expect(matchesFocusFilter(SAMPLE_DFL, "dfl")).toBe(true);
    expect(matchesFocusFilter(SAMPLE_DFL, "portfolio")).toBe(true);
    expect(matchesFocusFilter(SAMPLE_DFL, "anfis")).toBe(false);
    expect(matchesFocusFilter(SAMPLE_DFL, "iba")).toBe(false);

    expect(matchesFocusFilter(SAMPLE_ANFIS, "anfis")).toBe(true);
    expect(matchesFocusFilter(SAMPLE_ANFIS, "iba")).toBe(true);
    expect(matchesFocusFilter(SAMPLE_ANFIS, "dfl")).toBe(false);

    const unrelated: ResearchPaper = {
      id: "W3",
      t: "Calibrated Bond Yields in Euro Area",
      ab: "Monetary transmission across sovereign curves.",
    };
    expect(matchesFocusFilter(unrelated, "iba")).toBe(false);
    expect(matchesFocusFilter(unrelated, null)).toBe(true);
  });
});

describe("researchTools encrypted notes helpers", () => {
  it("creates, reads, and removes notes immutably and detects unlocked profile", () => {
    const empty: PortfolioState = {
      version: 1,
      changed: "",
      txns: [],
      assets: [],
      watchlist: [],
    };
    expect(isProfileUnlocked(empty)).toBe(false);

    const notes = setPaperNote(undefined, "W1", "  Proveri SPO+ loss za doktorat  ", "2026-12-08T08:00:00Z");
    expect(notes.W1).toEqual({
      text: "Proveri SPO+ loss za doktorat",
      updatedAt: "2026-12-08T08:00:00Z",
    });

    const withNotes: PortfolioState = { ...empty, researchNotes: notes };
    expect(isProfileUnlocked(withNotes)).toBe(true);
    expect(getPaperNote(withNotes, "W1")?.text).toBe("Proveri SPO+ loss za doktorat");

    const cleared = setPaperNote(notes, "W1", "   ");
    expect(cleared.W1).toBeUndefined();
  });
});

describe("researchTools Zotero BibTeX and RIS export", () => {
  it("exports valid BibTeX with DOI, authors, and optional private note", () => {
    const bib = paperToBibtex(SAMPLE_DFL, { text: "Ključni rad za poglavlje 3", updatedAt: "2026-12-08T08:00:00Z" });
    expect(bib).toContain("@article{doe2026decision,");
    expect(bib).toContain("author = {Jane Doe and John Smith}");
    expect(bib).toContain("doi = {10.1234/jmlr.2026.01}");
    expect(bib).toContain("year = {2026}");
    expect(bib).toContain("note = {Ključni rad za poglavlje 3}");

    const batch = papersToBibtex([SAMPLE_DFL, SAMPLE_ANFIS]);
    expect(batch).toContain("@article{doe2026decision,");
    expect(batch).toContain("@article{petrovic2025adaptive,");
  });

  it("exports valid RIS with TY/AU/PY/DO/ER tags for Zotero import", () => {
    const ris = paperToRis(SAMPLE_DFL, { text: "Test beleška", updatedAt: "2026-12-08T08:00:00Z" });
    expect(ris).toContain("TY  - JOUR");
    expect(ris).toContain("TI  - Decision-Focused Learning for Portfolio Optimization");
    expect(ris).toContain("AU  - Jane Doe");
    expect(ris).toContain("AU  - John Smith");
    expect(ris).toContain("PY  - 2026");
    expect(ris).toContain("DO  - 10.1234/jmlr.2026.01");
    expect(ris).toContain("N1  - Test beleška");
    expect(ris).toContain("ER  - ");

    const batch = papersToRis([SAMPLE_DFL, SAMPLE_ANFIS]);
    expect(batch.split("ER  - ").length - 1).toBe(2);
  });
});
