import type { Transaction } from "./types";

export const SERBIAN_TAX_RULES = {
  capitalGainsRate: 0.15,
  dividendRate: 0.15,
  holdingExemptionYears: 10,
  ppOpoDeadlineDays: 30,
  ppdg3rNote: "Polugodišnje prijave za hartije od vrednosti (H1 do 30. jula, H2 do 30. januara naredne godine).",
  source: "Zakon o porezu na dohodak građana (čl. 12, 64, 72a, 77, 78, 95) / Poreska uprava RS",
  verifiedDate: "2026-12-08",
} as const;

export interface DividendEntry {
  id: string;
  date: string; // YYYY-MM-DD
  ticker: string;
  grossAmount: number;
  currency: string;
  foreignWht: number;
  filed?: boolean;
  note?: string;
}

export interface FifoDisposal {
  ticker: string;
  buyDate: string;
  sellDate: string;
  qty: number;
  buyUnitCost: number;
  sellUnitPrice: number;
  costBasis: number;
  proceeds: number;
  gainLoss: number;
  holdingDays: number;
  exempt10y: boolean;
  taxableGain: number;
  period: string; // e.g. "2026-H1"
  dueDate: string; // e.g. "2026-07-30"
}

export interface Ppdg3rPeriodSummary {
  period: string;
  dueDate: string;
  disposalsCount: number;
  totalProceeds: number;
  totalCostBasis: number;
  taxableGains: number;
  taxableLosses: number;
  netTaxable: number;
  exempt10yGain: number;
  estimatedTax15: number;
}

export interface PpOpoItem extends DividendEntry {
  dueDate: string;
  serbiaTax15: number;
  foreignCredit: number;
  serbiaTopUp: number;
}

function addDaysIso(isoDate: string, days: number): string {
  const ms = new Date(isoDate + "T12:00:00Z").getTime();
  if (!Number.isFinite(ms)) return isoDate;
  return new Date(ms + days * 864e5).toISOString().slice(0, 10);
}

function isHeldAtLeast10Years(buyDate: string, sellDate: string): boolean {
  const [by, bm, bd] = buyDate.split("-").map(Number);
  const [sy, sm, sd] = sellDate.split("-").map(Number);
  if (!by || !sy) return false;
  if (sy - by > 10) return true;
  if (sy - by < 10) return false;
  if (sm !== bm) return sm > bm;
  return sd >= bd;
}

function ppdg3rPeriodOf(sellDate: string): { period: string; dueDate: string } {
  const year = Number(sellDate.slice(0, 4)) || new Date().getUTCFullYear();
  const month = Number(sellDate.slice(5, 7)) || 1;
  if (month <= 6) {
    return { period: `${year}-H1`, dueDate: `${year}-07-30` };
  }
  return { period: `${year}-H2`, dueDate: `${year + 1}-01-30` };
}

/** FIFO obračun realizovanih prodaja hartija od vrednosti za obrazac PPDG-3R. */
export function computeFifoDisposals(txns: Transaction[] | null | undefined): FifoDisposal[] {
  if (!Array.isArray(txns) || !txns.length) return [];
  const filled = [...txns]
    .filter((t) => t.status === "filled" && t.d)
    .sort((a, b) => String(a.d || "").localeCompare(String(b.d || "")));

  const lotsByTicker: Record<string, { date: string; qty: number; unitCost: number }[]> = {};
  const disposals: FifoDisposal[] = [];

  for (const tx of filled) {
    const qty = Number(tx.qty) || 0;
    const price = Number(tx.price) || 0;
    const fee = Number(tx.fee) || 0;
    const d = String(tx.d || "").slice(0, 10);
    if (qty <= 0 || price <= 0 || !d) continue;

    const tk = tx.ticker.trim().toUpperCase();
    const lots = (lotsByTicker[tk] ||= []);

    if (tx.side === "buy") {
      lots.push({ date: d, qty, unitCost: (qty * price + fee) / qty });
    } else {
      let remaining = qty;
      const sellNetUnit = (qty * price - fee) / qty;
      const { period, dueDate } = ppdg3rPeriodOf(d);

      while (remaining > 1e-9 && lots.length > 0) {
        const lot = lots[0];
        const take = Math.min(remaining, lot.qty);
        const costBasis = take * lot.unitCost;
        const proceeds = take * sellNetUnit;
        const gainLoss = proceeds - costBasis;
        const holdingDays = Math.max(
          0,
          Math.round((new Date(d + "T12:00:00Z").getTime() - new Date(lot.date + "T12:00:00Z").getTime()) / 864e5),
        );
        const exempt10y = isHeldAtLeast10Years(lot.date, d);

        disposals.push({
          ticker: tk,
          buyDate: lot.date,
          sellDate: d,
          qty: take,
          buyUnitCost: lot.unitCost,
          sellUnitPrice: sellNetUnit,
          costBasis,
          proceeds,
          gainLoss,
          holdingDays,
          exempt10y,
          taxableGain: exempt10y ? 0 : gainLoss,
          period,
          dueDate,
        });

        lot.qty -= take;
        remaining -= take;
        if (lot.qty <= 1e-9) lots.shift();
      }
    }
  }

  return disposals;
}

