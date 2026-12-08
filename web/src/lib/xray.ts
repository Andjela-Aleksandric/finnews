import type { HistoryPoint, StockItem, Transaction, ValuedAsset, ValuedPosition } from "./types";

export interface LookthroughHolding {
  t: string;
  n: string;
  w: number;
  s?: string;
  c?: string;
  r?: string;
}

export interface LookthroughEtf {
  name?: string;
  category?: string;
  source: string;
  as_of: string;
  coverage: number;
  holdings_count: number;
  sectors: Record<string, number>;
  regions: Record<string, number>;
  currencies: Record<string, number>;
  top_holdings: LookthroughHolding[];
  stale?: boolean;
  stale_reason?: string;
}

export interface LookthroughDoc {
  provenance?: { source: string; updated_at: string; stale: boolean };
  count?: number;
  official_count?: number;
  etfs: Record<string, LookthroughEtf>;
}

export interface BreakdownSlice {
  key: string;
  valueEur: number;
  pct: number;
}

export interface OverlapPair {
  a: string;
  b: string;
  overlapPct: number;
  sharedTop: string[];
}

export interface SharedCompany {
  name: string;
  ticker: string;
  weightPct: number;
  sources: string[];
}

export interface XrayResult {
  totalEur: number;
  regions: BreakdownSlice[];
  sectors: BreakdownSlice[];
  currencies: BreakdownSlice[];
  trueUsdPct: number;
  eurTradedUsdPct: number;
  overlapPairs: OverlapPair[];
  sharedCompanies: SharedCompany[];
  twr: number | null;
  mwr: number | null;
  annualDividendGrossEur: number;
  annualDividendNetEur: number;
  lookthroughSources: { ticker: string; source: string; as_of: string; stale?: boolean }[];
}

const SUFFIX_REGION: Record<string, string> = {
  ".DE": "Europe",
  ".PA": "Europe",
  ".AS": "Europe",
  ".MI": "Europe",
  ".MC": "Europe",
  ".BR": "Europe",
  ".IR": "Europe",
  ".SW": "Europe",
  ".L": "Europe",
};

function inferStockRegion(ticker: string, info?: StockItem): string {
  const c = String((info && info.country) || "").toLowerCase();
  if (c.includes("united states") || c === "us") return "US";
  if (["germany", "france", "netherlands", "italy", "spain", "belgium", "ireland", "switzerland", "united kingdom"].some((x) => c.includes(x))) {
    return "Europe";
  }
  for (const [suf, reg] of Object.entries(SUFFIX_REGION)) {
    if (ticker.toUpperCase().endsWith(suf)) return reg;
  }
  return ticker.includes(".") ? "Other" : "US";
}

function inferStockCurrency(ticker: string, info?: StockItem): string {
  if (info && info.currency) return String(info.currency).toUpperCase();
  if (ticker.endsWith(".L")) return "GBP";
  if (ticker.endsWith(".SW")) return "CHF";
  return ticker.includes(".") ? "EUR" : "USD";
}

function addWeighted(bucket: Record<string, number>, key: string, eurVal: number): void {
  if (!eurVal || eurVal <= 0) return;
  const k = key || "Other";
  bucket[k] = (bucket[k] || 0) + eurVal;
}

function toSlices(bucket: Record<string, number>, total: number): BreakdownSlice[] {
  if (total <= 0) return [];
  return Object.entries(bucket)
    .filter(([, v]) => v > 0)
    .map(([key, valueEur]) => ({ key, valueEur, pct: valueEur / total }))
    .sort((a, b) => b.valueEur - a.valueEur);
}

/** Time-Weighted Return iz serije vrednosti portfolija. */
export function computeTwr(hist: HistoryPoint[] | null | undefined): number | null {
  if (!hist || hist.length < 2) return null;
  const first = hist[0].value;
  const last = hist[hist.length - 1].value;
  if (!first || first <= 0 || !last || last <= 0) return null;
  return last / first - 1;
}

