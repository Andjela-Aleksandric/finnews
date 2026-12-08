export type Lang = "sr" | "en";

export interface Provenance {
  source: string;
  updated_at: string;
  stale: boolean;
  stale_reason?: string;
}

export interface MarketStripItem {
  n: string;
  v: number;
  ch: number;
  dec: number;
  t?: string;
  source?: string;
  updated_at?: string;
  stale?: boolean;
}

export interface MetaData {
  generated: string;
  last_fetch?: string | null;
  markets?: MarketStripItem[];
  datasets?: Record<string, Provenance>;
  sources?: string[];
  watchlist?: [string, string][];
  ticker_news?: Record<string, number>;
  market_list?: [string, string, number][];
  months?: string[];
}

export interface NewsItem {
  id: string;
  s: string;
  c: string;
  l: string;
  t: string;
  u?: string;
  p: string;
  k?: number;
  d?: string;
  tr?: Partial<Record<Lang, [string, string?]>>;
  f?: number;
  b?: Partial<Record<string, string>>;
  x?: number;
  tk?: string;
}

export interface CompressedPriceSeries {
  d0: string;
  d: string[];
  c: number[];
  src?: string;
  at?: string;
}

export type PriceMap = Record<string, CompressedPriceSeries>;

export interface PricePoint {
  time: string;
  value: number;
}

export interface StockItem {
  ticker: string;
  name: string;
  sector?: string;
  currency?: string;
  price?: number;
  date?: string;
  r1d?: number | null;
  etf?: boolean;
  isin?: string;
  xetra?: { t: string; ex?: string; px?: number | null; r1d?: number | null };
  source?: string;
  updated_at?: string;
  stale?: boolean;
  [key: string]: unknown;
}

export interface Transaction {
  ticker: string;
  name?: string;
  isin?: string;
  side: "buy" | "sell";
  qty: number | string;
  price?: number | string | null;
  fee?: number | string | null;
  d?: string | null;
  status: "filled" | "pending";
  limit_price?: number | string | null;
  note?: string;
  created?: string;
}

export type AssetKind = "gold" | "bond" | "savings" | "cash" | "other";

export interface AssetItem {
  kind: AssetKind;
  name: string;
  amount: number | string;
  currency: "EUR" | "RSD" | "USD" | string;
  rate?: number | null;
  start?: string | null;
  maturity?: string | null;
  gold_base?: number | null;
  created?: string;
}

export interface ReaderConfig {
  repo: string;
  token: string;
}

export interface ResearchNote {
  text: string;
  updatedAt: string;
}

export interface PortfolioState {
  version: number;
  changed: string;
  txns: Transaction[];
  assets: AssetItem[];
  watchlist: unknown[];
  reader?: ReaderConfig | null;
  cloudName?: string;
  settings?: Record<string, unknown>;
  dividends?: unknown[];
  researchNotes?: Record<string, ResearchNote>;
}

export interface Position {
  ticker: string;
  name?: string;
  isin?: string;
  qty: number;
  cost: number;
  realized: number;
}

export interface ValuedPosition extends Position {
  price: number | null;
  currency: string;
  value: number | null;
  avg: number | null;
  pl: number | null;
  plPct: number | null;
  day: number | null;
  dayEur: number | null;
  series: PricePoint[];
  rate: number;
}

export interface ValuedAsset extends AssetItem {
  base: number;
  value: number;
  extra: number | null;
  day: number;
  dayEur: number;
}

export interface HistoryPoint {
  time: string;
  value: number;
  sec: number;
}
