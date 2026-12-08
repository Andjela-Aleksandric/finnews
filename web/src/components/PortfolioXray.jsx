import { AlertTriangle, Globe2, Layers, PieChart } from "lucide-react";
import { useLang } from "../lib/i18n";
import { cls, eur, pct } from "../lib/fmt";
import { useData } from "../lib/data";
import { computeXray } from "../lib/xray";
import { Card, ProvenanceBadge, SectionTitle } from "./ui";

function BarList({ title, slices, lang }) {
  if (!slices.length) return null;
  return (
    <Card hover={false} className="p-4">
      <div className="mb-3 stat-label">{title}</div>
      <div className="space-y-2.5">
        {slices.slice(0, 8).map((s) => (
          <div key={s.key}>
            <div className="flex items-baseline justify-between gap-2 text-xs">
              <span className="truncate font-medium text-cream-100">{s.key}</span>
              <span className="shrink-0 font-mono text-cream-300">
                {pct(s.pct, 1, lang, false)} · {eur(s.valueEur, 0, lang)}
              </span>
            </div>
            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-ink-800">
              <div
                className="h-full rounded-full bg-wine-600"
                style={{ width: `${Math.min(100, Math.max(1, s.pct * 100))}%` }}
              />
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

export default function PortfolioXray({ valuedPositions, valuedAssets, stockMap, txns, hist }) {
  const { lang } = useLang();
  const L = (sr, en) => (lang === "en" ? en : sr);
  const { data: [lookthroughDoc] } = useData(["etf_lookthrough.json"]);

  if (!valuedPositions.length && !valuedAssets.length) return null;

  const xray = computeXray(valuedPositions, valuedAssets, lookthroughDoc, stockMap, txns, hist);

  return (
    <section className="mt-10 space-y-5">
      <SectionTitle
        action={lookthroughDoc?.provenance ? <ProvenanceBadge provenance={lookthroughDoc.provenance} /> : null}
      >
        <span className="inline-flex items-center gap-2">
          <PieChart size={18} className="text-wine-400" />
          {L("Portfolio X-ray (stvarna izloženost i prinos)", "Portfolio X-ray (look-through & returns)")}
        </span>
      </SectionTitle>

      {/* TWR, MWR, Dividende i stvarna USD izloženost */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <Card hover={false} className="p-4">
          <div className="stat-label">{L("TWR prinos", "TWR return")}</div>
          <div className={cls("mt-1.5 font-mono text-2xl font-semibold", xray.twr === null ? "text-cream-400" : xray.twr >= 0 ? "text-up" : "text-down")}>
            {xray.twr !== null ? pct(xray.twr, 2, lang) : "-"}
          </div>
          <div className="mt-1 text-[11px] text-cream-400">
            {L("Vremenski ponderisan prinos u izabranom periodu", "Time-weighted return over selected window")}
          </div>
        </Card>

        <Card hover={false} className="p-4">
          <div className="stat-label">{L("MWR prinos (XIRR god.)", "MWR return (XIRR ann.)")}</div>
          <div className={cls("mt-1.5 font-mono text-2xl font-semibold", xray.mwr === null ? "text-cream-400" : xray.mwr >= 0 ? "text-up" : "text-down")}>
            {xray.mwr !== null ? pct(xray.mwr, 2, lang) : "-"}
          </div>
          <div className="mt-1 text-[11px] text-cream-400">
            {L("Novčano ponderisan godišnji prinos po uplatama", "Money-weighted annualized return by cash flows")}
          </div>
        </Card>

        <Card hover={false} className="p-4">
          <div className="stat-label">{L("Stvarna USD izloženost", "True USD exposure")}</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-cream-50">
            {pct(xray.trueUsdPct, 1, lang, false)}
          </div>
          <div className="mt-1 text-[11px] text-cream-400">
            {xray.eurTradedUsdPct > 0.01
              ? L(
                  `${pct(xray.eurTradedUsdPct, 1, lang, false)} dolazi iz ETF-ova kupljenih u EUR (npr. Xetra)`,
                  `${pct(xray.eurTradedUsdPct, 1, lang, false)} comes from EUR-traded ETFs (e.g. Xetra)`,
                )
              : L("Na osnovu valute osnovne imovine", "Based on underlying asset currencies")}
          </div>
        </Card>

        <Card hover={false} className="p-4">
          <div className="stat-label">{L("Procena godišnjih dividendi", "Est. annual dividends")}</div>
          <div className="mt-1.5 font-mono text-2xl font-semibold text-cream-50">
            {eur(xray.annualDividendNetEur, 0, lang)}
          </div>
          <div className="mt-1 text-[11px] text-cream-400">
            {L(
              `Neto (bruto ${eur(xray.annualDividendGrossEur, 0, lang)}). Akumulirajući ETF-ovi su isključeni.`,
              `Net (gross ${eur(xray.annualDividendGrossEur, 0, lang)}). Accumulating ETFs excluded.`,
            )}
          </div>
        </Card>
      </div>

      {/* Look-through raspodela: Regioni, Sektori, Valute */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <BarList title={L("Regioni (look-through)", "Regions (look-through)")} slices={xray.regions} lang={lang} />
        <BarList title={L("Sektori (look-through)", "Sectors (look-through)")} slices={xray.sectors} lang={lang} />
        <BarList title={L("Valute osnovne imovine", "Underlying currencies")} slices={xray.currencies} lang={lang} />
      </div>

      {/* Preklapanje ETF-ova i deljene kompanije */}
      {(xray.overlapPairs.length > 0 || xray.sharedCompanies.length > 0) && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {xray.overlapPairs.length > 0 && (
            <Card hover={false} className="p-4">
              <div className="mb-3 flex items-center gap-2 stat-label">
                <Layers size={13} />
                {L("Preklapanje ETF-ova", "ETF overlap")}
              </div>
              <ul className="divide-y divide-ink-600">
                {xray.overlapPairs.map((pair) => (
                  <li key={`${pair.a}-${pair.b}`} className="py-2.5">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="font-mono font-semibold text-cream-50">
                        {pair.a} ↔ {pair.b}
                      </span>
                      <span className="font-mono text-sm font-semibold text-wine-400">
                        {pct(pair.overlapPct, 1, lang, false)}
                      </span>
                    </div>
                    {pair.sharedTop.length > 0 && (
                      <div className="mt-1 truncate text-xs text-cream-400">
                        {pair.sharedTop.join(" · ")}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {xray.sharedCompanies.length > 0 && (
            <Card hover={false} className="p-4">
              <div className="mb-3 flex items-center gap-2 stat-label">
                <Globe2 size={13} />
                {L("Kompanije koje se ponavljaju u portfoliju", "Overlapping companies across holdings")}
              </div>
              <ul className="divide-y divide-ink-600">
                {xray.sharedCompanies.slice(0, 6).map((c) => (
                  <li key={c.ticker + c.name} className="flex items-center justify-between gap-2 py-2 text-xs">
                    <div className="min-w-0">
                      <div className="truncate font-medium text-cream-100">{c.name}</div>
                      <div className="font-mono text-[11px] text-cream-400">{c.sources.join(" + ")}</div>
                    </div>
                    <span className="shrink-0 font-mono font-semibold text-cream-50">
                      {pct(c.weightPct, 2, lang, false)}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      )}

      {/* Izvori look-through podataka za ETF-ove u portfoliju */}
      {xray.lookthroughSources.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-cream-400">
          {xray.lookthroughSources.map((src) => (
            <span key={src.ticker} className="inline-flex items-center gap-1.5 rounded-lg border border-ink-600 bg-ink-800/50 px-2.5 py-1">
              <b className="font-mono text-cream-100">{src.ticker}</b>
              <span>{src.source}</span>
              <span className="font-mono">({src.as_of})</span>
              {src.stale && <AlertTriangle size={11} className="text-wine-400" />}
            </span>
          ))}
        </div>
      )}
    </section>
  );
}