/** Money-Weighted Return (anualizovani XIRR) na osnovu stvarnih novčanih tokova transakcija. */
export function computeMwr(
  txns: Transaction[] | null | undefined,
  terminalValueEur: number,
  asOfIso: string = new Date().toISOString().slice(0, 10),
): number | null {
  if (!txns || !txns.length || terminalValueEur <= 0) return null;
  const filled = txns.filter((t) => t.status === "filled" && t.d);
  if (!filled.length) return null;

  const endMs = new Date(asOfIso + "T12:00:00Z").getTime();
  const flows: { tYears: number; amount: number }[] = [];

  for (const tx of filled) {
    const ms = new Date(String(tx.d) + "T12:00:00Z").getTime();
    if (!Number.isFinite(ms)) continue;
    const qty = Number(tx.qty) || 0;
    const px = Number(tx.price) || 0;
    const fee = Number(tx.fee) || 0;
    if (qty <= 0 || px <= 0) continue;
    const yrs = Math.max(0, (endMs - ms) / (365.25 * 864e5));
    const amt = tx.side === "buy" ? -(qty * px + fee) : qty * px - fee;
    flows.push({ tYears: yrs, amount: amt });
  }
  if (!flows.length) return null;
  const maxYrs = Math.max(...flows.map((f) => f.tYears));
  if (maxYrs < 1 / 365) return null;
  flows.push({ tYears: 0, amount: terminalValueEur });

  // NPV(r) = sum(amount * (1 + r)^tYears) = 0
  const npv = (r: number) => flows.reduce((acc, f) => acc + f.amount * Math.pow(1 + r, f.tYears), 0);

  // Bisekcija na [-0.95, 5.0] garantuje konvergenciju bez divergencije Newton-a.
  let lo = -0.95;
  let hi = 5.0;
  let fLo = npv(lo);
  let fHi = npv(hi);
  if (fLo * fHi > 0) return null;

  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    const fMid = npv(mid);
    if (Math.abs(fMid) < 1e-4) return mid;
    if (fLo * fMid <= 0) {
      hi = mid;
      fHi = fMid;
    } else {
      lo = mid;
      fLo = fMid;
    }
  }
  return (lo + hi) / 2;
}

