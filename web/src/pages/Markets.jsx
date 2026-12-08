import { useState } from "react";
import { ArrowRight, Landmark, LineChart, TrendingDown, TrendingUp } from "lucide-react";
import { useLang } from "../lib/i18n";
import { cls, num } from "../lib/fmt";
import { getMeta, useData } from "../lib/data";
import { MARKET_BY_NAME, MARKET_INFO } from "../lib/markets";
import { PageHead, useRoute } from "../components/Shell";
import { Card, Chip, ProvenanceBadge, SectionTitle, Skeleton } from "../components/ui";

const MACRO_GROUPS = [
  { key: "all", sr: "Sve", en: "All" },
  { key: "rates", sr: "Kamatne stope", en: "Policy rates" },
  { key: "inflation", sr: "Inflacija", en: "Inflation" },
  { key: "fx", sr: "Kurs", en: "FX" },
  { key: "yields", sr: "Obveznice 10G", en: "10Y Yields" },
];

const GROUP_BADGE = {
  rates: ["Kamatna stopa", "Policy rate"],
  inflation: ["Inflacija", "Inflation"],
  fx: ["Kurs", "FX"],
  yields: ["Prinos 10G", "10Y Yield"],
};

export default function MarketsPage() {
  const { lang } = useLang();
  const { go } = useRoute();
  const [macroTab, setMacroTab] = useState("all");
  const meta = getMeta() || {};
  const markets = meta.markets || [];
  const pricesProv = meta.datasets?.prices;
  const { data: [macroDoc] } = useData(["macro.json"]);

  const L = (sr, en) => (lang === "en" ? en : sr);
  const nameEn = { "Zlato $": "Gold $", "US 10g %": "US 10y %" };
  const indicators = (macroDoc && macroDoc.indicators) || [];
  const visibleMacro = macroTab === "all" ? indicators : indicators.filter((x) => x.group === macroTab);

  return (
    <div className="fn-page-enter space-y-8">
      <PageHead
        title={L("Tržišta", "Markets")}
        sub={L(
          "Dve pregledne table — zvanični makroekonomski pokazatelji (ECB, Fed, NBS) i ključni berzanski indeksi, valute i sirovine.",
          "Two structured boards — official macroeconomic indicators (ECB, Fed, NBS) and key market indices, FX and commodities.",
        )}
        right={<ProvenanceBadge provenance={pricesProv} />}
      />

      {/* 1. Jedinstvena makro tabla */}
      <section>
        <SectionTitle
          action={macroDoc?.provenance ? <ProvenanceBadge provenance={macroDoc.provenance} /> : null}
        >
          <span className="inline-flex items-center gap-2">
            <Landmark size={18} className="text-wine-400" />
            {L("Makroekonomska tabla", "Macroeconomic board")}
          </span>
        </SectionTitle>

        <div className="mb-3 flex flex-wrap items-center gap-1.5">
          {MACRO_GROUPS.map((grp) => (
            <Chip key={grp.key} active={macroTab === grp.key} onClick={() => setMacroTab(grp.key)}>
              {lang === "en" ? grp.en : grp.sr}
            </Chip>
          ))}
        </div>

        {!macroDoc ? (
          <Skeleton className="h-56" />
        ) : (
          <Card hover={false} className="overflow-hidden">
            <div className="divide-y divide-ink-600/80">
              {visibleMacro.map((ind) => {
                const badge = GROUP_BADGE[ind.group];
                return (
                  <div
                    key={ind.id}
                    className="row-accent flex flex-col gap-2 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4 md:px-5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium text-cream-100">
                          {lang === "en" ? ind.label_en : ind.label_sr}
                        </span>
                        {badge && macroTab === "all" && (
                          <span className="rounded-md border border-ink-600 bg-ink-800 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-cream-400">
                            {lang === "en" ? badge[1] : badge[0]}
                          </span>
                        )}
                      </div>
                      <div className="mt-1">
                        <ProvenanceBadge
                          compact
                          source={ind.source}
                          updatedAt={ind.date || ind.updated_at}
                          stale={ind.stale}
                          staleReason={ind.stale_reason}
                        />
                      </div>
                    </div>
                    <div className="shrink-0 font-mono text-xl font-semibold tabular-nums text-cream-50 sm:text-right sm:text-2xl">
                      {ind.display || L("Nedostupno", "Unavailable")}
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        )}
      </section>

      {/* 2. Jedinstvena tabla indeksa, valuta i sirovina */}
      <section>
        <SectionTitle>
          <span className="inline-flex items-center gap-2">
            <LineChart size={18} className="text-wine-400" />
            {L("Indeksi, valute i sirovine", "Indices, FX & commodities")}
          </span>
        </SectionTitle>

        <Card hover={false} className="overflow-hidden">
          <div className="divide-y divide-ink-600/80">
            {markets.map((m, idx) => {
              const tk = m.t || MARKET_BY_NAME[m.n];
              const info = tk ? MARKET_INFO[tk] : null;
              const up = m.ch >= 0;
              return (
                <button
                  key={tk || idx}
                  type="button"
                  onClick={tk ? () => go("/akcije/" + encodeURIComponent(tk)) : undefined}
                  disabled={!tk}
                  className="row-accent group flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-all md:px-5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-cream-50 transition-colors group-hover:text-wine-400">
                        {lang === "en" ? nameEn[m.n] || m.n : m.n}
                      </span>
                      {m.stale && (
                        <span className="rounded bg-wine-900/70 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-wine-400">
                          {L("Kasni", "Stale")}
                        </span>
                      )}
                    </div>
                    {info && (
                      <div className="mt-0.5 truncate text-xs text-cream-400">
                        {lang === "en" ? info.en?.[0] : info.sr?.[0]}
                      </div>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-4 tabular-nums">
                    <div className="text-right">
                      <div className="font-mono text-base font-semibold text-cream-50 md:text-lg">
                        {num(m.v, m.dec, lang)}
                      </div>
                      <div className={cls("inline-flex items-center justify-end gap-1 font-mono text-xs font-semibold", up ? "text-up" : "text-down")}>
                        {up ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
                        {up ? "+" : ""}
                        {num(m.ch * 100, 2, lang)}%
                      </div>
                    </div>
                    {tk && (
                      <ArrowRight
                        size={15}
                        className="shrink-0 text-cream-500 transition-transform duration-200 group-hover:translate-x-1 group-hover:text-wine-400"
                      />
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </Card>
      </section>
    </div>
  );
}
