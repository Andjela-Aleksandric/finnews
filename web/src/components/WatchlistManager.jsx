import { useState } from "react";
import { Bell, Plus, Trash2 } from "lucide-react";
import { useLang } from "../lib/i18n";
import { cls, pct } from "../lib/fmt";
import { normalizeWatchlist } from "../lib/watchlist";
import { useRoute } from "./Shell";
import { Card, SectionTitle, toast } from "./ui";

export default function WatchlistManager({ state, stockMap, onSave }) {
  const { lang } = useLang();
  const { go } = useRoute();
  const L = (sr, en) => (lang === "en" ? en : sr);
  const rules = normalizeWatchlist(state?.watchlist);

  const [ticker, setTicker] = useState("");
  const [dropPct, setDropPct] = useState("3");
  const [alertEarnings, setAlertEarnings] = useState(true);
  const [alertNews, setAlertNews] = useState(true);

  const addRule = async (e) => {
    e.preventDefault();
    const tk = ticker.trim().toUpperCase();
    if (!tk) return;
    const dp = dropPct.trim() ? Number(dropPct.replace(",", ".")) : null;
    if (dp !== null && (!Number.isFinite(dp) || dp <= 0 || dp > 90)) {
      toast(L("Unesi procenat pada između 0.1 i 90.", "Enter a drop percentage between 0.1 and 90."), "err");
      return;
    }
    const next = [
      ...rules.filter((r) => r.ticker !== tk),
      { ticker: tk, dropPct: dp, alertEarnings, alertNews },
    ];
    await onSave({ ...state, watchlist: next });
    setTicker("");
    toast(L(`Dodato na listu praćenja (${tk}). Sačuvaj profil u cloud-u.`, `Added ${tk} to watchlist. Save profile to cloud.`));
  };

  const removeRule = async (tk) => {
    const next = rules.filter((r) => r.ticker !== tk);
    await onSave({ ...state, watchlist: next });
  };

  return (
    <section className="mt-8">
      <SectionTitle>
        <span className="inline-flex items-center gap-2">
          <Bell size={18} className="text-wine-400" />
          {L("Lista praćenja i pravila alarma", "Watchlist & alert rules")}
        </span>
      </SectionTitle>
      <Card hover={false} className="space-y-4 p-4 md:p-5">
        <p className="text-xs leading-relaxed text-cream-400">
          {L(
            "Lista praćenja čuva se isključivo u šifrovanom profilu. Kad je profil otključan, aktivni signali (pad, objava zarade ili važna vest) ističu se na strani Danas.",
            "Watchlist rules are stored only in your encrypted profile. When unlocked, triggered alerts (drop, earnings or key news) are highlighted on the Today page.",
          )}
        </p>

        <form onSubmit={addRule} className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end">
          <label className="sm:col-span-3">
            <span className="mb-1 block text-xs font-medium text-cream-300">{L("Tiker", "Ticker")}</span>
            <input
              value={ticker}
              onChange={(e) => setTicker(e.target.value)}
              placeholder="NVDA, VWCE.DE..."
              className="field font-mono text-sm uppercase"
            />
          </label>
          <label className="sm:col-span-3">
            <span className="mb-1 block text-xs font-medium text-cream-300">{L("Alarm pri padu (%)", "Drop alert (%)")}</span>
            <input
              type="number"
              step="0.5"
              min="0.1"
              max="90"
              value={dropPct}
              onChange={(e) => setDropPct(e.target.value)}
              placeholder="3"
              className="field font-mono text-sm"
            />
          </label>
          <div className="flex flex-wrap items-center gap-4 py-2 sm:col-span-4">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-cream-200">
              <input type="checkbox" checked={alertEarnings} onChange={(e) => setAlertEarnings(e.target.checked)} />
              {L("Zarade (7d)", "Earnings (7d)")}
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-cream-200">
              <input type="checkbox" checked={alertNews} onChange={(e) => setAlertNews(e.target.checked)} />
              {L("Važne vesti", "Key news")}
            </label>
          </div>
          <div className="sm:col-span-2">
            <button type="submit" className="btn btn-primary w-full">
              <Plus size={15} /> {L("Dodaj", "Add")}
            </button>
          </div>
        </form>

        {rules.length > 0 && (
          <ul className="divide-y divide-ink-600 border-t border-ink-600 pt-2">
            {rules.map((r) => {
              const s = stockMap && stockMap[r.ticker];
              return (
                <li key={r.ticker} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <button
                    type="button"
                    onClick={() => go("/akcije/" + encodeURIComponent(r.ticker))}
                    className="min-w-0 flex-1 text-left hover:text-wine-400"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-semibold text-cream-50">{r.ticker}</span>
                      {s?.xetra?.t && s.xetra.t !== r.ticker && (
                        <span className="font-mono text-xs text-wine-400">({s.xetra.t})</span>
                      )}
                      {s?.name && <span className="truncate text-xs text-cream-400">{s.name}</span>}
                      {s && typeof s.r1d === "number" && (
                        <span className={cls("font-mono text-xs font-medium", s.r1d >= 0 ? "text-up" : "text-down")}>
                          {pct(s.r1d, 2, lang)}
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex flex-wrap gap-2 text-[11px] text-cream-400">
                      {r.dropPct && <span>{L(`Pad >= ${r.dropPct}%`, `Drop >= ${r.dropPct}%`)}</span>}
                      {r.alertEarnings && <span>· {L("Objava zarade", "Earnings")}</span>}
                      {r.alertNews && <span>· {L("Važna vest", "Key news")}</span>}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => removeRule(r.ticker)}
                    aria-label={L(`Ukloni ${r.ticker}`, `Remove ${r.ticker}`)}
                    className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-cream-400 hover:bg-ink-800 hover:text-down"
                  >
                    <Trash2 size={15} />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </section>
  );
}