export function computeXray(
  valuedPositions: ValuedPosition[],
  valuedAssets: ValuedAsset[],
  lookthroughDoc: LookthroughDoc | null | undefined,
  stockMap: Record<string, StockItem>,
  txns?: Transaction[],
  hist?: HistoryPoint[],
): XrayResult {
  const regions: Record<string, number> = {};
  const sectors: Record<string, number> = {};
  const currencies: Record<string, number> = {};
  const etfsMap = (lookthroughDoc && lookthroughDoc.etfs) || {};
  const lookthroughSources: { ticker: string; source: string; as_of: string; stale?: boolean }[] = [];

  let totalEur = 0;
  let eurTradedUsdEur = 0;
  let annualDividendGrossEur = 0;
  let annualDividendNetEur = 0;

  // Mapa kompanija za preklapanje (ključ = normalizovan naziv/tiker)
  const companyExposure: Record<string, { name: string; ticker: string; eur: number; sources: Set<string> }> = {};
  const heldEtfs: { ticker: string; holdings: Record<string, { name: string; w: number }> }[] = [];

  for (const p of valuedPositions) {
    const val = p.value || 0;
    if (val <= 0) continue;
    totalEur += val;
    const info = stockMap[p.ticker];
    const lt = etfsMap[p.ticker];

    // Procena godišnje dividende (bruto i neto za rezidenta Srbije)
    const divYield = typeof info?.div_yield === "number" ? info.div_yield : 0;
    const isAccEtf = Boolean(info?.etf) && String(info?.name || p.name || "").toLowerCase().includes("(acc)");
    if (divYield > 0 && !isAccEtf) {
      const gross = val * divYield;
      const isUs = inferStockRegion(p.ticker, info) === "US";
      const net = gross * (isUs ? 0.7 : 0.85);
      annualDividendGrossEur += gross;
      annualDividendNetEur += net;
    }

    if (lt) {
      lookthroughSources.push({ ticker: p.ticker, source: lt.source, as_of: lt.as_of, stale: lt.stale });
      for (const [reg, w] of Object.entries(lt.regions || {})) addWeighted(regions, reg, val * w);
      for (const [sec, w] of Object.entries(lt.sectors || {})) addWeighted(sectors, sec, val * w);
      for (const [ccy, w] of Object.entries(lt.currencies || {})) {
        addWeighted(currencies, ccy, val * w);
        if (ccy === "USD" && p.currency === "EUR") {
          eurTradedUsdEur += val * w;
        }
      }
      const hMap: Record<string, { name: string; w: number }> = {};
      for (const h of lt.top_holdings || []) {
        const key = (h.t || h.n).toUpperCase().replace(/[^A-Z0-9]/g, "");
        if (!key) continue;
        hMap[key] = { name: h.n, w: h.w };
        const rec = (companyExposure[key] ||= { name: h.n, ticker: h.t || key, eur: 0, sources: new Set() });
        rec.eur += val * h.w;
        rec.sources.add(p.ticker);
      }
      if (Object.keys(hMap).length) heldEtfs.push({ ticker: p.ticker, holdings: hMap });
    } else {
      const reg = inferStockRegion(p.ticker, info);
      const sec = (info && info.sector) || (info && info.etf ? "ETF" : "Other");
      const ccy = inferStockCurrency(p.ticker, info);
      addWeighted(regions, reg, val);
      addWeighted(sectors, sec, val);
      addWeighted(currencies, ccy, val);

      const key = p.ticker.toUpperCase().replace(/\.[A-Z]+$/, "").replace(/[^A-Z0-9]/g, "");
      const rec = (companyExposure[key] ||= { name: p.name || p.ticker, ticker: p.ticker, eur: 0, sources: new Set() });
      rec.eur += val;
      rec.sources.add(p.ticker);
    }
  }

  for (const a of valuedAssets) {
    const val = a.value || 0;
    if (val <= 0) continue;
    totalEur += val;
    if (a.kind === "gold") {
      addWeighted(regions, "Global", val);
      addWeighted(sectors, "Precious Metals", val);
      addWeighted(currencies, "USD", val);
    } else if (a.kind === "bond") {
      addWeighted(regions, "Europe", val);
      addWeighted(sectors, "Bonds", val);
      addWeighted(currencies, a.currency || "EUR", val);
    } else {
      addWeighted(regions, "Europe", val);
      addWeighted(sectors, "Cash & Savings", val);
      addWeighted(currencies, a.currency || "EUR", val);
    }
  }

  // Preklapanje između parova ETF-ova: sum(min(wA, wB))
  const overlapPairs: OverlapPair[] = [];
  for (let i = 0; i < heldEtfs.length; i++) {
    for (let j = i + 1; j < heldEtfs.length; j++) {
      const A = heldEtfs[i];
      const B = heldEtfs[j];
      let overlap = 0;
      const shared: { name: string; minW: number }[] = [];
      for (const [k, ha] of Object.entries(A.holdings)) {
        const hb = B.holdings[k];
        if (hb) {
          const mw = Math.min(ha.w, hb.w);
          overlap += mw;
          shared.push({ name: ha.name, minW: mw });
        }
      }
      if (overlap > 0.005) {
        shared.sort((x, y) => y.minW - x.minW);
        overlapPairs.push({
          a: A.ticker,
          b: B.ticker,
          overlapPct: overlap,
          sharedTop: shared.slice(0, 5).map((x) => x.name),
        });
      }
    }
  }
  overlapPairs.sort((a, b) => b.overlapPct - a.overlapPct);

  const sharedCompanies: SharedCompany[] = Object.values(companyExposure)
    .filter((c) => c.sources.size >= 2)
    .map((c) => ({
      name: c.name,
      ticker: c.ticker,
      weightPct: totalEur > 0 ? c.eur / totalEur : 0,
      sources: [...c.sources],
    }))
    .sort((a, b) => b.weightPct - a.weightPct)
    .slice(0, 10);

  const curSlices = toSlices(currencies, totalEur);
  const usdSlice = curSlices.find((x) => x.key === "USD");

  return {
    totalEur,
    regions: toSlices(regions, totalEur),
    sectors: toSlices(sectors, totalEur),
    currencies: curSlices,
    trueUsdPct: usdSlice ? usdSlice.pct : 0,
    eurTradedUsdPct: totalEur > 0 ? eurTradedUsdEur / totalEur : 0,
    overlapPairs,
    sharedCompanies,
    twr: computeTwr(hist),
    mwr: computeMwr(txns, totalEur),
    annualDividendGrossEur,
    annualDividendNetEur,
    lookthroughSources,
  };
}
