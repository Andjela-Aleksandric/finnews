import { AlertCircle, ArrowRight, Bell, Briefcase, CalendarClock, Landmark } from "lucide-react";
import { useLang, useT } from "../lib/i18n";
import { cls, eur, itTitle, pct } from "../lib/fmt";
import { useData } from "../lib/data";
import { usePortfolio } from "../lib/usePortfolio";
import { positions } from "../lib/portfolio";
import { evaluateWatchlistAlerts, normalizeWatchlist } from "../lib/watchlist";
import { useRoute } from "../components/Shell";
import { Card, ProvenanceBadge, SectionTitle, Skeleton } from "../components/ui";
import { PeriodSummary, StrategyBriefing } from "../components/Summary";
import { OppCard } from "../components/Stocks";

// Blok o portfoliju i listi praćenja prikazuje se isključivo kad je profil otključan.
// Koristi mali today.json (movers + fx) umesto 1,7 MB stocks.json.
function UnlockedBriefingBlock({ state, todayDoc, periods }) {
  const { lang } = useLang();
  const { go } = useRoute();
  const movers = (todayDoc && todayDoc.movers) || {};
  const fx = (todayDoc && todayDoc.fx) || {};
  const usd = (fx["EURUSD=X"] && fx["EURUSD=X"].p) || 1.08;
  const rsd = (fx["EURRSD=X"] && fx["EURRSD=X"].p) || 117.2;

  const held = positions(state).map((p) => {
    const m = movers[p.ticker];
    const cur = (m && m.c) || (p.ticker.includes(".") ? "EUR" : "USD");
    const rate = cur === "USD" ? 1 / usd : 1;
    const px = m && typeof m.p === "number" ? m.p : null;
    const r1d = m && typeof m.r1d === "number" ? m.r1d : null;
    const value = px !== null ? p.qty * px * rate : null;
    const dayEur = value !== null && r1d !== null ? value * (r1d / (1 + r1d)) : null;
    return { ...p, name: (m && m.n) || p.name || p.ticker, value, r1d, dayEur, xetra: m && m.x };
  });

  const assetTotal = (state.assets || []).reduce((acc, a) => {
    const amt = Number(a.amount) || 0;
    const mult = a.currency === "RSD" ? 1 / rsd : a.currency === "USD" ? 1 / usd : 1;
    return acc + amt * mult;
  }, 0);
  const secTotal = held.reduce((acc, h) => acc + (h.value || 0), 0);
  const total = secTotal + assetTotal;
  const dayEur = held.reduce((acc, h) => acc + (h.dayEur || 0), 0);
  const dayPct = total - dayEur > 0 ? dayEur / (total - dayEur) : null;

  const heldSet = new Set(held.map((h) => h.ticker));
  const topMovers = [...held]
    .filter((h) => h.r1d !== null)
    .sort((a, b) => Math.abs(b.r1d) - Math.abs(a.r1d))
    .slice(0, 4);

  const periodItems = Object.values((periods && periods.items) || {});
  const heldNews = periodItems
    .filter((it) => it && it.tk && heldSet.has(it.tk))
    .slice(0, 3);

  const rules = normalizeWatchlist(state.watchlist);
  const alerts = evaluateWatchlistAlerts(rules, movers, periodItems);

  return (
    <section className="min-w-0 space-y-4">
      <SectionTitle
        action={
          <button type="button" onClick={() => go("/portfolio")} className="btn-ghost">
            {lang === "en" ? "Open portfolio" : "Otvori portfolio"} <ArrowRight size={14} />
          </button>
        }
      >
        {lang === "en" ? "Your positions & watchlist today" : "Šta se desilo sa tvojim pozicijama"}
      </SectionTitle>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card hover={false} className="p-4">
          <div className="flex items-center gap-2 stat-label">
            <Briefcase size={13} />
            {lang === "en" ? "Portfolio today" : "Presek portfolija"}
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

          {topMovers.length > 0 && (
            <ul className="mt-3 divide-y divide-ink-600 border-t border-ink-600 pt-2">
              {topMovers.map((h) => (
                <li key={h.ticker}>
                  <button
                    type="button"
                    onClick={() => go("/akcije/" + encodeURIComponent(h.ticker))}
                    className="flex w-full items-center justify-between gap-2 py-1.5 text-left text-sm hover:text-wine-400"
                  >
                    <span className="min-w-0 truncate">
                      <b className="font-mono font-semibold text-cream-50">{h.ticker}</b>
                      {h.xetra && <span className="ml-1 font-mono text-[11px] text-cream-400">({h.xetra})</span>}{" "}
                      <span className="text-cream-300">{h.name}</span>
                    </span>
                    <span className={cls("shrink-0 font-mono text-xs font-semibold", h.r1d >= 0 ? "text-up" : "text-down")}>
                      {pct(h.r1d, 2, lang)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {heldNews.length > 0 && (
            <div className="mt-3 border-t border-ink-600 pt-2.5">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-cream-400">
                {lang === "en" ? "News on your holdings" : "Vesti za tvoje pozicije"}
              </div>
              <ul className="mt-1.5 space-y-1">
                {heldNews.map((n) => (
                  <li key={n.id}>
                    <button
                      type="button"
                      onClick={() => go("/vesti?open=" + encodeURIComponent(n.id))}
                      className="block w-full truncate text-left text-xs text-cream-200 hover:text-wine-400"
                    >
                      <b className="font-mono text-wine-400">{n.tk}</b> · {itTitle(n, lang)}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>

        {(rules.length > 0 || alerts.length > 0) && (
          <Card hover={false} className="p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 stat-label">
                <Bell size={13} />
                {lang === "en" ? "Watchlist alerts" : "Signali liste praćenja"}
              </div>
              <span className="font-mono text-xs text-cream-400">
                {alerts.length > 0
                  ? lang === "en"
                    ? `${alerts.length} triggered`
                    : `${alerts.length} aktivnih`
                  : lang === "en"
                    ? `${rules.length} watched`
                    : `${rules.length} praćenih`}
              </span>
            </div>

            {alerts.length > 0 ? (
              <ul className="mt-2.5 divide-y divide-ink-600">
                {alerts.slice(0, 5).map((a, idx) => (
                  <li key={`${a.ticker}-${a.kind}-${idx}`}>
                    <button
                      type="button"
                      onClick={() =>
                        go(a.newsId ? "/vesti?open=" + encodeURIComponent(a.newsId) : "/akcije/" + encodeURIComponent(a.ticker))
                      }
                      className="flex w-full items-start gap-2.5 py-2 text-left hover:text-wine-400"
                    >
                      <AlertCircle size={14} className={cls("mt-0.5 shrink-0", a.kind === "drop" ? "text-down" : "text-wine-400")} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium text-cream-50">
                          <b className="font-mono">{a.ticker}</b> <span className="text-cream-400">{a.name}</span>
                        </span>
                        <span className="block truncate text-xs text-cream-300">
                          {lang === "en" ? a.detailEn : a.detailSr}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <ul className="mt-2.5 divide-y divide-ink-600">
                {rules.slice(0, 4).map((r) => {
                  const m = movers[r.ticker];
                  return (
                    <li key={r.ticker}>
                      <button
                        type="button"
                        onClick={() => go("/akcije/" + encodeURIComponent(r.ticker))}
                        className="flex w-full items-center justify-between gap-2 py-1.5 text-left text-sm hover:text-wine-400"
                      >
                        <span className="min-w-0 truncate">
                          <b className="font-mono font-semibold text-cream-50">{r.ticker}</b>{" "}
                          <span className="text-cream-400">{(m && m.n) || ""}</span>
                        </span>
                        {m && typeof m.r1d === "number" && (
                          <span className={cls("shrink-0 font-mono text-xs font-medium", m.r1d >= 0 ? "text-up" : "text-down")}>
                            {pct(m.r1d, 2, lang)}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        )}
      </div>
    </section>
  );
}

// Kalendar narednih 14 dana: zarade, dividende, ECB, Fed, NBS i makro objave.
function UpcomingCalendar({ todayDoc, macroDoc, mine, unlocked }) {
  const { lang } = useLang();
  const { go } = useRoute();
  const today = new Date().toISOString().slice(0, 10);
  const end = new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10);

  const stockEv = ((todayDoc && todayDoc.upcoming_stocks) || [])
    .filter((e) => e.d >= today && e.d <= end)
    .map((e) => ({
      d: e.d,
      kind: e.kind,
      rank: unlocked && mine.has(e.ticker) ? 0 : e.top ? 1 : 2,
      title: e.ticker,
      sub: e.name,
      est: e.est,
      path: "/akcije/" + encodeURIComponent(e.ticker),
    }));

  const macroEv = ((macroDoc && macroDoc.calendar) || [])
    .filter((e) => e.d >= today && e.d <= end)
    .map((e) => ({
      d: e.d,
      kind: e.kind,
      rank: 0,
      title: e.entity,
      sub: lang === "en" ? e.title_en : e.title_sr,
      est: false,
      path: "/trzista",
    }));

  const combined = [...macroEv, ...stockEv]
    .sort((a, b) => a.rank - b.rank || a.d.localeCompare(b.d))
    .slice(0, 8)
    .sort((a, b) => a.d.localeCompare(b.d));

  const fmt = (d) =>
    new Date(d + "T12:00:00Z").toLocaleDateString(lang === "en" ? "en-GB" : "sr-Latn-RS", {
      weekday: "short",
      day: "numeric",
      month: "short",
    });

  const badgeLabel = (e) => {
    if (e.kind === "cb") return lang === "en" ? "Central bank" : "Centralna banka";
    if (e.kind === "macro") return lang === "en" ? "Macro" : "Makro";
    if (e.kind === "div") return lang === "en" ? "Ex-dividend" : "Ex-dividenda";
    return (lang === "en" ? "Earnings" : "Rezultati") + (e.est ? "*" : "");
  };

  return (
    <Card hover={false} className="p-4 md:p-5">
      <div className="mb-3 flex items-center gap-2 stat-label">
        <CalendarClock size={13} />
        {lang === "en" ? "Next 14 days" : "Narednih 14 dana"}
      </div>
      {!combined.length ? (
        <p className="text-sm text-cream-400">
          {lang === "en"
            ? "No scheduled earnings, dividends or central bank events in the next 14 days."
            : "Nema najavljenih rezultata, dividendi ni makro događaja u narednih 14 dana."}
        </p>
      ) : (
        <ul className="divide-y divide-ink-600">
          {combined.map((e, i) => (
            <li key={`${e.d}-${e.title}-${i}`}>
              <button
                type="button"
                onClick={() => go(e.path)}
                className="flex w-full items-center gap-3 py-2 text-left transition hover:bg-ink-800/60"
              >
                <span className="w-20 shrink-0 font-mono text-xs text-cream-400">{fmt(e.d)}</span>
                <span className="min-w-0 flex-1 truncate text-sm text-cream-100">
                  <b className="font-semibold">{e.title}</b> <span className="text-cream-400">{e.sub}</span>
                </span>
                <span
                  className={cls(
                    "shrink-0 rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
                    e.kind === "cb" || e.kind === "div"
                      ? "bg-wine-900/60 text-wine-400"
                      : "bg-ink-800 text-cream-100",
                  )}
                >
                  {badgeLabel(e)}
                </span>
                {unlocked && e.kind !== "cb" && e.kind !== "macro" && e.rank === 0 && (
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
            ? "Includes ECB, Fed, NBS, CPI releases and earnings. Dot marks your holding or watchlist. * = estimated date."
            : "Uključuje ECB, Fed, NBS, inflaciju i rezultate. Tačka označava tvoju poziciju ili praćenje. * = procenjen datum."
          : lang === "en"
            ? "Includes ECB, Fed, NBS, CPI releases and earnings. * = estimated company calendar date."
            : "Uključuje ECB, Fed, NBS, inflaciju i rezultate kompanija. * = procenjen datum."}
      </p>
    </Card>
  );
}

// Kompaktan makro sažetak na strani Danas sa linkom na celu makro tablu.
function CompactMacroStrip({ macroDoc }) {
  const { lang } = useLang();
  const { go } = useRoute();
  const ids = ["ecb_deposit", "fed_target", "nbs_rate", "eur_rsd"];
  const items = ((macroDoc && macroDoc.indicators) || []).filter((x) => ids.includes(x.id) && x.display);
  if (!items.length) return null;
  return (
    <Card hover={false} className="p-4">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 stat-label">
          <Landmark size={13} />
          {lang === "en" ? "Macro snapshot" : "Makro presek"}
        </span>
        <button type="button" onClick={() => go("/trzista")} className="text-xs font-medium text-wine-400 hover:underline">
          {lang === "en" ? "Full macro board" : "Cela makro tabla"}
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        {items.map((x) => (
          <div key={x.id} className="rounded-xl border border-ink-600 bg-ink-800/50 p-2.5">
            <div className="truncate text-[11px] text-cream-400">{lang === "en" ? x.label_en : x.label_sr}</div>
            <div className="mt-0.5 font-mono text-base font-semibold text-cream-50">{x.display}</div>
            <div className="mt-0.5 truncate text-[10px] text-cream-400">
              {x.source} · {x.date}
            </div>
          </div>
        ))}
      </div>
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

  // Strana Danas preuzima samo lake fajlove (periods.json, today.json, macro.json) - nikad ceo stocks.json!
  const { data: [periods] } = useData(["periods.json"]);
  const { data: [todayDoc] } = useData(["today.json"]);
  const { data: [macroDoc] } = useData(["macro.json"]);

  const mine = new Set(
    unlocked
      ? [
          ...positions(st).map((p) => p.ticker),
          ...normalizeWatchlist(st.watchlist).map((w) => w.ticker),
        ].filter(Boolean)
      : [],
  );

  const opps = (todayDoc && todayDoc.top_opps) || [];
  const fin1 = periods && periods.periods.fin["1"];
  const today = fin1 && fin1.top.length;
  const block = today ? fin1 : periods && periods.periods.fin["7"];

  return (
    <div className="space-y-7">
      {unlocked && todayDoc && (
        <UnlockedBriefingBlock state={st} todayDoc={todayDoc} periods={periods} />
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
            <Skeleton className="h-[520px]" />
          )}
          {periods && periods.strategy && (
            <div className="mt-4">
              <StrategyBriefing strategy={periods.strategy} items={periods.items} />
            </div>
          )}
        </section>

        <section className="min-w-0 space-y-6">
          {todayDoc || macroDoc ? (
            <UpcomingCalendar todayDoc={todayDoc} macroDoc={macroDoc} mine={mine} unlocked={unlocked} />
          ) : (
            <Skeleton className="h-[340px]" />
          )}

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
            {todayDoc?.provenance && (
              <div className="mb-3">
                <ProvenanceBadge provenance={todayDoc.provenance} />
              </div>
            )}
            <div className="space-y-3">
              {todayDoc ? (
                opps.slice(0, 3).map((s, i) => <OppCard key={s.ticker} s={s} i={i} compact />)
              ) : (
                <Skeleton className="h-[320px]" />
              )}
            </div>
          </div>

          {macroDoc && <CompactMacroStrip macroDoc={macroDoc} />}
        </section>
      </div>
      <p className="text-[11px] text-cream-400">
        {lang === "en" ? "Information only, not financial advice." : "Samo informacija, nije finansijski savet."}
      </p>
    </div>
  );
}
