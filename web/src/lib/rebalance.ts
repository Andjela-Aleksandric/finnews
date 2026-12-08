import type { StockItem, ValuedAsset, ValuedPosition } from "./types";

// Francuski porez na finansijske transakcije (FTT) kao eksplicitno pravilo sa izvorom i datumom provere.
export const FRENCH_FTT_RULE = {
  rate: 0.004, // 0,40% pri kupovini akcija francuskih kompanija (> 1 mlrd. EUR tržišne kapitalizacije)
  effectiveDate: "2025-04-01",
  verifiedDate: "2026-12-08",
  source: "Loi de finances pour 2025 (Art. 235 ter ZD CGI) / legifiscal.fr",
} as const;

export function appliesFrenchFtt(ticker: string, stock?: StockItem): boolean {
  if (!ticker) return false;
  if (stock?.etf) return false;
  const upper = ticker.toUpperCase();
  if (upper.endsWith(".PA")) return true;
  const c = String(stock?.country || "").toLowerCase();
  return c === "france" || c === "fr";
}

export interface BrokerFeeConfig {
  commissionPct: number | null; // npr. 0.15 za 0,15%
  commissionMinEur: number | null; // npr. 5 za minimum 5 EUR
  exchangeFeeEur: number | null; // fiksna naknada po berzi u EUR
  fxPct: number | null; // FX konverzija u % (primenjuje se ako se kupuje u drugoj valuti)
}

export interface RebalanceSettings {
  assetTargets: Record<string, number>; // ciljni udeli po klasama imovine (u %, npr. etf: 60)
  tickerTargets: Record<string, number>; // ciljni udeli po tikerima (u %, npr. VWCE.DE: 50)
  brokerFees: BrokerFeeConfig;
}

export const EMPTY_REBALANCE_SETTINGS: RebalanceSettings = {
  assetTargets: {},
  tickerTargets: {},
  brokerFees: {
    commissionPct: null,
    commissionMinEur: null,
    exchangeFeeEur: null,
    fxPct: null,
  },
};

export function isBrokerFeesConfigured(fees: BrokerFeeConfig | null | undefined): boolean {
  if (!fees) return false;
  return (
    (fees.commissionPct !== null && Number.isFinite(fees.commissionPct)) ||
    (fees.commissionMinEur !== null && Number.isFinite(fees.commissionMinEur)) ||
    (fees.exchangeFeeEur !== null && Number.isFinite(fees.exchangeFeeEur)) ||
    (fees.fxPct !== null && Number.isFinite(fees.fxPct))
  );
}

export function estimateOrderCost(
  grossEur: number,
  ticker: string,
  currency: string,
  fees: BrokerFeeConfig | null | undefined,
  stock?: StockItem,
): {
  feesConfigured: boolean;
  brokerFeeEur: number | null;
  fxFeeEur: number | null;
  frenchFttEur: number;
  totalCostEur: number | null;
  netInvestedEur: number | null;
} {
  const frenchFttEur = appliesFrenchFtt(ticker, stock) ? grossEur * FRENCH_FTT_RULE.rate : 0;
  if (!isBrokerFeesConfigured(fees) || !fees) {
    return {
      feesConfigured: false,
      brokerFeeEur: null,
      fxFeeEur: null,
      frenchFttEur,
      totalCostEur: null,
      netInvestedEur: null,
    };
  }
  const pctFee = fees.commissionPct ? grossEur * (fees.commissionPct / 100) : 0;
  const minFee = fees.commissionMinEur || 0;
  const comm = Math.max(pctFee, minFee);
  const exch = fees.exchangeFeeEur || 0;
  const fx = currency !== "EUR" && fees.fxPct ? grossEur * (fees.fxPct / 100) : 0;
  const brokerFeeEur = comm + exch;
  const totalCostEur = brokerFeeEur + fx + frenchFttEur;
  return {
    feesConfigured: true,
    brokerFeeEur,
    fxFeeEur: fx,
    frenchFttEur,
    totalCostEur,
    netInvestedEur: Math.max(0, grossEur - totalCostEur),
  };
}

export interface AllocationSuggestion {
  key: string;
  level: "asset" | "ticker";
  currentEur: number;
  currentPct: number;
  targetPct: number;
  suggestedEur: number;
  afterPct: number;
  currency: string;
  frenchFttEur: number;
  brokerFeeEur: number | null;
  fxFeeEur: number | null;
  netInvestedEur: number | null;
}

export interface TopUpPlan {
  amountEur: number;
  currentTotalEur: number;
  afterTotalEur: number;
  feesConfigured: boolean;
  assetSuggestions: AllocationSuggestion[];
  tickerSuggestions: AllocationSuggestion[];
  assetTargetSum: number;
  tickerTargetSum: number;
}

function classifyPosition(p: ValuedPosition, stockMap: Record<string, StockItem>): string {
  const s = stockMap[p.ticker];
  if (s?.etf) return "etf";
  return "equity";
}

function allocateDeficits(
  amountEur: number,
  currentByKey: Record<string, number>,
  targetsPct: Record<string, number>,
  currentTotal: number,
): Record<string, number> {
  const afterTotal = currentTotal + amountEur;
  if (amountEur <= 0 || afterTotal <= 0) return {};

  const deficits: { key: string; deficit: number }[] = [];
  for (const [key, pctVal] of Object.entries(targetsPct)) {
    if (!Number.isFinite(pctVal) || pctVal <= 0) continue;
    const targetEur = afterTotal * (pctVal / 100);
    const curEur = currentByKey[key] || 0;
    const diff = targetEur - curEur;
    if (diff > 0) deficits.push({ key, deficit: diff });
  }
  const totalDeficit = deficits.reduce((acc, d) => acc + d.deficit, 0);
  if (totalDeficit <= 0) return {};

  const alloc: Record<string, number> = {};
  for (const d of deficits) {
    alloc[d.key] = (amountEur * d.deficit) / totalDeficit;
  }
  return alloc;
}

