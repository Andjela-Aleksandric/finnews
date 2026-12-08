import type { Lang, PortfolioState, ResearchNote } from "./types";

export interface ResearchPaper {
  id: string;
  t: string;
  ts?: string;
  a?: string;
  v?: string;
  y?: string;
  u?: string;
  c?: number;
  ab?: string;
  tp?: string[];
  ps?: number;
  f?: Partial<Record<Lang, string>>;
}

export type FocusFilterKey = "dfl" | "anfis" | "iba" | "portfolio";

export interface FocusFilterDef {
  key: FocusFilterKey;
  sr: string;
  en: string;
  pattern: RegExp;
}

export const RESEARCH_FOCUS_FILTERS: FocusFilterDef[] = [
  {
    key: "dfl",
    sr: "DFL",
    en: "DFL",
    pattern: /\b(?:dfl|decision[- ]focused|predict[- ]then[- ]optimize|smart\s+predict|differentiable\s+optimization)\b/i,
  },
  {
    key: "anfis",
    sr: "ANFIS",
    en: "ANFIS",
    pattern: /\b(?:anfis|neuro[- ]fuzzy|adaptive\s+neuro[- ]fuzzy|fuzzy\s+neural)\b/i,
  },
  {
    key: "iba",
    sr: "IBA",
    en: "IBA",
    pattern: /\b(?:iba|interpolative\s+boolean|boolean[- ]consistent\s+fuzzy|generalized\s+boolean\s+polynomial)\b/i,
  },
  {
    key: "portfolio",
    sr: "Portfolio optimizacija",
    en: "Portfolio optimization",
    pattern: /\b(?:portfolio\s+optimi[sz]ation|mean[- ]variance|asset\s+allocation|black[- ]litterman|risk\s+parity|markowitz|sharpe\s+ratio)\b/i,
  },
];

export function matchesFocusFilter(paper: ResearchPaper | null | undefined, focusKey: FocusFilterKey | null): boolean {
  if (!focusKey) return true;
  if (!paper) return false;
  const def = RESEARCH_FOCUS_FILTERS.find((f) => f.key === focusKey);
  if (!def) return true;
  const haystack = [
    paper.t,
    paper.ts,
    paper.ab,
    paper.v,
    ...(paper.tp || []),
    paper.f?.en,
    paper.f?.sr,
  ]
    .filter(Boolean)
    .join(" ");
  return def.pattern.test(haystack);
}

export function isProfileUnlocked(state: PortfolioState | null | undefined): boolean {
  if (!state) return false;
  return Boolean(
    state.cloudName ||
      (state.txns && state.txns.length > 0) ||
      (state.assets && state.assets.length > 0) ||
      (state.watchlist && state.watchlist.length > 0) ||
      (state.dividends && state.dividends.length > 0) ||
      (state.researchNotes && Object.keys(state.researchNotes).length > 0),
  );
}

export function getPaperNote(
  state: Pick<PortfolioState, "researchNotes"> | null | undefined,
  paperId: string,
): ResearchNote | null {
  if (!state?.researchNotes || !paperId) return null;
  const note = state.researchNotes[paperId];
  return note && typeof note.text === "string" && note.text.trim() ? note : null;
}

export function setPaperNote(
  current: Record<string, ResearchNote> | undefined,
  paperId: string,
  text: string,
  nowIso = new Date().toISOString(),
): Record<string, ResearchNote> {
  const next: Record<string, ResearchNote> = { ...(current || {}) };
  const cleaned = text.trim();
  if (!cleaned) {
    delete next[paperId];
  } else {
    next[paperId] = { text: cleaned, updatedAt: nowIso };
  }
  return next;
}

function extractYear(y?: string): string {
  const m = String(y || "").match(/\d{4}/);
  return m ? m[0] : "";
}

