import type { NewsItem } from "./types";

export interface WatchlistRule {
  ticker: string;
  dropPct?: number | null;
  alertEarnings?: boolean;
  alertNews?: boolean;
  note?: string;
}

export interface MoverQuote {
  n?: string;
  name?: string;
  p?: number | null;
  price?: number | null;
  c?: string;
  currency?: string;
  r1d?: number | null;
  x?: string;
  earn?: string;
  exdiv?: string;
}

export type WatchlistAlertKind = "drop" | "earnings" | "news";

export interface WatchlistAlert {
  ticker: string;
  name: string;
  kind: WatchlistAlertKind;
  detailSr: string;
  detailEn: string;
  r1d?: number | null;
  date?: string;
  newsId?: string;
}

export function normalizeWatchlist(raw: unknown[] | null | undefined): WatchlistRule[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: WatchlistRule[] = [];
  for (const item of raw) {
    let rule: WatchlistRule | null = null;
    if (typeof item === "string" && item.trim()) {
      rule = { ticker: item.trim().toUpperCase(), dropPct: null, alertEarnings: true, alertNews: true };
    } else if (item && typeof item === "object" && "ticker" in item) {
      const obj = item as Record<string, unknown>;
      const tk = String(obj.ticker || "").trim().toUpperCase();
      if (!tk) continue;
      const dp = obj.dropPct !== undefined && obj.dropPct !== null && obj.dropPct !== "" ? Number(obj.dropPct) : null;
      rule = {
        ticker: tk,
        dropPct: dp !== null && Number.isFinite(dp) && dp > 0 ? dp : null,
        alertEarnings: obj.alertEarnings !== undefined ? Boolean(obj.alertEarnings) : true,
        alertNews: obj.alertNews !== undefined ? Boolean(obj.alertNews) : true,
        note: obj.note ? String(obj.note) : undefined,
      };
    }
    if (rule && !seen.has(rule.ticker)) {
      seen.add(rule.ticker);
      out.push(rule);
    }
  }
  return out;
}

export function evaluateWatchlistAlerts(
  rawRules: unknown[] | null | undefined,
  movers: Record<string, MoverQuote> | null | undefined,
  newsItems: NewsItem[] | null | undefined,
  todayIso: string = new Date().toISOString().slice(0, 10),
): WatchlistAlert[] {
  const rules = normalizeWatchlist(rawRules);
  if (!rules.length) return [];
  const map = movers || {};
  const news = Array.isArray(newsItems) ? newsItems : [];
  const end7 = new Date(new Date(todayIso + "T12:00:00Z").getTime() + 7 * 864e5).toISOString().slice(0, 10);
  const alerts: WatchlistAlert[] = [];

  for (const r of rules) {
    const q = map[r.ticker];
    const name = (q && (q.n || q.name)) || r.ticker;

    // 1. Pad veći od zadatog procenta
    if (r.dropPct && r.dropPct > 0 && q && typeof q.r1d === "number" && q.r1d <= -(r.dropPct / 100)) {
      const pctStr = Math.abs(q.r1d * 100).toFixed(2);
      alerts.push({
        ticker: r.ticker,
        name,
        kind: "drop",
        r1d: q.r1d,
        detailSr: `Pad od ${pctStr}% (prag -${r.dropPct}%)`,
        detailEn: `Drop of ${pctStr}% (threshold -${r.dropPct}%)`,
      });
    }

    // 2. Objava zarade u narednih 7 dana
    if (r.alertEarnings && q && q.earn && q.earn >= todayIso && q.earn <= end7) {
      alerts.push({
        ticker: r.ticker,
        name,
        kind: "earnings",
        date: q.earn,
        detailSr: `Objava rezultata ${q.earn}`,
        detailEn: `Earnings release on ${q.earn}`,
      });
    }

    // 3. Važna vest vezana za tiker
    if (r.alertNews) {
      const match = news.find(
        (n) =>
          (n.tk && n.tk.toUpperCase() === r.ticker) ||
          ((n.k || 0) >= 5 && (n.t || "").toUpperCase().includes(r.ticker)),
      );
      if (match) {
        const srTitle = (match.tr && match.tr.sr && match.tr.sr[0]) || match.t;
        alerts.push({
          ticker: r.ticker,
          name,
          kind: "news",
          newsId: match.id,
          detailSr: srTitle,
          detailEn: match.t,
        });
      }
    }
  }

  const order: Record<WatchlistAlertKind, number> = { drop: 0, earnings: 1, news: 2 };
  return alerts.sort((a, b) => order[a.kind] - order[b.kind] || a.ticker.localeCompare(b.ticker));
}
