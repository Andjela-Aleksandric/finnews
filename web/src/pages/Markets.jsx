import { ArrowRight, TrendingDown, TrendingUp } from "lucide-react";
import { useLang } from "../lib/i18n";
import { cls, num } from "../lib/fmt";
import { getMeta } from "../lib/data";
import { MARKET_BY_NAME, MARKET_INFO } from "../lib/markets";
import { PageHead, useRoute } from "../components/Shell";
import { Card, ProvenanceBadge, SectionTitle } from "../components/ui";

export default function MarketsPage() {
  const { lang } = useLang();
  const { go } = useRoute();
  const meta = getMeta() || {};
  const markets = meta.markets || [];
  const pricesProv = meta.datasets?.prices;

  const L = (sr, en) => (lang === "en" ? en : sr);
  const nameEn = { "Zlato $": "Gold $", "US 10g %": "US 10y %" };

  return (
    <div className="space-y-6">
      <PageHead
        title={L("Tržišta", "Markets")}
        sub={L(
          "Ključni berzanski indeksi, valute, zlato i prinosi sa izvorom i vremenom poslednjeg osvežavanja.",
          "Key equity indices, FX rates, gold and bond yields with source and last update timestamps.",
        )}
        right={<ProvenanceBadge provenance={pricesProv} />}
      />

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
        {markets.map((m, idx) => {
          const tk = m.t || MARKET_BY_NAME[m.n];
          const info = tk ? MARKET_INFO[tk] : null;
          const up = m.ch >= 0;
          return (
            <Card
              key={tk || idx}
              onClick={tk ? () => go("/akcije/" + encodeURIComponent(tk)) : undefined}
              className="flex flex-col justify-between gap-3 p-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-semibold uppercase tracking-wide text-cream-400">
                    {lang === "en" ? nameEn[m.n] || m.n : m.n}
                  </div>
                  {info && (
                    <div className="mt-0.5 truncate text-xs text-cream-400">
                      {lang === "en" ? info.en?.[0] : info.sr?.[0]}
                    </div>
                  )}
                </div>
                {up ? (
                  <TrendingUp size={16} className="shrink-0 text-up" />
                ) : (
                  <TrendingDown size={16} className="shrink-0 text-down" />
                )}
              </div>

              <div className="flex items-baseline justify-between gap-3">
                <span className="font-mono text-2xl font-semibold text-cream-50">
                  {num(m.v, m.dec, lang)}
                </span>
                <span className={cls("font-mono text-sm font-semibold", up ? "text-up" : "text-down")}>
                  {up ? "+" : ""}
                  {num(m.ch * 100, 2, lang)}%
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-ink-600 pt-2.5">
                <ProvenanceBadge
                  compact
                  source={m.source || pricesProv?.source || "Yahoo Finance"}
                  updatedAt={m.updated_at || pricesProv?.updated_at}
                  stale={m.stale}
                />
                {tk && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-wine-400">
                    {L("Grafikon", "Chart")} <ArrowRight size={12} />
                  </span>
                )}
              </div>
            </Card>
          );
        })}
      </div>

      <section className="pt-2">
        <SectionTitle>{L("Brzi prelazi", "Quick links")}</SectionTitle>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Card onClick={() => go("/vesti")} className="p-4">
            <div className="font-semibold text-cream-50">{L("Najnovije vesti", "Latest news")}</div>
            <p className="mt-1 text-xs text-cream-400">
              {L("Filtriraj vesti po rubrikama, izvorima i jeziku.", "Filter news by section, source and language.")}
            </p>
          </Card>
          <Card onClick={() => go("/pregled")} className="p-4">
            <div className="font-semibold text-cream-50">{L("Pregled perioda", "Period review")}</div>
            <p className="mt-1 text-xs text-cream-400">
              {L("Sažeci za 1, 7, 30, 60, 90 i 180 dana.", "Digests across 1, 7, 30, 60, 90 and 180 days.")}
            </p>
          </Card>
          <Card onClick={() => go("/indikatori")} className="p-4">
            <div className="font-semibold text-cream-50">{L("Pokazatelji i formule", "Metrics & formulas")}</div>
            <p className="mt-1 text-xs text-cream-400">
              {L("Objašnjenja P/E, ROE, margina i bodovanja.", "Explanations of P/E, ROE, margins and scoring.")}
            </p>
          </Card>
        </div>
      </section>
    </div>
  );
}