function extractDoi(url?: string): string {
  const raw = String(url || "").trim();
  if (!raw) return "";
  const m = raw.match(/(?:doi\.org\/|doi:)(10\.\d{4,9}\/[^\s?#]+)/i);
  return m ? m[1].replace(/[.,;)]+$/, "") : "";
}

function splitAuthors(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(/\s*(?:;|,|\band\b)\s*/i)
    .map((s) => s.replace(/\bet al\.?/gi, "").trim())
    .filter(Boolean);
}

function asciiSlug(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "")
    .toLowerCase();
}

function makeCiteKey(paper: ResearchPaper): string {
  const authors = splitAuthors(paper.a);
  const firstAuthor = authors[0] || "paper";
  const lastName = asciiSlug(firstAuthor.split(/\s+/).slice(-1)[0] || "paper") || "paper";
  const year = extractYear(paper.y) || "nd";
  const stop = new Set(["the", "and", "for", "with", "from", "using", "into", "over", "under"]);
  const words = String(paper.t || "")
    .split(/[^a-zA-Z0-9]+/)
    .map((w) => asciiSlug(w))
    .filter((w) => w.length >= 3 && !stop.has(w));
  const titleWord = words[0] || asciiSlug(paper.id).slice(0, 8) || "study";
  return `${lastName}${year}${titleWord}`;
}

function escapeBibtex(s: string): string {
  return String(s || "")
    .replace(/\\/g, "\\\\")
    .replace(/\{/g, "\\{")
    .replace(/\}/g, "\\}")
    .replace(/\r?\n+/g, " ")
    .trim();
}

export function paperToBibtex(paper: ResearchPaper, note?: ResearchNote | null): string {
  const key = makeCiteKey(paper);
  const year = extractYear(paper.y);
  const doi = extractDoi(paper.u);
  const authors = splitAuthors(paper.a);
  const fields: [string, string][] = [
    ["title", `{${escapeBibtex(paper.t)}}`],
  ];
  if (authors.length) fields.push(["author", escapeBibtex(authors.join(" and "))]);
  if (paper.v) fields.push(["journal", escapeBibtex(paper.v)]);
  if (year) fields.push(["year", year]);
  if (doi) fields.push(["doi", escapeBibtex(doi)]);
  if (paper.u) fields.push(["url", escapeBibtex(paper.u)]);
  if (paper.ab) fields.push(["abstract", escapeBibtex(paper.ab)]);
  if (note?.text?.trim()) fields.push(["note", escapeBibtex(note.text)]);

  const body = fields.map(([k, v]) => `  ${k} = {${v}}`).join(",\n");
  return `@article{${key},\n${body}\n}`;
}

export function papersToBibtex(
  papers: ResearchPaper[],
  notes?: Record<string, ResearchNote> | null,
): string {
  return papers.map((p) => paperToBibtex(p, notes?.[p.id])).join("\n\n");
}

function cleanRisLine(s: string): string {
  return String(s || "").replace(/\r?\n+/g, " ").trim();
}

export function paperToRis(paper: ResearchPaper, note?: ResearchNote | null): string {
  const lines: string[] = ["TY  - JOUR"];
  if (paper.t) lines.push(`TI  - ${cleanRisLine(paper.t)}`);
  for (const author of splitAuthors(paper.a)) {
    lines.push(`AU  - ${cleanRisLine(author)}`);
  }
  if (paper.v) lines.push(`JO  - ${cleanRisLine(paper.v)}`);
  const year = extractYear(paper.y);
  if (year) lines.push(`PY  - ${year}`);
  const doi = extractDoi(paper.u);
  if (doi) lines.push(`DO  - ${doi}`);
  if (paper.u) lines.push(`UR  - ${cleanRisLine(paper.u)}`);
  if (paper.ab) lines.push(`AB  - ${cleanRisLine(paper.ab)}`);
  if (note?.text?.trim()) lines.push(`N1  - ${cleanRisLine(note.text)}`);
  lines.push("ER  - ");
  return lines.join("\n");
}

export function papersToRis(
  papers: ResearchPaper[],
  notes?: Record<string, ResearchNote> | null,
): string {
  return papers.map((p) => paperToRis(p, notes?.[p.id])).join("\n\n");
}
