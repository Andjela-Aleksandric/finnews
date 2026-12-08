import { ArrowRight, Briefcase, CalendarClock } from "lucide-react";
import { useLang, useT } from "../lib/i18n";
import { cls, eur, pct } from "../lib/fmt";
import { useData } from "../lib/data";
import { usePortfolio } from "../lib/usePortfolio";
import { assetValues, positions, valuation } from "../lib/portfolio";
import { useRoute } from "../components/Shell";
import { Card, ProvenanceBadge, SectionTitle, Skeleton } from "../components/ui";
import { PeriodSummary, StrategyBriefing } from "../components/Summary";
import { OppCard } from "../components/Stocks";

// Blok o portfoliju i listi praćenja prikazuje se isključivo kad je profil otključan.
// Kad je profil zaključan, funkcija vraća null i ne ostavlja prazan okvir.
function UnlockedPortfolioSummary({ state, stocks, prices }) {
  const { lang } = useLang();
  const { go } = useRoute();
  const smap = Object.fromEntries(((stocks && stocks.stocks) || []).map((s) => [s.ticker, s]));
  const vals = valuation(state, prices, smap);
  const assets = assetValues(state, prices);
  const watch = (state.watchlist || [])
    .map((w) => {
      const tk = typeof w === "string" ? w : w && w.ticker;
      return tk ? smap[tk] || { ticker: tk, name: tk } : null;
    })
    .filter(Boolean);

  const secVal = vals.reduce((acc, v) => acc + (v.value || 0), 0);
  const assetVal = assets.reduce((acc, a) => acc + (a.value || 0), 0);
  const total = secVal + assetVal;
  const dayEur = vals.reduce((acc, v) => acc + (v.dayEur || 0), 0) + assets.reduce((acc, a) => acc + (a.dayEur || 0), 0);
  const dayPct = total - dayEur > 0 ? dayEur / (total - dayEur) : null;

  return (
    <section className="min-w-0">
      <SectionTitle
        action={
          <button type="button" onClick={() => go("/portfolio")} className="btn-ghost">
            {lang === "en" ? "Open portfolio" : "Otvori portfolio"} <ArrowRight size={14} />
          </button>
        }
      >
        {lang === "en" ? "Your portfolio & watchlist" : "Tvoj portfolio i praćenje"}
      </SectionTitle>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card hover={false} className="p-4">
          <div className="flex items-center gap-2 stat-label">
            <Briefcase size={13} />
            {lang === "en" ? "Portfolio snapshot" : "Presek portfolija"}
          </div>
          <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2">
            <span className="font-mono text-2xl font-semibold text-cream-50">{eur(total, 0, lang)}</span>
            {dayPct !== null && (
              <span className={cls("font-mono text-sm font-semibold", dayEur >= 0 ? "text-up" : "text-down")}>
                {dayEur >= 0 ? "+" : ""}
                {eur(dayEur, 0, lang)} ({pct(dayPct, 2, lang)})
              </span>
            )}
          </div>
          <div className="mt-3 text-xs text-cream-400">
            {lang === "en"
              ? `${vals.length} securities · ${assets.length} other assets`
              : `${vals.length} hartija · ${assets.length} ostalih stavki`}
          </div>
        </Card>

        {watch.length > 0 && (
          <Card hover={false} className="p-4">
            <div className="stat-label">{lang === "en" ? "Watchlist" : "Lista praćenja"}</div>
            <ul className="mt-2 divide-y divide-ink-600">
              {watch.slice(0, 4).map((w) => (
                <li key={w.ticker}>
                  <button
                    type="button"
                    onClick={() => go("/akcije/" + encodeURIComponent(w.ticker))}
                    className="flex w-full items-center justify-between gap-2 py-1.5 text-left text-sm hover:text-wine-400"
                  >
                    <span className="min-w-0 truncate">
                      <b className="font-semibold text-cream-50">{w.ticker}</b>{" "}
                      <span className="text-cream-400">{w.name}</span>
                    </span>
                    {w.r1d !== undefined && w.r1d !== null && (
                      <span className={cls("shrink-0 font-mono text-xs font-medium", w.r1d >= 0 ? "text-up" : "text-down")}>
                        {pct(w.r1d, 2, lang)}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </section>
  );
}

// Naredni rezultati kompanija i datumi dividendi.
function Upcoming({ stocks, mine, unlocked }) {
  const { lang } = useLang();
  const { go } = useRoute();
  const today = new Date().toISOString().slice(0, 10);
  const end = new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10);
  const top = new Set((stocks.top20 || []).slice(0, 10));
  const ev = [];
  for (const s of stocks.stocks || []) {
    const rank = unlocked && mine.has(s.ticker) ? 0 : top.has(s.ticker) ? 1 : 2;
    if (s.earn && s.earn >= today && s.earn <= end) ev.push({ s, d: s.earn, kind: "earn", rank });
    if (s.exdiv && s.exdiv >= today && s.exdiv <= end && rank < 2) ev.push({ s, d: s.exdiv, kind: "div", rank });
  }
  ev.sort((a, b) => a.rank - b.rank || a.d.localeCompare(b.d));
  const list = ev.slice(0, 6).sort((a, b) => a.d.localeCompare(b.d));
  const fmt = (d) =>
    new Date(d + "T12:00:00Z").toLocaleDateString(lang === "en" ? "en-GB" : "sr-Latn-RS", {
      weekday: "short",
      day: "numeric",
      month: "short",
    });
  return (
    <Card hover={false} className="p-4 md:p-5">
      <div className="mb-3 flex items-center gap-2 stat-label">
        <CalendarClock size={13} />
        {lang === "en" ? "Next 14 days" : "Narednih 14 dana"}
      </div>
      {!list.length ? (
        <p className="text-sm text-cream-400">
          {lang === "en"
            ? "No scheduled earnings or ex-dividend dates in the next 14 days."
            : "Nema najavljenih rezultata ni ex-dividendi u narednih 14 dana."}
        </p>
      ) : (
        <ul className="divide-y divide-ink-600">
          {list.map((e, i) => (
            <li key={i}>
              <button
                type="button"
                onClick={() => go("/akcije/" + encodeURIComponent(e.s.ticker))}
                className="flex w-full items-center gap-3 py-2 text-left transition hover:bg-ink-800/60"
              >
                <span className="w-20 shrink-0 font-mono text-xs text-cream-400">{fmt(e.d)}</span>
                <span className="min-w-0 flex-1 truncate text-sm text-cream-100">
                  <b className="font-semibold">{e.s.ticker}</b> <span className="text-cream-400">{e.s.name}</span>
                </span>
                <span
                  className={cls(
                    "shrink-0 rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
                    e.kind === "earn"
                      ? "bg-ink-800 text-cream-100"
                      : "bg-wine-900/60 text-wine-400",
                  )}
                >
                  {e.kind === "earn"
                    ? (lang === "en" ? "Earnings" : "Rezultati") + (e.s.earn_est ? "*" : "")
                    : lang === "en"
                      ? "Ex-dividend"
                      : "Ex-dividenda"}
                </span>
                {unlocked && e.rank === 0 && (
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full bg-wine-500"
                    title={lang === "en" ? "In your portfolio or watchlist" : "U tvom portfoliju ili listi praćenja"}
                  />
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-[11px] text-cream-400">
        {unlocked
          ? lang === "en"
            ? "Dot marks a holding or watchlist ticker. * = estimated date."
            : "Tačka označava tvoju poziciju ili listu praćenja. * = procenjen datum."
          : lang === "en"
            ? "* = estimated company calendar date."
            : "* = procenjen datum iz kalendara kompanije."}
      </p>
    </Card>
  );
}

export default function Home() {
  const { lang } = useLang();
  const t = useT();
  const { go } = useRoute();
  const pf = usePortfolio();
  const st = pf.state || { txns: [], assets: [], watchlist: [] };
  const unlocked =
    Boolean(st.cloudName) ||
    positions(st).length > 0 ||
    (st.assets || []).length > 0 ||
    (st.watchlist || []).length > 0;

  const { data: [periods] } = useData(["periods.json"]);
  const { data: [stocks] } = useData(["stocks.json"]);
  const { data: [prices] } = useData(unlocked ? ["prices.json"] : []);

  const mine = new Set(
    unlocked
      ? [
          ...positions(st).map((p) => p.ticker),
          ...(st.watchlist || []).map((w) => (typeof w === "string" ? w : w && w.ticker)),
        ].filter(Boolean)
      : [],
  );
  const smap = Object.fromEntries(((stocks && stocks.stocks) || []).map((s) => [s.ticker, s]));
  const opps = ((stocks && stocks.top20) || []).map((x) => smap[x]).filter(Boolean);
  const fin1 = periods && periods.periods.fin["1"];
  const today = fin1 && fin1.top.length;
  const block = today ? fin1 : periods && periods.periods.fin["7"];

  return (
    <div className="space-y-7">
      {unlocked && stocks && (
        <UnlockedPortfolioSummary state={st} stocks={stocks} prices={prices} />
      )}

      <div className="grid min-w-0 grid-cols-1 gap-7 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <section className="min-w-0">
          <SectionTitle
            action={
              <button type="button" onClick={() => go("/vesti")} className="btn-ghost">
                {t("allNews")} <ArrowRight size={14} />
              </button>
            }
          >
            {lang === "en" ? "Most important today" : "Najvažnije danas"}
          </SectionTitle>
          {periods?.provenance && (
            <div className="mb-3">
              <ProvenanceBadge provenance={periods.provenance} />
            </div>
          )}
          {periods ? (
            <PeriodSummary
              compact
              block={block}
              items={periods.items}
              n={5}
              digest={periods.digests?.fin?.[today ? "1" : "7"]}
              title={today ? t("d1") : t("d7")}
            />
          ) : (
            <Skeleton className="h-80" />
          )}
          {periods && periods.strategy && (
            <div className="mt-4">
              <StrategyBriefing strategy={periods.strategy} items={periods.items} />
            </div>
          )}
        </section>

        <section className="min-w-0 space-y-6">
          {stocks ? <Upcoming stocks={stocks} mine={mine} unlocked={unlocked} /> : <Skeleton className="h-48" />}
          <div>
            <SectionTitle
              action={
                <button type="button" onClick={() => go("/akcije")} className="btn-ghost">
                  {t("seeAll")} <ArrowRight size={14} />
                </button>
              }
            >
              {t("opportunities")}
            </SectionTitle>
            {stocks?.provenance && (
              <div className="mb-3">
                <ProvenanceBadge provenance={stocks.provenance} />
              </div>
            )}
            <div className="space-y-3">
              {stocks ? (
                opps.slice(0, 3).map((s, i) => <OppCard key={s.ticker} s={s} i={i} compact />)
              ) : (
                <Skeleton className="h-48" />
              )}
            </div>
          </div>
        </section>
      </div>
      <p className="text-[11px] text-cream-400">
        {lang === "en" ? "Information only, not financial advice." : "Samo informacija, nije finansijski savet."}
      </p>
    </div>
  );
}