export function computeTopUpPlan(
  amountEur: number,
  valuedPositions: ValuedPosition[],
  valuedAssets: ValuedAsset[],
  settings: RebalanceSettings | null | undefined,
  stockMap: Record<string, StockItem>,
): TopUpPlan {
  const cfg = settings || EMPTY_REBALANCE_SETTINGS;
  const feesConfigured = isBrokerFeesConfigured(cfg.brokerFees);

  const currentAssetEur: Record<string, number> = {};
  const currentTickerEur: Record<string, number> = {};
  let currentTotalEur = 0;

  for (const p of valuedPositions) {
    const v = p.value || 0;
    if (v <= 0) continue;
    currentTotalEur += v;
    const clsKey = classifyPosition(p, stockMap);
    currentAssetEur[clsKey] = (currentAssetEur[clsKey] || 0) + v;
    currentTickerEur[p.ticker] = (currentTickerEur[p.ticker] || 0) + v;
  }
  for (const a of valuedAssets) {
    const v = a.value || 0;
    if (v <= 0) continue;
    currentTotalEur += v;
    currentAssetEur[a.kind] = (currentAssetEur[a.kind] || 0) + v;
  }

  const afterTotalEur = currentTotalEur + Math.max(0, amountEur);

  // Nivo 1: klase imovine
  const assetTargets = cfg.assetTargets || {};
  const assetAlloc = allocateDeficits(Math.max(0, amountEur), currentAssetEur, assetTargets, currentTotalEur);
  const assetKeys = [...new Set([...Object.keys(assetTargets), ...Object.keys(currentAssetEur)])].filter(
    (k) => (assetTargets[k] || 0) > 0 || (currentAssetEur[k] || 0) > 0,
  );
  const assetSuggestions: AllocationSuggestion[] = assetKeys
    .map((key) => {
      const cur = currentAssetEur[key] || 0;
      const sug = assetAlloc[key] || 0;
      const tgt = assetTargets[key] || 0;
      const cost = sug > 0 ? estimateOrderCost(sug, "", "EUR", cfg.brokerFees) : null;
      return {
        key,
        level: "asset" as const,
        currentEur: cur,
        currentPct: currentTotalEur > 0 ? (cur / currentTotalEur) * 100 : 0,
        targetPct: tgt,
        suggestedEur: sug,
        afterPct: afterTotalEur > 0 ? ((cur + sug) / afterTotalEur) * 100 : 0,
        currency: "EUR",
        frenchFttEur: 0,
        brokerFeeEur: cost ? cost.brokerFeeEur : null,
        fxFeeEur: cost ? cost.fxFeeEur : null,
        netInvestedEur: cost ? cost.netInvestedEur : null,
      };
    })
    .sort((a, b) => b.suggestedEur - a.suggestedEur || b.targetPct - a.targetPct);

  // Nivo 2: po tikerima
  const tickerTargets = cfg.tickerTargets || {};
  const tickerAlloc = allocateDeficits(Math.max(0, amountEur), currentTickerEur, tickerTargets, currentTotalEur);
  const tickerKeys = [...new Set([...Object.keys(tickerTargets), ...Object.keys(currentTickerEur)])].filter(
    (k) => (tickerTargets[k] || 0) > 0 || (currentTickerEur[k] || 0) > 0,
  );
  const tickerSuggestions: AllocationSuggestion[] = tickerKeys
    .map((key) => {
      const cur = currentTickerEur[key] || 0;
      const sug = tickerAlloc[key] || 0;
      const tgt = tickerTargets[key] || 0;
      const stock = stockMap[key];
      const ccy = (stock && stock.currency) || (key.includes(".") ? "EUR" : "USD");
      const cost = sug > 0 ? estimateOrderCost(sug, key, ccy, cfg.brokerFees, stock) : null;
      return {
        key,
        level: "ticker" as const,
        currentEur: cur,
        currentPct: currentTotalEur > 0 ? (cur / currentTotalEur) * 100 : 0,
        targetPct: tgt,
        suggestedEur: sug,
        afterPct: afterTotalEur > 0 ? ((cur + sug) / afterTotalEur) * 100 : 0,
        currency: ccy,
        frenchFttEur: cost ? cost.frenchFttEur : 0,
        brokerFeeEur: cost ? cost.brokerFeeEur : null,
        fxFeeEur: cost ? cost.fxFeeEur : null,
        netInvestedEur: cost ? cost.netInvestedEur : null,
      };
    })
    .sort((a, b) => b.suggestedEur - a.suggestedEur || b.targetPct - a.targetPct);

  const assetTargetSum = Object.values(assetTargets).reduce((a, b) => a + (Number(b) || 0), 0);
  const tickerTargetSum = Object.values(tickerTargets).reduce((a, b) => a + (Number(b) || 0), 0);

  return {
    amountEur: Math.max(0, amountEur),
    currentTotalEur,
    afterTotalEur,
    feesConfigured,
    assetSuggestions,
    tickerSuggestions,
    assetTargetSum,
    tickerTargetSum,
  };
}