/** Grupisanje FIFO prodaja po polugodištima (PPDG-3R). */
export function groupPpdg3rPeriods(disposals: FifoDisposal[]): Ppdg3rPeriodSummary[] {
  const map: Record<string, Ppdg3rPeriodSummary> = {};
  for (const d of disposals) {
    const s = (map[d.period] ||= {
      period: d.period,
      dueDate: d.dueDate,
      disposalsCount: 0,
      totalProceeds: 0,
      totalCostBasis: 0,
      taxableGains: 0,
      taxableLosses: 0,
      netTaxable: 0,
      exempt10yGain: 0,
      estimatedTax15: 0,
    });
    s.disposalsCount += 1;
    s.totalProceeds += d.proceeds;
    s.totalCostBasis += d.costBasis;
    if (d.exempt10y) {
      s.exempt10yGain += d.gainLoss;
    } else if (d.gainLoss >= 0) {
      s.taxableGains += d.gainLoss;
    } else {
      s.taxableLosses += Math.abs(d.gainLoss);
    }
  }

  return Object.values(map)
    .map((s) => {
      const netTaxable = s.taxableGains - s.taxableLosses;
      return {
        ...s,
        netTaxable,
        estimatedTax15: netTaxable > 0 ? netTaxable * SERBIAN_TAX_RULES.capitalGainsRate : 0,
      };
    })
    .sort((a, b) => b.period.localeCompare(a.period));
}

/** Obračun poreskog kredita i doplate za dividende iz inostranstva (obrazac PP OPO, rok 30 dana). */
export function computePpOpoLog(dividends: DividendEntry[] | null | undefined): PpOpoItem[] {
  if (!Array.isArray(dividends)) return [];
  return [...dividends]
    .filter((d) => d && d.date && d.ticker && d.grossAmount > 0)
    .map((d) => {
      const serbiaTax15 = d.grossAmount * SERBIAN_TAX_RULES.dividendRate;
      const foreignCredit = Math.min(Math.max(0, d.foreignWht || 0), serbiaTax15);
      const serbiaTopUp = Math.max(0, serbiaTax15 - foreignCredit);
      return {
        ...d,
        dueDate: addDaysIso(d.date, SERBIAN_TAX_RULES.ppOpoDeadlineDays),
        serbiaTax15,
        foreignCredit,
        serbiaTopUp,
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** Izvoz poreskog dnevnika (FIFO prodaje + dividende) u CSV tekst za lokalno preuzimanje. */
export function exportTaxCsv(disposals: FifoDisposal[], dividends: PpOpoItem[]): string {
  const lines: string[] = [
    "Tip,Period_ili_Rok,Tiker,Datum_kupovine,Datum_prodaje_ili_isplate,Kolicina,Nabavna_ili_Bruto,Prodajna_ili_WHT,Dobitak_Gubitak,Oslobodjeno_10g,Procena_poreza_RS",
  ];
  for (const d of disposals) {
    lines.push(
      [
        "PPDG-3R",
        `${d.period} (rok ${d.dueDate})`,
        d.ticker,
        d.buyDate,
        d.sellDate,
        d.qty.toFixed(4),
        d.costBasis.toFixed(2),
        d.proceeds.toFixed(2),
        d.gainLoss.toFixed(2),
        d.exempt10y ? "DA" : "NE",
        (d.taxableGain > 0 ? d.taxableGain * SERBIAN_TAX_RULES.capitalGainsRate : 0).toFixed(2),
      ].join(","),
    );
  }
  for (const div of dividends) {
    lines.push(
      [
        "PP-OPO",
        `rok ${div.dueDate}`,
        div.ticker,
        "",
        div.date,
        "1",
        `${div.grossAmount.toFixed(2)} ${div.currency}`,
        `${div.foreignWht.toFixed(2)} ${div.currency}`,
        "",
        "NE",
        `${div.serbiaTopUp.toFixed(2)} ${div.currency}`,
      ].join(","),
    );
  }
  return lines.join("\n");
}
