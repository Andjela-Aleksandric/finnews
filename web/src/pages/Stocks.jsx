import { useCallback, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { X, ArrowLeft, BookOpen, CalendarDays, Check, ChevronDown, Compass, Flame, Info, LineChart, Search, Sparkles } from "lucide-react";
import { countOf, plural, useLang, useT } from "../lib/i18n";
import { MARKET_INFO } from "../lib/markets";
import { big, cls, num, pct, srcColor, upDown } from "../lib/fmt";
import { getMeta, series, useData, useNews } from "../lib/data";
import { periodOpts } from "../lib/sections";
import { PageHead, useRoute } from "../components/Shell";
import { NewsCard } from "../components/News";
import { NewsBrief } from "../components/Summary";
import { Badge, Card, Chip, DropItem, Empty, Popover, ProvenanceBadge, Segmented, SectionTitle, Select, Sheet, Skeleton, Tabs } from "../components/ui";
import { TabPanel } from "../components/ui";
import { Brief, Checklist, Listings, OppCard, StockCard, ThemeCard, TierBadge, WhyRisk, secName } from "../components/Stocks";
import PriceChart from "../components/PriceChart";
import DatePicker from "../components/DatePicker";
import CompareChart from "../components/CompareChart";

const CHART_PERIODS = [["1M", "1M"], ["6M", "6M"], ["YTD", "YTD"], ["1Y", "1Y"], ["3Y", "3Y"], ["5Y", "5Y"], ["10Y", "10Y"], ["MAX", "Max"]];

function filterPeriod(data, period, from, to) {
  if (!data || !data.length) return [];
  const end = to || data[data.length - 1].time;
  let start = from || "";
  if (!start && period === "YTD") start = `${new Date().getFullYear()}-01-01`;
  else if (!start && period !== "MAX") {
    const days = ({ "1M": 31, "6M": 183, "1Y": 365, "3Y": 1095, "5Y": 1825, "10Y": 3650 })[period];
    if (days) start = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
  }
  return data.filter((p) => (!start || p.time >= start) && (!end || p.time <= end));
}

function groupSeries(data, interval) {
  if (interval === "D") return data;
  const groups = new Map();
  for (const point of data) {
    const d = new Date(`${point.time}T00:00:00Z`);
    let key = point.time;
    if (interval === "M") key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-01`;
    if (interval === "W") {
      d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
      key = d.toISOString().slice(0, 10);
    }
    groups.set(key, point.value);
  }
  return [...groups.entries()].map(([time, value]) => ({ time, value })).sort((a, b) => a.time.localeCompare(b.time));
}

export function changeOver(prices, t, days) {
  const s = series(prices, t);
  if (s.length < 2) return null;
  const cut = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
  const base = (s.find((x) => x.time >= cut) || s[0]).value;
  return base ? s[s.length - 1].value / base - 1 : null;
}

export function MarketsPanel({ prices, stocks, days }) {
  const { lang } = useLang();
  const t = useT();
  const { go } = useRoute();
  const meta = getMeta();
  const list = (meta && meta.market_list) || [];
  const nameEn = { "Zlato $": "Gold $", "US 10g %": "US 10y %" };
  const movers = (stocks || []).map((s) => ({ s, ch: changeOver(prices, s.ticker, days) })).filter((x) => x.ch !== null).sort((a, b) => b.ch - a.ch);
  return (
    <div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
        {list.map(([tk, n, dec], i) => {
          const s = series(prices, tk);
          if (!s.length) return null;
          const ch = changeOver(prices, tk, days);
          const v = s[s.length - 1].value / (tk === "^TNX" && s[s.length - 1].value > 20 ? 10 : 1);
          const cut = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
          return (
            <Card key={tk} delay={i * 0.03} className="p-3.5">
              <div className="stat-label">{lang === "en" ? nameEn[n] || n : n}</div>
              <div className="mt-1 font-mono text-lg text-cream-50">{num(v, dec, lang)}</div>
              <div className={cls("font-mono text-xs", upDown(ch))}>{pct(ch, 1, lang)}</div>
              <div className="mt-2"><SparkLite data={s.filter((x) => x.time >= cut)} /></div>
            </Card>
          );
        })}
      </div>
      <div className="mt-8 grid gap-6 md:grid-cols-2">
        {[[t("gainers"), movers.slice(0, 7)], [t("losers"), movers.slice(-7).reverse()]].map(([title, rows]) => (
          <div key={title}>
            <SectionTitle>{title}</SectionTitle>
            <div className="space-y-1">
              {rows.map(({ s, ch }, i) => (
                <motion.button key={s.ticker} initial={{ opacity: 0, x: -6 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.03 }}
                  onClick={() => go("/akcije/" + encodeURIComponent(s.ticker))}
                  className="group grid w-full grid-cols-[1fr_110px_64px] items-center gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-ink-750">
                  <span className="truncate text-sm text-cream-100 group-hover:text-cream-50">{s.name} <span className="font-mono text-[11px] text-cream-500">{s.ticker}</span></span>
                  <span className="h-1.5 overflow-hidden rounded-full bg-ink-700">
                    <motion.i initial={{ width: 0 }} whileInView={{ width: `${Math.min(100, Math.abs(ch) * 250)}%` }} viewport={{ once: true }} transition={{ duration: 0.8 }}
                      className={cls("block h-full rounded-full", ch >= 0 ? "bg-up" : "bg-down")} />
                  </span>
                  <span className={cls("text-right font-mono text-sm", upDown(ch))}>{pct(ch, 1, lang)}</span>
                </motion.button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
function SparkLite({ data }) {
  const vals = data.map((d) => d.value);
  if (vals.length < 2) return null;
  const lo = Math.min(...vals), hi = Math.max(...vals), rg = hi - lo || 1;
  const d = "M" + vals.map((v, i) => `${(i * 100) / (vals.length - 1)},${28 - ((v - lo) / rg) * 26}`).join(" L");
  return <svg viewBox="0 0 100 30" preserveAspectRatio="none" className="h-8 w-full"><path d={d} fill="none" stroke={vals[vals.length - 1] >= vals[0] ? "#5FE39A" : "#FF4D63"} strokeWidth="1.6" vectorEffect="non-scaling-stroke" /></svg>;
}

const FULL_INDICATOR_NAMES = {
  mcap: ["Tržišna kapitalizacija", "Market capitalization"],
  pe: ["Odnos tržišne cene i dobiti u poslednjih 12 meseci", "Price-to-earnings ratio (trailing 12 months)"],
  fpe: ["Odnos cene i očekivane dobiti", "Forward price-to-earnings ratio"],
  peg: ["Odnos P/E i očekivanog rasta dobiti", "Price/earnings-to-growth ratio"],
  ps: ["Odnos tržišne vrednosti i prihoda", "Price-to-sales ratio"],
  roe: ["Prinos na kapital akcionara", "Return on equity"],
  margin: ["Neto profitna marža", "Net profit margin"],
  de: ["Odnos duga i kapitala", "Debt-to-equity ratio"],
  growth: ["Međugodišnja promena prihoda", "Year-over-year revenue growth"],
  div: ["Prinos od dividende", "Dividend yield"],
  beta: ["Beta koeficijent: promenljivost u odnosu na tržište", "Beta: volatility relative to the market"],
  fcf_yield: ["Prinos slobodnog novčanog toka prema tržišnoj vrednosti", "Free cash flow yield"],
  upside: ["Potencijal do prosečne ciljne cene analitičara", "Analyst target-price upside"],
  rec: ["Prosečna ocena analitičara na skali 1-5", "Analyst consensus rating on a 1-5 scale"],
  analysts: ["Broj analitičara u konsenzusu", "Number of analysts in the consensus"],
  r1y: ["Promena cene tokom prethodnih 12 meseci", "Price return over the previous 12 months"],
  vol: ["Istorijska godišnja volatilnost", "Annualized historical volatility"],
  mdd: ["Najveći pad od vrha do dna tokom jedne godine", "Maximum one-year peak-to-trough drawdown"],
  trend: ["Cena u odnosu na 200-dnevni prosek", "Price relative to the 200-day moving average"],
  score: ["FinNews relativna faktorska ocena", "FinNews relative factor score"],
  opp: ["FinNews ocena prilike", "FinNews opportunity score"],
};
function fullIndicatorName(key, lang) {
  const pair = FULL_INDICATOR_NAMES[key] || ["Finansijski pokazatelj", "Financial indicator"];
  return pair[lang === "en" ? 1 : 0];
}
function indicatorNextStep(key, lang) {
  const actions = {
    mcap: ["Uporedi veličinu i likvidnost sa firmama iz istog sektora.", "Compare size and liquidity with peers in the same sector."],
    pe: ["Uporedi P/E sa sektorom i proveri da li je dobit održiva.", "Compare P/E with the sector and check whether earnings are recurring."],
    fpe: ["Uporedi prognozu sa prethodnim rezultatima i pogledaj broj analitičara.", "Compare forecasts with past results and check analyst coverage."],
    peg: ["Proveri pretpostavku rasta dobiti na kojoj se PEG zasniva.", "Check the earnings-growth forecast behind the PEG."],
    ps: ["Poredi ga sa firmama sličnih marži. P/S sam ne govori da li kompanija posluje profitabilno.", "Compare it with companies that have similar margins. P/S alone does not show whether a company is profitable."],
    roe: ["Pogledaj dug i kapital: visoka zaduženost može podići ROE.", "Check leverage and equity: high debt can inflate ROE."],
    margin: ["Uporedi maržu sa prethodnim godinama i firmama iz iste industrije.", "Compare margins with past years and same-industry peers."],
    de: ["Proveri kamatne troškove, rok duga i sektor kompanije.", "Check interest costs, debt maturities and the company's sector."],
    growth: ["Proveri rast kroz više godina i da li ga prati rast novčanog toka.", "Check multi-year growth and whether cash flow is growing too."],
    div: ["Proveri payout ratio, slobodan novčani tok i istoriju dividende.", "Check payout ratio, free cash flow and dividend history."],
    beta: ["Uskladi rizik oscilacija sa svojim horizontom i tolerancijom na rizik.", "Relate volatility to your time horizon and risk tolerance."],
    fcf_yield: ["Proveri da li je slobodan novčani tok održiv ili privremen.", "Check whether free cash flow is sustainable or temporary."],
    upside: ["Proveri datum ciljne cene, raspon procena i broj analitičara.", "Check target dates, estimate range and analyst count."],
    rec: ["Pogledaj broj analitičara i raspon preporuka, ne samo prosek.", "Check analyst count and rating spread, not only the average."],
    analysts: ["Mali uzorak tretiraj oprezno i uporedi procene sa drugim izvorima.", "Treat a small sample cautiously and compare estimates with other sources."],
    r1y: ["Uporedi isti period sa indeksom i sektorom. Dosadašnji prinos ne govori šta će se desiti.", "Compare the same period with an index and sector. Past returns don't tell you what comes next."],
    vol: ["Uskladi veličinu pozicije sa mogućim oscilacijama cene.", "Size a position with potential price swings in mind."],
    mdd: ["Pogledaj uzrok pada i kako su se poslovni pokazatelji tada menjali.", "Check what drove the drawdown and how the business changed during it."],
    trend: ["Koristi kao proveru trenda uz rezultate i novčani tok.", "Use as a trend check alongside earnings and cash flow."],
    score: ["Otvori faktorski profil da vidiš šta najviše podiže ili spušta ocenu.", "Open the factor profile to see which inputs drive the score."],
    opp: ["Proveri listu za proveru, rizike i vesti pre zaključka.", "Review the checklist, risks and news before drawing a conclusion."],
  };
  return (actions[key] || ["Uporedi sa firmama iz iste industrije i proveri izvorni podatak.", "Compare with peers and verify the source data."])[lang === "en" ? 1 : 0];
}

// konkretna rečenica o ovoj akciji, iz njenih brojeva
// žuti marker samo na ključnom delu rečenice: izračunata vrednost sa jedinicom i smerom (ne na referentnim 1, 10, 100, 1.000)
const REF_NUM = /^(?:1|10|100|1\.000|1,000)$/;
function KeyMark({ text }) {
  const rx = /(±?\d[\d.,]*(?:\s?(?:%|€|\$|£|×))?(?:\s(?:puta\s(?:veći|veća|veće|niži|niža|niže)(?:\sod)?|iznad|ispod|above|below|veći|manji))?)/g;
  const out = []; let last = 0, m;
  while ((m = rx.exec(text))) {
    const n = m[1].match(/±?([\d.,]+)/)[1].replace(/[.,]$/, "");
    if (REF_NUM.test(n) && !/[%×]/.test(m[1])) continue;
    if (/^10%$/.test(m[1].trim()) && /tržište|market/i.test(text.slice(Math.max(0, m.index - 30), m.index))) continue;
    out.push(text.slice(last, m.index), <mark key={m.index} className="key-mark">{m[1].trim()}</mark>, m[1].endsWith(" ") ? " " : "");
    last = m.index + m[1].length;
  }
  out.push(text.slice(last));
  return <>{out}</>;
}

// "NVIDIA CORP. RG", "Apple Inc." -> "NVIDIA", "Apple" (bez pravnog oblika i oznaka berze)
function shortName(n) {
  const out = String(n).replace(/[\s,]+(?:INC|INCORPORATED|CORP|CORPORATION|CO|COMPANY|LTD|LIMITED|PLC|AG|SE|SA|NV|N\.V|HOLDINGS?|GROUP|RG|REG|DL|O\.N|CL|CLASS)\b\.?.*$/i, "").trim();
  return out || String(n);
}

function indicatorConcrete(key, s, lang) {
  const en = lang === "en";
  const v = Number(key === "pe" ? s.tpe : s[key]);
  if (!Number.isFinite(v)) return null;
  const name = shortName(s.name || s.ticker);
  const n1 = (x, d = 1) => num(x, d, lang);
  const cur = s.currency === "USD" ? "$" : s.currency === "EUR" ? "€" : s.currency === "GBP" ? "£" : (s.currency || "€");
  switch (key) {
    case "pe": return v > 0 ? (en ? `Investors pay about ${n1(v, 0)} for every 1 of ${name}'s annual profit.` : `Za svaki 1${" " + cur} godišnje dobiti kompanije ${name} tržište plaća oko ${n1(v, 0)}${" " + cur}.`) : null;
    case "fpe": return v > 0 ? (en ? `Based on next year's expected profit, the price is ${n1(v, 0)}× earnings.` : `Prema očekivanoj dobiti za narednu godinu, cena je ${n1(v, 0)} puta veća od dobiti.`) : null;
    case "peg": return v > 0 ? (en ? `A PEG of ${n1(v)} means the P/E is ${v < 1 ? "lower than" : "about " + n1(v) + "× "}the expected earnings growth rate.` : `PEG od ${n1(v)} znači da je P/E ${v < 1 ? "niži od" : n1(v) + " puta veći od"} očekivane stope rasta dobiti.`) : null;
    case "roe": return en ? `For every 100 of shareholders' equity, ${name} earned ${n1(v * 100, 0)} last year.` : `Na svakih 100${" " + cur} kapitala akcionara kompanija je prošle godine ostvarila ${n1(v * 100, 0)}${" " + cur} dobiti.`;
    case "margin": return en ? `Of every 100 in revenue, ${n1(v * 100, 0)} remains as net profit.` : `Od svakih 100${" " + cur} prihoda ostalo je ${n1(v * 100, 0)}${" " + cur} neto dobiti.`;
    case "growth": return en ? `Revenue is ${v >= 0 ? "up" : "down"} ${n1(Math.abs(v) * 100, 0)}% versus the same period a year ago.` : `Prihod je ${v >= 0 ? "veći" : "manji"} za ${n1(Math.abs(v) * 100, 0)}% nego u istom periodu prošle godine.`;
    case "div": return v > 0 ? (en ? `On 1,000 invested you'd receive about ${n1(v * 1000, 0)} a year in dividends (before tax).` : `Pri ulaganju od 1.000${" " + cur}, ovaj prinos odgovarao bi dividendama od oko ${n1(v * 1000, 0)}${" " + cur} godišnje, pre poreza, ako se prinos ne promeni.`) : (en ? "The company does not pay a dividend." : "Kompanija ne isplaćuje dividendu.");
    case "beta": return en ? `When the market moves 10%, ${name} has typically moved about ${n1(v * 10, 0)}%.` : `Kad se tržište pomeri 10%, ${name} se u proseku pomeri oko ${n1(v * 10, 0)}%.`;
    case "de": return en ? `Debt equals ${n1(v, 0)}% of shareholders' equity.` : `Dug iznosi ${n1(v, 0)}% kapitala akcionara.`;
    case "fcf_yield": return en ? `For every 100 of market value, the business generated ${n1(v * 100, 1)} in free cash.` : `Na svakih 100${" " + cur} tržišne vrednosti kompanija je ostvarila ${n1(v * 100, 1)}${" " + cur} slobodnog novca.`;
    case "upside": return en ? `The average analyst target is ${n1(Math.abs(v) * 100, 0)}% ${v >= 0 ? "above" : "below"} today's price.` : `Prosečna ciljna cena analitičara je ${n1(Math.abs(v) * 100, 0)}% ${v >= 0 ? "iznad" : "ispod"} današnje cene.`;
    case "vol": return en ? `A typical year sees swings of about ±${n1(v * 100, 0)}% around the average.` : `U tipičnoj godini cena oscilira oko ±${n1(v * 100, 0)}% u odnosu na prosek.`;
    case "mdd": return en ? `At its worst point in the last year, the price was ${n1(Math.abs(v) * 100, 0)}% below its previous peak.` : `U najgorem trenutku prošle godine cena je bila ${n1(Math.abs(v) * 100, 0)}% ispod prethodnog vrha.`;
    case "r1y": return en ? `1,000 invested a year ago would be worth about ${n1(1000 * (1 + v), 0)} today.` : `Ulaganje od 1.000${" " + cur} pre godinu dana danas bi vredelo oko ${n1(1000 * (1 + v), 0)}${" " + cur}, bez uračunatih dividendi.`;
    default: return null;
  }
}

function indicatorGuide(key, s, lang) {
  const L = (sr, en) => lang === "en" ? en : sr;
  const raw = key === "trend" ? (s.price && s.sma200 ? s.price / s.sma200 - 1 : null) : key === "pe" ? s.tpe : s[key];
  const v = Number(raw);
  const missing = raw === null || raw === undefined || !Number.isFinite(v);
  if (missing && key !== "trend") return { grade: L("Nema podatka", "No data"), tone: "na", text: L("Izvor podataka ne daje ovu vrednost za ovu kompaniju. Crtica ne znači nulu.", "The data source does not provide this value for this company. A dash does not mean zero.") };
  if (key === "mcap") return { grade: L("Kontekst", "Context"), tone: "neutral", text: L("Tržišna vrednost svih akcija kompanije. Veća kapitalizacija često znači zreliju i likvidniju kompaniju, ali sama po sebi ne znači da je akcija jeftina ili kvalitetna.", "The market value of all company shares. Larger capitalization often means a more established and liquid company, but it does not by itself mean the stock is cheap or high quality.") };
  if (key === "pe" || key === "fpe") {
    const forward = key === "fpe";
    const grade = v <= 0 ? L("Zarada negativna", "Negative earnings") : v < 15 ? L("Niži multiplikator", "Lower multiple") : v <= 25 ? L("Umeren", "Moderate") : L("Povišen", "Elevated");
    const text = v <= 0
      ? L("Odnos cene i dobiti nije smislen kada su dobiti negativne ili blizu nule. Proveri profitabilnost i očekivanja.", "The price-to-earnings ratio is not meaningful when earnings are negative or near zero. Check profitability and expectations.")
      : L("Pokazuje koliko tržište plaća za jedinicu dobiti " + (forward ? "koja se očekuje u narednom periodu" : "ostvarene u poslednjih 12 meseci") + ". Niže može značiti nižu cenu, ali i slabiji očekivani rast ili veći rizik. Poredi sa firmama iz istog sektora.", "Shows how much the market pays for a unit of " + (forward ? "forecast earnings" : "trailing 12-month earnings") + ". A lower multiple can mean a cheaper price, but also weaker growth expectations or higher risk. Compare with companies in the same sector.");
    return { grade, tone: v <= 0 ? "bad" : v < 15 ? "positive" : v <= 25 ? "neutral" : "caution", text };
  }
  if (key === "peg") return { grade: v <= 0 ? L("Neupotrebljiv", "Not meaningful") : v < 1 ? L("Niži prema rastu", "Low vs. growth") : v <= 2 ? L("Umeren", "Moderate") : L("Povišen", "Elevated"),
    tone: v <= 0 ? "na" : v < 1 ? "positive" : v <= 2 ? "neutral" : "caution",
    text: L("P/E prilagođen očekivanom rastu dobiti. Ispod 1 može ukazivati na nižu cenu u odnosu na prognozirani rast, a iznad 2 na visoka očekivanja. Prognoze mogu biti pogrešne, pa PEG nije samostalna odluka.", "P/E adjusted for expected earnings growth. Below 1 may indicate a lower price relative to forecast growth. Above 2 may reflect high expectations. Forecasts can be wrong, so PEG should not be used alone.") };
  if (key === "ps") return { grade: v < 2 ? L("Niži odnos", "Lower ratio") : v <= 10 ? L("Kontekst", "Context") : L("Povišen", "Elevated"), tone: v < 2 ? "positive" : v <= 10 ? "neutral" : "caution",
    text: L("Cena u odnosu na godišnju prodaju. Koristan je i za firme sa malom dobiti, ali normalne vrednosti se mnogo razlikuju po sektoru. Uporedi sa sličnim firmama i maržama.", "Price relative to annual sales. It can help assess companies with low earnings, but normal values vary widely by sector. Compare similar companies and their margins.") };
  if (key === "roe") return { grade: v < 0 ? L("Negativan", "Negative") : v >= .15 ? L("Visok", "High") : v >= .05 ? L("Umeren", "Moderate") : L("Nizak", "Low"), tone: v < 0 ? "bad" : v >= .15 ? "positive" : v >= .05 ? "neutral" : "caution",
    text: L("Povrat na kapital: koliko dobiti kompanija ostvaruje na kapital akcionara. Više je često bolje, ali veoma visok ROE može nastati i zbog velikog duga ili malog kapitala.", "Return on equity: how much profit the company generates from shareholder equity. Higher is often better, but very high ROE can also result from heavy debt or a small equity base.") };
  if (key === "margin") return { grade: v < 0 ? L("Gubitak", "Loss-making") : v >= .2 ? L("Visoka", "High") : v >= .1 ? L("Solidna", "Solid") : L("Niska", "Low"), tone: v < 0 ? "bad" : v >= .2 ? "positive" : v >= .1 ? "neutral" : "caution",
    text: L("Neto marža je deo prihoda koji ostaje kao dobit. Viša marža može ukazivati na veću otpornost, ali se normalna marža razlikuje između industrija.", "Net margin is the share of revenue left as profit. A higher margin can indicate resilience, but normal margins vary across industries.") };
  if (key === "de") return { grade: v < 100 ? L("Niži dug", "Lower debt") : v <= 200 ? L("Umeren", "Moderate") : L("Visok", "High"), tone: v < 100 ? "positive" : v <= 200 ? "neutral" : "caution",
    text: L("Dug u odnosu na kapital, najčešće prikazan kao procenat. Veći odnos znači veće oslanjanje na dug. Pragovi nisu direktno uporedivi za banke, komunalna preduzeća i različite industrije.", "Debt relative to equity, usually shown as a percentage. A higher ratio means more reliance on borrowing. Thresholds are not directly comparable across banks, utilities and other industries.") };
  if (key === "growth") return { grade: v < 0 ? L("Prihod opada", "Revenue declining") : v >= .1 ? L("Brži rast", "Faster growth") : L("Sporiji rast", "Slower growth"), tone: v < 0 ? "bad" : v >= .1 ? "positive" : "neutral",
    text: L("Promena prihoda u odnosu na prethodni uporedivi period. Proveri da li je rast održiv i da li se pretvara u dobit i novčani tok.", "Revenue change versus the comparable prior period. Check whether growth is sustainable and converts into profit and cash flow.") };
  if (key === "div") return { grade: v >= .05 ? L("Visok prinos", "High yield") : v >= .02 ? L("Umeren prinos", "Moderate yield") : L("Nizak prinos", "Low yield"), tone: v >= .05 ? "caution" : v >= .02 ? "positive" : "neutral",
    text: L("Godišnja dividenda kao procenat cene. Visok prinos nije automatski povoljan - može porasti zato što je cena akcije pala, a dividenda može biti smanjena.", "Annual dividend as a share of price. A high yield is not automatically favorable: it can rise because the share price fell, and the dividend may be cut.") };
  if (key === "beta") return { grade: v < .8 ? L("Mirnija od tržišta", "Less volatile than market") : v <= 1.2 ? L("Blizu tržišta", "Near market") : L("Promenljivija", "More volatile"), tone: v < .8 ? "positive" : v <= 1.2 ? "neutral" : "caution",
    text: L("Procena kretanja u odnosu na tržište: oko 1 znači da se kreće slično tržištu, iznad 1 da su oscilacije obično veće, a ispod 1 da su manje. Beta ne pokazuje smer budućeg prinosa.", "Estimated movement relative to the market: around 1 means it moves like the market, above 1 usually means larger swings and below 1 smaller ones. Beta does not predict return direction.") };
  if (key === "fcf_yield") return { grade: v < 0 ? L("Negativan tok", "Negative cash flow") : v >= .05 ? L("Visok", "High") : v >= .02 ? L("Umeren", "Moderate") : L("Nizak", "Low"), tone: v < 0 ? "bad" : v >= .05 ? "positive" : v >= .02 ? "neutral" : "caution",
    text: L("Slobodan novčani tok kao deo tržišne kapitalizacije. Viši može značiti više novca u odnosu na cenu, ali zavisi od ciklusa ulaganja i sektora.", "Free cash flow as a share of market capitalization. Higher can mean more cash relative to price, but depends on investment cycles and sector.") };
  if (key === "upside") return { grade: v >= .15 ? L("Analitičari vide rast", "Analysts see upside") : v >= 0 ? L("Mali potencijal", "Limited upside") : L("Cilj ispod cene", "Target below price"), tone: v >= .15 ? "positive" : v >= 0 ? "neutral" : "caution",
    text: L("Razlika između trenutne cene i prosečne ciljne cene analitičara. To je prognoza, ne obećanje. Zavisi od broja analitičara i može kasniti za tržištem.", "Difference between the current price and analysts' average target. It is a forecast, not a promise. It depends on analyst coverage and can lag the market.") };
  if (key === "rec") return { grade: v <= 1.5 ? L("Pretežno kupi", "Mostly buy") : v <= 2.5 ? L("Blago ka kupovini", "Buy-leaning") : v <= 3.5 ? L("Drži", "Hold") : L("Blago ka prodaji", "Sell-leaning"), tone: v <= 2 ? "positive" : v <= 3.2 ? "neutral" : "caution",
    text: L("Prosečna preporuka analitičara na skali 1 (snažna kupovina) do 5 (prodaja). Pogledaj i broj analitičara: mali uzorak može biti nepouzdan. Ovo nije preporuka aplikacije.", "Average analyst recommendation on a 1 (strong buy) to 5 (sell) scale. Consider the number of analysts: a small sample can be unreliable. This is not the app's recommendation.") };
  if (key === "analysts") return { grade: v >= 10 ? L("Šira pokrivenost", "Broader coverage") : L("Mala pokrivenost", "Limited coverage"), tone: v >= 10 ? "neutral" : "caution",
    text: L("Broj analitičara uključenih u konsenzus. Veći broj znači širi uzorak mišljenja, ali ne garantuje tačnost ciljne cene.", "Number of analysts included in the consensus. A larger group gives a broader sample, but does not guarantee target accuracy.") };
  if (key === "r1y") return { grade: v > .1 ? L("Rast u periodu", "Positive period") : v >= 0 ? L("Blizu početne cene", "Near flat") : L("Pad u periodu", "Negative period"), tone: v > .1 ? "positive" : v >= 0 ? "neutral" : "caution",
    text: L("Promena cene u prethodnih 12 meseci. Opisuje prošlost, ne predviđa budući prinos.", "Price change over the past 12 months. It describes the past and does not forecast future returns.") };
  if (key === "vol") return { grade: v < .2 ? L("Niža oscilacija", "Lower volatility") : v < .4 ? L("Umerena", "Moderate") : L("Visoka", "High"), tone: v < .2 ? "positive" : v < .4 ? "neutral" : "caution",
    text: L("Godišnja istorijska volatilnost, procenjena iz nedavnih dnevnih promena. Veća vrednost znači veće oscilacije, ne nužno veći gubitak ili dobit.", "Annualized historical volatility estimated from recent daily moves. Higher means wider swings, not necessarily a larger loss or gain.") };
  if (key === "mdd") return { grade: v <= -.4 ? L("Dubok pad", "Deep drawdown") : v <= -.2 ? L("Značajan pad", "Meaningful drawdown") : L("Manji pad", "Shallower drawdown"), tone: v <= -.4 ? "bad" : v <= -.2 ? "caution" : "neutral",
    text: L("Najveći pad od lokalnog maksimuma tokom približno poslednjih 12 meseci. Pokazuje istorijski rizik pada. Ne govori da li je akcija sada jeftina.", "Largest peak-to-trough decline over roughly the last 12 months. It shows historical downside risk, not whether the stock is cheap now.") };
  if (key === "trend") return { grade: v >= 0 ? L("Iznad proseka", "Above average") : L("Ispod proseka", "Below average"), tone: v >= 0 ? "positive" : "caution",
    text: L("Poredi trenutnu cenu sa prosekom poslednjih 200 trgovačkih dana. Iznad proseka ukazuje na pozitivniji dugoročni trend, a cena ispod proseka na slabiji trend. To nije procena vrednosti kompanije.", "Compares the current price with its 200-trading-day average. Above suggests a stronger long-term trend. Below suggests a weaker trend. It does not measure company value.") };
  if (key === "score") return { grade: v >= 70 ? L("Viši u praćenoj grupi", "Higher in tracked group") : v >= 40 ? L("Srednji u grupi", "Mid-range in group") : L("Niži u grupi", "Lower in group"), tone: v >= 70 ? "positive" : v >= 40 ? "neutral" : "caution",
    text: L("Zbirna FinNews ocena 0-100 poredi akcije na listi prema momentumu, potencijalu do ciljne cene, P/E, ROE, rastu prihoda, volatilnosti i dugoročnom trendu. Ocena je relativna, zavisi od dostupnih podataka i nije verovatnoća prinosa niti preporuka za kupovinu.", "FinNews composite score (0-100) ranks stocks on the watchlist using momentum, analyst-target upside, P/E, ROE, revenue growth, volatility and long-term trend. It is relative, depends on available data, and is neither a return probability nor a buy recommendation.") };
  if (key === "opp") return { grade: v >= 70 ? L("Viši signal", "Higher signal") : v >= 50 ? L("Srednji signal", "Moderate signal") : L("Niži signal", "Lower signal"), tone: v >= 70 ? "positive" : v >= 50 ? "neutral" : "caution",
    text: L("FinNews ocena prilike 0-100 kombinuje pad od maksimuma, konsenzusnu ciljnu cenu, kvalitet, vrednovanje, vesti, trend i sektor. Pomaže da se ideje rangiraju za dalju proveru. Ne predviđa ishod i nije preporuka za kupovinu.", "FinNews opportunity score (0-100) combines drawdown, analyst target, quality, valuation, news, trend and sector. It ranks ideas for further research. It does not predict outcomes and is not a buy recommendation.") };
  return { grade: L("Kontekst", "Context"), tone: "neutral", text: L("Vrednost treba tumačiti zajedno sa poslovnim modelom, sektorom, istorijom kompanije i ostalim pokazateljima.", "Interpret this value alongside the business model, sector, company history and other indicators.") };
}

// kako opisati najjači i najslabiji faktor: [sr jaka, sr slaba, en jaka, en slaba]
const FACTOR_TALK = {
  mom: ["cena je u poslednjih godinu dana jača od većine praćenih akcija", "cena je u poslednjih godinu dana slabija od većine", "the price has outperformed most tracked stocks over the past year", "the price has lagged most tracked stocks over the past year"],
  upside: ["analitičari joj daju veći potencijal nego većini", "analitičari vide mali prostor do ciljne cene", "analysts see more upside than for most", "analysts see little room to their target"],
  pe: ["povoljnije vrednovana (P/E) od većine", "skuplja od većine po P/E", "cheaper than most on P/E", "pricier than most on P/E"],
  roe: ["profitabilnost (ROE) je među boljima", "profitabilnost (ROE) je slabija od većine", "profitability (ROE) is among the best", "profitability (ROE) is weaker than most"],
  growth: ["prihodi rastu brže nego kod većine", "prihodi rastu sporije nego kod većine", "revenue is growing faster than most", "revenue is growing slower than most"],
  vol: ["cena ima manje oscilacije od većine", "cena oscilira više od većine", "the price is calmer than most", "the price swings more than most"],
};

function ActiveTag({ children, onRemove }) {
  return (
    <motion.button type="button" layout initial={{ opacity: 0, scale: 0.85 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.85 }} onClick={onRemove}
      className="active-tag inline-flex items-center gap-1.5 rounded-full border py-1 pl-3 pr-2 text-xs font-medium">
      {children}<X size={12} className="opacity-70" />
    </motion.button>
  );
}

function MarketDetail({ tk, prices }) {
  const { lang } = useLang();
  const { go } = useRoute();
  const [rng, setRng] = useState("1Y");
  const info = MARKET_INFO[tk];
  const en = lang === "en";
  const all = series(prices, tk);
  const scale = (v) => (tk === "^TNX" && v > 20 ? v / 10 : v);
  const data = all.map((p) => ({ time: p.time, value: scale(p.value) }));
  const days = { "1M": 31, "6M": 183, "1Y": 365, "5Y": 1826, MAX: null }[rng];
  const last = data.length ? data[data.length - 1].value : null;
  const prev = data.length > 1 ? data[data.length - 2].value : null;
  const at = (d) => { const cut = new Date(Date.now() - d * 864e5).toISOString().slice(0, 10); const p = data.find((x) => x.time >= cut); return p ? p.value : null; };
  const chg = (a) => (a && last ? last / a - 1 : null);
  const ytdStart = data.find((x) => x.time >= `${new Date().getFullYear()}-01-01`);
  const year = data.filter((x) => x.time >= new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10));
  const hi = year.length ? Math.max(...year.map((x) => x.value)) : null, lo = year.length ? Math.min(...year.map((x) => x.value)) : null;
  const rets = year.slice(1).map((x, i) => Math.log(x.value / year[i].value)).filter(Number.isFinite);
  const mean = rets.reduce((a, b) => a + b, 0) / (rets.length || 1);
  const vol = rets.length > 20 ? Math.sqrt(rets.reduce((a, b) => a + (b - mean) ** 2, 0) / (rets.length - 1)) * Math.sqrt(252) : null;
  const dec = tk === "EURUSD=X" ? 4 : 2;
  const stats = [
    [en ? "Today" : "Danas", chg(prev), true], [en ? "1 month" : "1 mesec", chg(at(31)), true], [en ? "6 months" : "6 meseci", chg(at(183)), true],
    [en ? "Year to date" : "Od početka godine", chg(ytdStart && ytdStart.value), true], [en ? "1 year" : "1 godina", chg(at(365)), true], [en ? "5 years" : "5 godina", chg(at(1826)), true],
  ];
  return (
    <div className="stock-detail">
      <button onClick={() => (window.history.length > 1 ? window.history.back() : go("/akcije"))} className="btn-ghost -ml-3 mb-3"><ArrowLeft size={15} />{en ? "Back" : "Nazad"}</button>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="kicker">{en ? "Market" : "Tržište"} · {tk}</div>
          <h1 className="mt-2 font-display text-[2.1rem] font-semibold leading-tight tracking-tight text-cream-50 md:text-[2.8rem]">{en ? info.en_n || info.n : info.n}</h1>
        </div>
        <div className="w-full sm:w-auto sm:text-right">
          <div className="font-mono text-3xl text-cream-50">{num(last, dec, lang)} <span className="text-base text-cream-400">{info.unit}</span></div>
          <div className={cls("font-mono text-sm", upDown(chg(prev)))}>{pct(chg(prev), 2, lang)} {en ? "today" : "danas"}</div>
        </div>
      </div>
      <p className="mt-4 max-w-3xl text-[15px] leading-relaxed text-cream-200">{en ? info.en : info.sr}</p>
      <Card hover={false} className="mt-5 overflow-hidden p-4 md:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="font-display text-xl font-semibold text-cream-50">{en ? "Chart" : "Grafikon"}</div>
          <Segmented size="sm" value={rng} onChange={setRng} options={[["1M", "1M"], ["6M", "6M"], ["1Y", en ? "1Y" : "1G"], ["5Y", en ? "5Y" : "5G"], ["MAX", "Max"]]} />
        </div>
        {data.length > 1 ? <PriceChart key={rng} data={data} days={days || undefined} height={340} valueFormat={(v) => num(v, dec, lang)} />
          : <Empty>{en ? "No price history yet." : "Još nema istorije cena."}</Empty>}
      </Card>
      <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        {stats.map(([l, v]) => <div key={l} className="rounded-xl border p-3.5"><div className="stat-label">{l}</div><div className={cls("mt-1 font-mono text-lg", upDown(v))}>{v === null ? "-" : pct(v, 1, lang)}</div></div>)}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        {[[en ? "52-week high" : "Najviše (52 ned.)", hi === null ? "-" : num(hi, dec, lang)], [en ? "52-week low" : "Najniže (52 ned.)", lo === null ? "-" : num(lo, dec, lang)],
          [en ? "From 52-week high" : "Od maksimuma", hi ? pct(last / hi - 1, 1, lang) : "-"], [en ? "Volatility (1y)" : "Volatilnost (1g)", vol === null ? "-" : pct(vol, 1, lang, false)]]
          .map(([l, v]) => <div key={l} className="rounded-xl border p-3.5"><div className="stat-label">{l}</div><div className="mt-1 font-mono text-lg text-cream-50">{v}</div></div>)}
      </div>
      <p className="mt-4 text-xs text-cream-500">{en ? "Daily closing values. Data may be delayed." : "Dnevne zaključne vrednosti. Podaci mogu kasniti."}</p>
    </div>
  );
}

function Detail({ tk, data, prices }) {
  const { lang } = useLang();
  const t = useT();
  const { go, route } = useRoute();
  const [rng, setRng] = useState("6M");
  const [interval, setInterval] = useState("D");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [comparePicker, setComparePicker] = useState("");
  const [compareQuery, setCompareQuery] = useState("");
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareTickers, setCompareTickers] = useState([]);
  const [visibleMetrics, setVisibleMetrics] = useState(4);
  const [mkt, setMkt] = useState("home");
  const [flippedMetric, setFlippedMetric] = useState(null);
  const [sheetMetric, setSheetMetric] = useState(null);
  const { items } = useNews(30);
  const s = (data.stocks || []).find((x) => x.ticker === tk || x.xetra?.t === tk);
  if (!s && MARKET_INFO[tk]) return <MarketDetail tk={tk} prices={prices} />;
  if (!s) {
    const history = series(prices, tk);
    const last = history.length ? history[history.length - 1].value : null;
    const name = route.q.name || tk;
    const isin = route.q.isin || "";
    const short = lang === "en"
      ? `${name} is recorded in your portfolio under ticker ${tk}. A full company profile is not available in the tracked stock data yet.`
          : `U tvom portfoliju postoji pozicija ${tk} (${name}). Detaljan profil kompanije trenutno nije dostupan u praćenim podacima.`;
    return (
      <div>
        <button onClick={() => go("/portfolio")} className="btn-ghost -ml-3 mb-3"><ArrowLeft size={15} />{lang === "en" ? "Back to portfolio" : "Nazad u portfolio"}</button>
        <div className="mb-5">
          <div className="font-mono text-sm text-cream-400">{tk}{isin ? ` · ISIN ${isin}` : ""}</div>
          <h1 className="mt-2 font-display text-[2rem] font-bold text-cream-50 md:text-[2.6rem]">{name}</h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-cream-300">{short}</p>
        </div>
        {history.length ? (
          <Card hover={false} className="p-4 md:p-5">
            <div className="mb-2 font-semibold text-cream-100">{lang === "en" ? "Available price history" : "Dostupna istorija cene"}</div>
            <div className="font-mono text-2xl text-cream-50">{num(last, 2, lang)} <span className="text-sm text-cream-400">{tk.endsWith(".DE") ? "EUR" : ""}</span></div>
            <PriceChart data={history} days={183} height={300} valueFormat={(v) => num(v, 2, lang)} />
          </Card>
        ) : <Empty>{lang === "en" ? "No price history is available for this ticker yet. The holding is still saved in your portfolio." : "Za ovu oznaku još nema istorije cena. Pozicija je i dalje sačuvana u portfoliju."}</Empty>}
      </div>
    );
  }
  const xt = s && s.xetra && s.xetra.t !== tk ? s.xetra.t : null;
  const sp = series(prices, mkt === "x" && xt ? xt : tk);
  const companyNews = items.filter((x) => x.tk === s.ticker || x.tk === tk);
  const news = companyNews.slice(0, 6);
  const aboutText = lang === "en" ? (s && (s.about || s.brief?.en)) : (s && (s.about_sr || (s.brief && s.brief.sr && s.brief.sr !== s.brief.en ? s.brief.sr : null)));

  const chartTicker = mkt === "x" && xt ? xt : tk;
  const sourceSeries = series(prices, chartTicker);
  const selectedDaily = filterPeriod(sourceSeries, rng, customFrom, customTo);
  const chartData = groupSeries(selectedDaily, interval);
  const firstValue = selectedDaily.length ? selectedDaily[0].value : null;
  const lastValue = selectedDaily.length ? selectedDaily[selectedDaily.length - 1].value : null;
  const selectedChange = firstValue && lastValue ? lastValue / firstValue - 1 : null;
  const rangeRequestedStart = customFrom || (rng === "YTD" ? `${new Date().getFullYear()}-01-01` : rng === "CUSTOM" ? "" : rng === "MAX" ? "" : new Date(Date.now() - ({ "1M": 31, "6M": 183, "1Y": 365, "3Y": 1095, "5Y": 1825, "10Y": 3650 }[rng] || 183) * 864e5).toISOString().slice(0, 10));
  const comparisonRaw = [chartTicker, ...compareTickers].map((ticker) => ({ ticker, data: filterPeriod(series(prices, ticker), rng, customFrom, customTo) })).filter((x) => x.data.length > 1);
  const commonStart = comparisonRaw.length ? comparisonRaw.reduce((d, x) => x.data[0].time > d ? x.data[0].time : d, comparisonRaw[0].data[0].time) : "";
  const compareItems = comparisonRaw.map((x) => ({ ticker: x.ticker, data: groupSeries(x.data.filter((p) => p.time >= commonStart), interval) })).filter((x) => x.data.length > 1);
  const compareOptions = (data.stocks || []).filter((x) => x.ticker !== s.ticker && !compareTickers.includes(x.ticker) && series(prices, x.ticker).length)
    .sort((a, b) => a.ticker.localeCompare(b.ticker));
  const searchKey = (value) => (value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase();
  const compareMatches = compareOptions.filter((x) => !compareQuery.trim() || searchKey(x.ticker + " " + x.name).includes(searchKey(compareQuery))).slice(0, 18);
  const valueOrDash = (v, digits = 1) => v === null || v === undefined ? "-" : num(v, digits, lang);
  const metricOverview = [
    { key: "mcap", raw: s.mcap, label: lang === "en" ? "Market capitalization" : "Tržišna kapitalizacija", value: big(s.mcap, lang) },
    { key: "pe", raw: s.tpe, label: "P/E (TTM)", value: s.tpe !== null && s.tpe !== undefined ? `${valueOrDash(s.tpe)}×` : "-" },
    { key: "fpe", raw: s.fpe, label: lang === "en" ? "Forward P/E" : "Očekivani P/E", value: s.fpe !== null && s.fpe !== undefined ? `${valueOrDash(s.fpe)}×` : "-" },
    { key: "peg", raw: s.peg, label: "PEG", value: valueOrDash(s.peg) },
    { key: "ps", raw: s.ps, label: "P/S", value: s.ps !== null && s.ps !== undefined ? `${valueOrDash(s.ps)}×` : "-" },
    { key: "roe", raw: s.roe, label: "ROE", value: s.roe !== null && s.roe !== undefined ? pct(s.roe, 1, lang, false) : "-" },
    { key: "margin", raw: s.margin, label: lang === "en" ? "Net margin" : "Neto marža", value: s.margin !== null && s.margin !== undefined ? pct(s.margin, 1, lang, false) : "-" },
    { key: "de", raw: s.de, label: lang === "en" ? "Debt / equity (D/E)" : "Dug / kapital (D/E)", value: valueOrDash(s.de, 0) + (s.de !== null && s.de !== undefined ? "%" : "") },
    { key: "growth", raw: s.growth, label: lang === "en" ? "Revenue growth" : "Rast prihoda", value: s.growth !== null && s.growth !== undefined ? pct(s.growth, 1, lang) : "-" },
    { key: "div", raw: s.div, label: lang === "en" ? "Dividend yield" : "Prinos od dividende", value: s.div !== null && s.div !== undefined ? pct(s.div, 1, lang, false) : "-" },
    { key: "beta", raw: s.beta, label: "Beta", value: valueOrDash(s.beta, 2) },
    { key: "fcf_yield", raw: s.fcf_yield, label: lang === "en" ? "Free cash flow yield" : "Prinos slobodnog novčanog toka", value: s.fcf_yield !== null && s.fcf_yield !== undefined ? pct(s.fcf_yield, 1, lang) : "-" },
    { key: "upside", raw: s.upside, label: lang === "en" ? "Analyst target upside" : "Potencijal do ciljne cene", value: s.upside !== null && s.upside !== undefined ? pct(s.upside, 1, lang) : "-" },
    { key: "rec", raw: s.rec, label: lang === "en" ? "Analyst consensus (1-5)" : "Konsenzus analitičara (1-5)", value: s.rec !== null && s.rec !== undefined ? valueOrDash(s.rec, 2) : "-" },
    { key: "analysts", raw: s.analysts, label: lang === "en" ? "Analyst coverage" : "Broj analitičara", value: valueOrDash(s.analysts, 0) },
    { key: "r1y", raw: s.r1y, label: lang === "en" ? "1-year return" : "Prinos za godinu dana", value: s.r1y !== null && s.r1y !== undefined ? pct(s.r1y, 1, lang) : "-" },
    { key: "vol", raw: s.vol, label: lang === "en" ? "Annualized volatility" : "Godišnja volatilnost", value: s.vol !== null && s.vol !== undefined ? pct(s.vol, 1, lang, false) : "-" },
    { key: "mdd", raw: s.mdd, label: lang === "en" ? "Max drawdown (1y)" : "Najveći pad u 1 godini", value: s.mdd !== null && s.mdd !== undefined ? pct(s.mdd, 1, lang) : "-" },
    { key: "trend", raw: s.price && s.sma200 ? s.price / s.sma200 - 1 : null, label: lang === "en" ? "Price vs. 200-day SMA" : "Cena prema proseku za 200 dana", value: s.price && s.sma200 ? pct(s.price / s.sma200 - 1, 1, lang) : "-" },
    { key: "score", raw: s.score, label: lang === "en" ? "FinNews factor score" : "FinNews faktorska ocena", value: s.score !== null && s.score !== undefined ? `${Math.round(s.score)}/100` : "-" },
    { key: "opp", raw: s.opp, label: lang === "en" ? "Opportunity score" : "Ocena prilike", value: s.opp !== null && s.opp !== undefined ? `${Math.round(s.opp)}/100` : "-" },
  ];
  const factorNames = Object.fromEntries((data.factors || []).map(([k, w, sr, en]) => [k, lang === "en" ? en : sr]));
  const availableMetrics = metricOverview.filter((m) => m.raw !== null && m.raw !== undefined && m.raw !== "" && Number.isFinite(Number(m.raw)) && m.value !== "-");
  const has = (key) => availableMetrics.some((m) => m.key === key);
  // prvo 4 ključna pokazatelja, pa po 4 više na klik
  const KEY_ORDER = ["pe", "fpe", "peg", "growth", "margin", "roe", "fcf_yield", "de", "upside", "r1y", "vol", "mdd", "div", "beta", "trend", "rec", "analysts", "ps", "mcap", "score", "opp"];
  const orderedMetrics = [...availableMetrics].sort((a, b) => (KEY_ORDER.indexOf(a.key) + 1 || 99) - (KEY_ORDER.indexOf(b.key) + 1 || 99));
  const shownMetrics = orderedMetrics.slice(0, visibleMetrics);
  const hiddenCount = Math.max(0, orderedMetrics.length - visibleMetrics);
  const nextBatch = Math.min(4, hiddenCount);
  const metricValue = (key) => metricOverview.find((m) => m.key === key)?.value;
  const summaryLabel = (key) => ({
    pe: "P/E", fpe: lang === "en" ? "Forward P/E" : "Očekivani P/E", peg: "PEG",
    roe: "ROE", margin: lang === "en" ? "Margin" : "Marža", growth: lang === "en" ? "Revenue growth" : "Rast prihoda",
    fcf_yield: lang === "en" ? "FCF yield" : "FCF prinos", vol: lang === "en" ? "Volatility" : "Volatilnost",
    mdd: lang === "en" ? "1y drawdown" : "Pad od vrha (1g)", trend: lang === "en" ? "vs 200d average" : "Cena prema proseku 200d",
    beta: "Beta", upside: lang === "en" ? "Target upside" : "Potencijal do ciljne cene",
    rec: lang === "en" ? "Consensus" : "Konsenzus", analysts: lang === "en" ? "analysts" : "analitičara",
  })[key] || key;
  const summaryValue = (key) => key === "analysts" ? countOf(Math.round(s.analysts), "analysts", lang) : `${summaryLabel(key)} ${metricValue(key)}`;
  const numValue = (key) => Number(s[key]);
  const scoreParts = Object.entries(s.parts || {}).filter(([, value]) => Number.isFinite(Number(value)))
    .sort((a, b) => Number(b[1]) - Number(a[1]));
  const strongestFactor = scoreParts[0] && (factorNames[scoreParts[0][0]] || scoreParts[0][0]);
  const weakestFactor = scoreParts.length && (factorNames[scoreParts[scoreParts.length - 1][0]] || scoreParts[scoreParts.length - 1][0]);
  const valuationNote = (() => {
    if (Number.isFinite(numValue("tpe")) && Number.isFinite(numValue("fpe")) && numValue("tpe") > 0 && numValue("fpe") > 0) {
      const gap = Math.round((numValue("fpe") / numValue("tpe") - 1) * 100);
      if (gap <= -20) return lang === "en"
        ? `Forward P/E is ${Math.abs(gap)}% below trailing P/E. That gap assumes a much higher future earnings base. Check the next earnings reports and cash flow to see whether that forecast is materializing.`
        : `Očekivani P/E je ${Math.abs(gap)}% niži od P/E na osnovu ostvarene dobiti. To podrazumeva znatno veću buduću dobit. Proveri naredne poslovne rezultate i novčani tok da vidiš da li se ta očekivanja ostvaruju.`;
      if (gap >= 20) return lang === "en"
        ? `Forward P/E is ${gap}% above trailing P/E, so estimates point to lower earnings ahead. Check recent estimate revisions and whether the latest profit included one-off items.`
        : `Očekivani P/E je ${gap}% viši od P/E na osnovu ostvarene dobiti, što ukazuje da se očekuje niža dobit. Proveri promene procena analitičara i da li je poslednja dobit uključivala jednokratne prihode.`;
      return lang === "en"
        ? "Trailing and forecast P/E are close. The market data does not show a large expected earnings change. Compare the multiple with similar companies and check the earnings trend."
        : "Ostvareni i očekivani P/E su blizu. Podaci ne ukazuju na veliku očekivanu promenu dobiti. Uporedi odnos sa sličnim firmama i proveri kretanje dobiti.";
    }
    if (has("pe") && numValue("tpe") > 30) return lang === "en"
      ? "Trailing P/E is above 30. The price depends on continued earnings growth. Compare it with the sector and check whether profits and free cash flow are keeping pace."
      : "P/E na osnovu ostvarene dobiti je iznad 30. Cena zato zavisi od nastavka rasta dobiti. Uporedi ga sa sektorom i proveri da li dobit i slobodan novčani tok prate očekivanja.";
    return lang === "en"
      ? "Compare P/E and PEG with companies in the same industry. A low multiple can reflect either a low price or a business facing weaker prospects."
      : "Uporedi P/E i PEG sa firmama iz iste industrije. Nizak odnos može značiti povoljniju cenu, ali i slabije izglede poslovanja.";
  })();
  const qualityChecks = [];
  if (has("growth")) qualityChecks.push(numValue("growth") >= 0
    ? (lang === "en" ? `Revenue is up ${pct(s.growth, 1, lang)} year over year.` : `Prihod je porastao ${pct(s.growth, 1, lang)} u odnosu na isti period prošle godine.`)
    : (lang === "en" ? `Revenue is down ${pct(Math.abs(s.growth), 1, lang, false)} year over year. Check whether the decline is temporary or broad-based.` : `Prihod je pao ${pct(Math.abs(s.growth), 1, lang, false)} u odnosu na isti period prošle godine. Proveri da li je pad privremen ili se vidi kroz više delova poslovanja.`));
  if (has("roe")) qualityChecks.push(numValue("roe") >= .15
    ? (lang === "en" ? `ROE is ${pct(s.roe, 1, lang, false)}, a strong level to verify against debt and equity changes.` : `ROE je ${pct(s.roe, 1, lang, false)}. Proveri da li je visok prinos na kapital ostvaren bez prevelikog duga ili pada kapitala.`)
    : numValue("roe") < 0
      ? (lang === "en" ? "ROE is negative. Check whether losses are shrinking and how much cash the company has." : "ROE je negativan. Proveri da li se gubitak smanjuje i koliko gotovine kompanija ima.")
      : (lang === "en" ? `ROE is ${pct(s.roe, 1, lang, false)}. Compare it with peers in the same industry.` : `ROE je ${pct(s.roe, 1, lang, false)}. Uporedi ga sa firmama iz iste industrije.`));
  if (has("margin")) qualityChecks.push(numValue("margin") >= .2
    ? (lang === "en" ? `Net margin is ${pct(s.margin, 1, lang, false)}. Check whether it has stayed near this level over several quarters.` : `Neto marža je ${pct(s.margin, 1, lang, false)}. Proveri da li se održala na sličnom nivou tokom nekoliko kvartala.`)
    : (lang === "en" ? `Net margin is ${pct(s.margin, 1, lang, false)}. Compare its direction with revenue growth and industry peers.` : `Neto marža je ${pct(s.margin, 1, lang, false)}. Prati da li raste zajedno sa prihodom i uporedi je sa konkurentima iz sektora.`));
  if (has("fcf_yield")) qualityChecks.push(numValue("fcf_yield") < 0
    ? (lang === "en" ? "Free cash flow is negative relative to market value. Check whether investment spending explains the shortfall." : "Slobodan novčani tok je negativan u odnosu na tržišnu vrednost. Proveri da li je razlog privremeno veće ulaganje.")
    : (lang === "en" ? `Free cash flow yield is ${pct(s.fcf_yield, 1, lang)}. Check whether cash generation is recurring.` : `Prinos slobodnog novčanog toka je ${pct(s.fcf_yield, 1, lang)}. Proveri da li kompanija taj novčani tok ostvaruje redovno.`));
  const riskChecks = [];
  if (has("vol") && numValue("vol") >= .5) riskChecks.push(lang === "en"
    ? `Annualized volatility is ${pct(s.vol, 1, lang, false)}, so large price swings have been common.`
    : `Cena je u prethodnom periodu oscilirala oko ${pct(s.vol, 0, lang, false)} na godišnjem nivou. Dnevni pomaci od nekoliko procenata nisu neuobičajeni za ovu akciju.`);
  if (has("mdd") && numValue("mdd") <= -.25) riskChecks.push(lang === "en"
    ? `The largest one-year drop was ${pct(s.mdd, 1, lang)} from a prior peak. Check what triggered it and whether the business has recovered.`
    : `U poslednjih godinu dana cena je u jednom trenutku pala ${pct(Math.abs(s.mdd), 0, lang, false)} od vrha. Pogledaj šta je izazvalo pad i da li se poslovanje od tada oporavilo.`);
  if (has("trend") && numValue("trend") < -.05) riskChecks.push(lang === "en"
    ? `Price is ${pct(s.price / s.sma200 - 1, 1, lang, false)} below its 200-day average, which points to a weak longer-term trend.`
    : `Cena je ${pct(s.price / s.sma200 - 1, 1, lang, false)} ispod proseka za 200 dana, što ukazuje na slabiji dugoročni trend.`);
  if (has("beta") && numValue("beta") > 1.5) riskChecks.push(lang === "en"
    ? `Beta is ${num(s.beta, 1, lang)}: when the market drops 10%, this stock has typically dropped about ${num(s.beta * 10, 0, lang)}%.`
    : `Beta je ${num(s.beta, 1, lang)}: kad tržište padne 10%, ova akcija u proseku padne oko ${num(s.beta * 10, 0, lang)}%.`);
  if (!riskChecks.length) riskChecks.push(lang === "en"
    ? "Neither volatility nor trend crosses the app's risk thresholds. Still compare the chart with the S&P 500 or DAX."
    : "Ni kolebanja ni trend ne prelaze pragove koje aplikacija smatra rizičnim. Ipak uporedi grafikon sa S&P 500 ili DAX-om.");
  const analystNote = (() => {
    if (has("analysts") && has("rec") && numValue("rec") <= 2) return lang === "en"
      ? `${num(s.analysts, 0, lang)} analysts lean positive: ${num(s.rec, 1, lang)} on a 1 (buy) to 5 (sell) scale${has("upside") ? `, with an average target ${pct(s.upside, 0, lang)} from today's price` : ""}. It's an estimate, not a promise - check how recent and how spread out the targets are.`
      : `Konsenzus ${countOf(Math.round(s.analysts), "analysts", lang).replace(/ analitičar$/, " analitičara")} je pozitivan: ${num(s.rec, 1, lang)} na skali od 1 (kupi) do 5 (prodaj)${has("upside") ? `, uz prosečan cilj ${pct(s.upside, 0, lang)} od trenutne cene` : ""}. To je procena, ne obećanje - pogledaj kada su ciljevi postavljeni i koliko se razlikuju.`;
    if (has("analysts") && has("rec") && numValue("rec") >= 3.5) return lang === "en"
      ? `Analysts are cautious: the average rating is ${num(s.rec, 1, lang)} on a 1 (buy) to 5 (sell) scale. Check whether it was cut after the latest results.`
      : `Analitičari su oprezni: prosečna ocena je ${num(s.rec, 1, lang)} na skali od 1 (kupi) do 5 (prodaj). Proveri da li su je spustili posle poslednjih rezultata.`;
    return lang === "en"
      ? (has("analysts") && numValue("analysts") < 5 ? `Only ${countOf(Math.round(s.analysts), "analysts", lang)} cover it, so one opinion can move the consensus. ` : "") + "Targets are estimates - check how recent and how spread out they are."
      : (has("analysts") && numValue("analysts") < 5 ? `Akciju prati samo ${countOf(Math.round(s.analysts), "analysts", lang)}, pa konsenzus lako menja jedan glas. ` : "") + "Ciljne cene su procene - pogledaj kada su postavljene i koliko se razlikuju.";
  })();
  const summaryCards = [
    has("opp") ? { title: lang === "en" ? "Where it ranks" : "Gde se nalazi na listi", value: metricValue("opp"),
      note: (() => {
        const pool = (data.stocks || []).filter((x) => Number.isFinite(Number(x.opp)) && !x.etf);
        const rank = pool.filter((x) => Number(x.opp) > numValue("opp")).length + 1;
        const topPct = Math.max(1, Math.round((rank / Math.max(1, pool.length)) * 100));
        const name = s.name.replace(/ Inc\.?$| Corp\.?$/, "");
        const pos = lang === "en"
          ? `${name} is #${rank} of ${pool.length} tracked stocks by opportunity score${topPct <= 25 ? ` - in the top ${topPct}%` : ""}.`
          : `${name} je ${rank}. od ${pool.length} praćenih akcija po oceni prilike${topPct <= 25 ? ` - među prvih ${topPct}%` : ""}.`;
        const strong = scoreParts[0], weak = scoreParts[scoreParts.length - 1];
        const fx = strong && weak && strong[0] !== weak[0]
          ? (lang === "en"
            ? ` Its strongest side: ${FACTOR_TALK[strong[0]] ? FACTOR_TALK[strong[0]][2] : strongestFactor} (${Math.round(strong[1] * 100)}/100). Weakest: ${FACTOR_TALK[weak[0]] ? FACTOR_TALK[weak[0]][3] : weakestFactor} (${Math.round(weak[1] * 100)}/100).`
            : ` Najjača strana: ${FACTOR_TALK[strong[0]] ? FACTOR_TALK[strong[0]][0] : strongestFactor} (${Math.round(strong[1] * 100)}/100). Najslabija: ${FACTOR_TALK[weak[0]] ? FACTOR_TALK[weak[0]][1] : weakestFactor} (${Math.round(weak[1] * 100)}/100).`)
          : "";
        return pos + fx + (lang === "en" ? " The score compares stocks with each other - it is not the chance that the price will rise." : " Ocena poredi akcije međusobno - ne govori kolika je šansa da cena poraste.");
      })() } : null,
    (has("pe") || has("fpe") || has("peg")) ? { title: lang === "en" ? "Valuation" : "Vrednovanje",
      value: ["pe", "fpe", "peg"].filter(has).map(summaryValue).join(" · "), note: valuationNote } : null,
    (has("roe") || has("margin") || has("growth") || has("fcf_yield")) ? { title: lang === "en" ? "Business quality" : "Kvalitet poslovanja",
      value: ["roe", "margin", "growth", "fcf_yield"].filter(has).map(summaryValue).join(" · "),
      note: qualityChecks.slice(0, 3).join(" ") || (lang === "en" ? "Check recent results and cash generation." : "Proveri poslednje rezultate i priliv gotovine.") } : null,
    (has("vol") || has("mdd") || has("trend") || has("beta")) ? { title: lang === "en" ? "Risk and trend" : "Rizik i trend",
      value: ["vol", "mdd", "trend", "beta"].filter(has).map(summaryValue).join(" · "),
      note: riskChecks.join(" ") } : null,
    (has("upside") || has("rec") || has("analysts")) ? { title: lang === "en" ? "Analyst view" : "Procene analitičara",
      value: ["upside", "rec", "analysts"].filter(has).map(summaryValue).join(" · "),
      note: analystNote } : null,
  ].filter(Boolean);

  return (
    <div className="stock-detail">
      <button onClick={() => go("/akcije")} className="btn-ghost -ml-3 mb-3"><ArrowLeft size={15} />{t("back")}</button>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2"><Badge color={srcColor(s.sector || "ETF")}>{secName(s, lang, data.sectors_sr)}</Badge><span className="font-mono text-sm text-cream-400">{s.ticker}</span></div>
          <h1 className="mt-2 font-display text-[2rem] font-bold leading-tight text-cream-50 md:text-[2.6rem]">{s.name}</h1>
          <div className="mt-1 flex items-center gap-2"><TierBadge tier={s.tier} />{s.setup_txt && <span className="text-xs text-cream-400">{s.setup_txt[lang]}</span>}</div>
        </div>
        <div className="w-full sm:w-auto sm:text-right">
          <div className="font-mono text-3xl text-cream-50">{num(s.price, 2, lang)} <span className="text-base text-cream-400">{s.currency}</span></div>
          <div className={cls("font-mono text-sm", upDown(s.r1d))}>{pct(s.r1d, 2, lang)} {lang === "en" ? "today" : "danas"}</div>
        </div>
      </div>
      <div className="mt-4 max-w-2xl"><Listings s={s} /></div>
      {(aboutText || s.brief) && (
        <Card hover={false} className="mt-5 p-4 md:p-6">
          <div className="kicker mb-2">{t("aboutCompany")}</div>
          <p className="max-w-4xl text-[15px] leading-[1.75] text-cream-100">{aboutText || (s.brief && (s.brief[lang] || s.brief.en))}</p>
          <div className="mt-4 flex flex-wrap gap-2 text-xs">
            {s.sector && <span className="rounded-full border px-3 py-1 text-cream-300">{secName(s, lang, data.sectors_sr)}</span>}
            {s.industry && <span className="rounded-full border px-3 py-1 text-cream-300">{s.industry}</span>}
            {s.mcap ? <span className="rounded-full border px-3 py-1 text-cream-300">{lang === "en" ? "Market cap" : "Kapitalizacija"} {big(s.mcap, lang)}</span> : null}
          </div>
        </Card>
      )}
      <Card hover={false} className="mt-4 p-4 md:p-5">
        <div className="mb-1 font-display text-xl font-semibold text-cream-50">{lang === "en" ? "Key financial indicators" : "Ključni finansijski pokazatelji"}</div>
        <p className="mb-4 text-sm text-cream-300">{lang === "en" ? "Indicator names are shown in English. Turn a card over for its full name, practical interpretation, and what to check next." : "Nazivi indikatora su na engleskom. Okreni karticu za puni naziv, praktično tumačenje i šta sledeće da proveriš."}</p>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {shownMetrics.map((m) => {
            const flipped = flippedMetric === m.key;
            const guide = indicatorGuide(m.key, s, lang);
            const tone = guide.tone === "positive" ? "text-up" : guide.tone === "caution" ? "text-gold-400" : guide.tone === "bad" ? "text-down" : "text-cream-300";
            return (
              <button key={m.key} type="button" onClick={() => (window.innerWidth < 640 ? setSheetMetric(m) : setFlippedMetric((x) => x === m.key ? null : m.key))}
                aria-expanded={flipped} aria-label={`${m.label}: ${m.value}. ${lang === "en" ? "Click for interpretation" : "Klikni za tumačenje"}`}
                className="h-[176px] w-full text-left [perspective:900px] sm:h-[208px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold-500">
                <span className="relative block h-full rounded-xl text-left transition-transform duration-500 [transform-style:preserve-3d]"
                  style={{ transform: flipped ? "rotateY(180deg)" : "rotateY(0deg)" }}>
                  <span className="metric-front absolute inset-0 flex flex-col items-center justify-between overflow-hidden rounded-xl border p-3 text-center transition-colors sm:p-4"
                    style={{ backfaceVisibility: "hidden" }}>
                    <span className="stat-label line-clamp-2 min-h-[2.4em] w-full leading-snug">{m.label}</span>
                    <span className="metric-value mt-2 font-mono text-2xl font-semibold text-cream-50">{m.value}</span>
                    <span className="metric-btn mt-3">↻ <span className="sm:hidden">{lang === "en" ? "Explain" : "Objasni"}</span><span className="hidden sm:inline">{lang === "en" ? "Tap to flip" : "Okreni karticu"}</span></span>
                  </span>
                  <span className="metric-back absolute inset-0 flex flex-col overflow-y-auto rounded-xl border p-3"
                    style={{ transform: "rotateY(180deg)", backfaceVisibility: "hidden" }}>
                    <span className={`mb-1 text-xs font-bold uppercase tracking-wider ${tone}`}>{lang === "en" ? "Practical reading" : "Praktično tumačenje"}: {guide.grade}</span>
                    <span className="text-sm font-semibold text-cream-100">{fullIndicatorName(m.key, "sr")}</span>
                    <span className="text-xs text-cream-400">{fullIndicatorName(m.key, "en")} · {m.value}</span>
                    {indicatorConcrete(m.key, s, lang) && <span className="mt-2 text-[13px] font-medium leading-relaxed text-cream-50"><KeyMark text={indicatorConcrete(m.key, s, lang)} /></span>}
                    <span className="mt-2 text-[13px] leading-relaxed text-cream-200">{guide.text}</span>
                    <span className="mt-2 rounded-lg border border-gold-500/40 bg-gold-500/10 p-2.5 text-[13px] leading-relaxed text-gold-200"><b>{lang === "en" ? "Next check: " : "Sledeće proveri: "}</b>{indicatorNextStep(m.key, lang)}</span>
                    <span className="metric-btn mt-3 self-center">↻ {lang === "en" ? "Flip back" : "Vrati karticu"}</span>
                  </span>
                </span>
              </button>
            );
          })}
        </div>
        {(hiddenCount > 0 || visibleMetrics > 4) && (
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            {hiddenCount > 0 && (
              <button
                type="button"
                className="btn"
                onClick={() => { setVisibleMetrics((n) => Math.min(orderedMetrics.length, n + 4)); setFlippedMetric(null); }}
              >
                {lang === "en"
                  ? `Show ${nextBatch} more (${hiddenCount} left)`
                  : `Prikaži još ${nextBatch} (ostalo ${hiddenCount})`}
              </button>
            )}
            {visibleMetrics > 4 && (
              <button
                type="button"
                className="btn-ghost"
                onClick={() => { setVisibleMetrics(4); setFlippedMetric(null); }}
              >
                {lang === "en" ? "Show fewer" : "Prikaži manje"}
              </button>
            )}
          </div>
        )}
      </Card>
      <Sheet open={!!sheetMetric} onClose={() => setSheetMetric(null)} title={sheetMetric ? sheetMetric.label : ""}>
        {sheetMetric && (() => {
          const g = indicatorGuide(sheetMetric.key, s, lang);
          const tone = g.tone === "positive" ? "text-up" : g.tone === "caution" ? "text-gold-400" : g.tone === "bad" ? "text-down" : "text-cream-300";
          const c = indicatorConcrete(sheetMetric.key, s, lang);
          return (
            <div className="space-y-4 pb-4">
              <div>
                <div className="stat-label">{fullIndicatorName(sheetMetric.key, lang === "en" ? "en" : "sr")}</div>
                <div className="mt-1 flex items-baseline gap-3"><b className="font-mono text-3xl text-cream-50">{sheetMetric.value}</b><span className={`text-sm font-semibold ${tone}`}>{g.grade}</span></div>
              </div>
              {c && <p className="text-[15px] font-medium leading-relaxed text-cream-50"><KeyMark text={c} /></p>}
              <p className="text-[15px] leading-relaxed text-cream-200">{g.text}</p>
              <div className="rounded-xl border p-3.5 text-sm leading-relaxed text-cream-100"><b className="text-gold-400">{lang === "en" ? "Next check: " : "Sledeće proveri: "}</b>{indicatorNextStep(sheetMetric.key, lang)}</div>
            </div>
          );
        })()}
      </Sheet>
      {summaryCards.length > 0 && <Card hover={false} className="mt-5 p-4 md:p-5">
        <div className="mb-1 font-display text-xl font-semibold text-cream-50">{lang === "en" ? "Practical stock summary" : "Praktičan sažetak akcije"}</div>
        <p className="mb-4 text-sm leading-relaxed text-cream-300">{lang === "en" ? "What the figures suggest, what to verify next, and where estimates may be wrong." : "Šta brojke ukazuju, šta vredi proveriti i gde procene mogu da pogreše."}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {summaryCards.map((item) => <motion.div key={item.title} transition={{ duration: 0.18 }} className="group/summary rounded-xl border border-ink-600 bg-ink-950/90 p-4 transition-[border-color,box-shadow] duration-200 hover:border-white/25 hover:shadow-[0_12px_32px_rgba(0,0,0,.28)]">
            <div className="text-sm font-semibold text-gold-300">{item.title}</div>
            <div className="mt-1 font-mono text-[15px] text-cream-50">{item.value}</div>
            <p className="mt-2 text-sm leading-relaxed text-cream-200">{item.note}</p>
          </motion.div>)}
        </div>
        <p className="mt-3 text-xs leading-relaxed text-cream-500">{lang === "en" ? "Only values supplied by the data source are summarized. Data may be delayed or incomplete." : "Sažeti su samo podaci koje izvor dostavlja. Podaci mogu kasniti ili biti nepotpuni."}</p>
      </Card>}
      <Card hover={false} className="mt-5 overflow-hidden p-4 md:p-5">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="font-display text-3xl font-bold text-cream-50">{num((selectedDaily[selectedDaily.length - 1] || {}).value || s.price, 2, lang)} <span className="text-base font-medium text-cream-400">{s.currency}</span></div>
            <div className={cls("mt-1 font-mono text-sm", upDown(selectedChange))}>{pct(selectedChange, 2, lang)} · {lang === "en" ? "selected period" : "izabrani period"}</div>
            <div className="mt-1 text-xs text-cream-500">{chartTicker} · {selectedDaily.length ? `${selectedDaily[0].time} - ${selectedDaily[selectedDaily.length - 1].time}` : (lang === "en" ? "No data for this period" : "Nema podataka za ovaj period")}</div>
          </div>
          {xt && <Segmented size="sm" value={mkt} onChange={setMkt} options={[["home", s.ticker.includes(".") ? s.ticker : (lang === "en" ? "US · " : "SAD · ") + s.ticker], ["x", "XETRA · " + xt]]} />}
        </div>
        <Segmented size="sm" className="mb-3 w-fit" value={rng} onChange={(key) => { setRng(key); if (key !== "CUSTOM") { setCustomFrom(""); setCustomTo(""); } }}
          options={[...CHART_PERIODS.map(([key, label]) => [key, label]), ["CUSTOM", lang === "en" ? "Custom" : "Svoj period"]]} />
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          {rng === "CUSTOM" ? (
          <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <span className="text-xs text-cream-500">{lang === "en" ? "From" : "Od"}</span>
            <DatePicker size="sm" value={customFrom} rangeTo={customTo || undefined} max={customTo || undefined} onChange={(v) => { setCustomFrom(v); setRng("CUSTOM"); }} label={lang === "en" ? "Start date" : "Početni datum"} />
            <span className="text-xs text-cream-500">{lang === "en" ? "to" : "do"}</span>
            <DatePicker size="sm" align="right" value={customTo} rangeFrom={customFrom || undefined} min={customFrom || undefined} max={new Date().toISOString().slice(0, 10)} onChange={(v) => { setCustomTo(v); setRng("CUSTOM"); }} label={lang === "en" ? "End date" : "Krajnji datum"} />
          </motion.div>
          ) : <span className="hidden sm:block" />}
          <Segmented size="sm" value={interval} onChange={setInterval} options={[["D", lang === "en" ? "Day" : "Dan"], ["W", lang === "en" ? "Week" : "Nedelja"], ["M", lang === "en" ? "Month" : "Mesec"]]} />
        </div>
        {chartData.length > 1 ? <motion.div key={`${chartTicker}-${rng}-${interval}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, ease: "easeOut" }}><PriceChart data={chartData} smaSource={sourceSeries} height={330} sma={interval === "D"} valueFormat={(v) => num(v, 2, lang)} /></motion.div>
          : <Empty>{lang === "en" ? "There is no price history for this range." : "Nema istorije cena za ovaj period."}</Empty>}
        {interval === "D" && <div className="mt-2 flex gap-4 text-[11px] text-cream-400"><span className="text-gold-500">- - {lang === "en" ? "50-day average" : "prosek 50 dana"}</span><span className="text-copper">- - {lang === "en" ? "200-day average" : "prosek 200 dana"}</span></div>}
        {rng !== "MAX" && rng !== "CUSTOM" && selectedDaily.length > 1 && selectedDaily[0].time > (rangeRequestedStart || selectedDaily[0].time) && <p className="mt-2 text-[11px] text-cream-500">{lang === "en" ? "Showing the history we have - this security may not have existed for the whole period." : "Prikazujem dostupnu istoriju - ova hartija možda nije postojala tokom celog izabranog perioda."}</p>}
      </Card>

      <Card hover={false} className="mt-4 p-4 md:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div><div className="font-display text-lg font-semibold text-cream-50">{lang === "en" ? "Compare stocks and ETFs" : "Poređenje akcija i ETF-ova"}</div>
            <p className="mt-1 text-xs text-cream-400">{lang === "en" ? "All lines are normalized to the first shared available date in the selected range." : "Linije se porede procentualno od prvog zajedničkog datuma sa dostupnim cenama u izabranom periodu."}</p></div>
          <div className="flex w-full min-w-0 flex-col gap-2 sm:w-auto sm:flex-row">
            <div className="relative min-w-0 flex-1 sm:w-[320px] sm:flex-none" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setCompareOpen(false); }}>
              <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-cream-500" />
              <input className="field pl-10 text-base" role="combobox" aria-autocomplete="list" aria-expanded={compareOpen}
                aria-label={lang === "en" ? "Search stock or ETF" : "Pretraži akciju ili ETF"}
                value={compareQuery} onFocus={() => setCompareOpen(true)}
                onChange={(e) => { setCompareQuery(e.target.value); setComparePicker(""); setCompareOpen(true); }}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setCompareOpen(false);
                  if (e.key === "Enter" && compareMatches.length) { e.preventDefault(); setComparePicker(compareMatches[0].ticker); setCompareQuery(compareMatches[0].ticker + " · " + compareMatches[0].name); setCompareOpen(false); }
                }}
                placeholder={lang === "en" ? "Search by name or ticker…" : "Pretraži po nazivu ili tickeru…"} />
              {compareOpen && <div role="listbox" className="absolute z-40 mt-2 max-h-72 w-full overflow-y-auto rounded-2xl border border-ink-500 bg-ink-850 p-1.5 shadow-2xl">
                {compareMatches.length ? compareMatches.map((x) => <button type="button" role="option" key={x.ticker}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => { setComparePicker(x.ticker); setCompareQuery(x.ticker + " · " + x.name); setCompareOpen(false); }}
                  className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left text-sm text-cream-100 transition hover:bg-white/[0.03] focus:bg-wine-900/50">
                  <span className="min-w-0"><b className="font-mono text-gold-300">{x.ticker}</b><span className="ml-2">{x.name}</span></span>
                  {x.etf && <span className="shrink-0 rounded-full border border-ink-500 px-2 py-0.5 text-xs text-cream-400">ETF</span>}
                </button>) : <div className="px-3 py-3 text-sm text-cream-400">{lang === "en" ? "Nothing matches yet - try another name or ticker." : "Ništa ne odgovara - probaj drugi naziv ili oznaku."}</div>}
              </div>}
            </div>
            <button disabled={!comparePicker || compareTickers.length >= 3} onClick={() => {
              if (comparePicker && !compareTickers.includes(comparePicker)) setCompareTickers((x) => [...x, comparePicker]);
              setComparePicker(""); setCompareQuery(""); setCompareOpen(false);
            }} className={cls("btn min-h-11 text-base", (!comparePicker || compareTickers.length >= 3) && "pointer-events-none opacity-40")}>+ {lang === "en" ? "Compare" : "Uporedi"}</button>
          </div>
        </div>
        <div className="mb-3 flex flex-wrap gap-2">
          {[s.ticker, ...compareTickers].map((ticker, i) => {
            const item = (data.stocks || []).find((x) => x.ticker === ticker);
            const colors = ["#C8285A", "#5FE39A", "#F6EDE4", "#D9AE5F"];
            return <span key={ticker} className="inline-flex items-center gap-2 rounded-full border border-ink-500 px-3 py-1 text-xs text-cream-200"><i className="h-2 w-2 rounded-full" style={{ background: colors[i % colors.length] }} />{ticker}{item && item.etf ? " · ETF" : ""}{ticker !== s.ticker && <button aria-label={lang === "en" ? "Remove comparison" : "Ukloni poređenje"} onClick={() => setCompareTickers((x) => x.filter((v) => v !== ticker))} className="text-cream-400 hover:text-cream-100">×</button>}</span>;
          })}
        </div>
        {compareItems.length ? <CompareChart items={compareItems} height={300} lang={lang} />
          : <p className="rounded-xl border border-dashed border-ink-500 p-4 text-sm text-cream-400">{lang === "en" ? "Choose up to three stocks or ETFs with available price history." : "Izaberi do tri akcije ili ETF-a sa dostupnom istorijom cena."}</p>}
      </Card>
      {s.check && <Card hover={false} className="mt-6 p-5"><Checklist items={s.check} /></Card>}
      <WhyRisk s={s} />
      {s.tier && data.tier_size && (
        <div className="mt-3 rounded-xl border border-ink-600 bg-ink-850/60 p-3.5 text-sm text-cream-300">
          <span className="kicker mr-2">{lang === "en" ? "Position size" : "Veličina pozicije"}</span>{data.tier_size[s.tier][lang === "en" ? 1 : 0]}
        </div>
      )}
      {s.parts && (
        <div className="mt-8 max-w-3xl">
          <div>
            <SectionTitle>{lang === "en" ? "Factor profile" : "Faktorski profil"}</SectionTitle>
            <div className="space-y-2.5">
              {Object.entries(s.parts).map(([k, v], i) => (
                <motion.div key={k} transition={{ duration: 0.16 }} className="group/factor grid grid-cols-[1fr_120px_40px] items-center gap-3 rounded-lg px-2 py-1.5 text-sm transition-colors hover:bg-ink-850/80">
                  <span className="text-cream-300 transition-colors group-hover/factor:text-cream-50">{factorNames[k] || k}</span>
                  <span className="h-2 overflow-hidden rounded-full bg-ink-700">
                    <motion.i initial={{ width: 0 }} whileInView={{ width: `${v * 100}%` }} viewport={{ once: true }} transition={{ duration: 0.8, delay: i * 0.05 }}
                      className="block h-full rounded-full bg-gold-500" />
                  </span>
                  <span className="text-right font-mono text-xs text-cream-400">{Math.round(v * 100)}</span>
                </motion.div>
              ))}
            </div>
            {s.why && <div className="mt-4 flex flex-wrap gap-1.5">{(s.why[lang] || []).map((w) => <span key={w} className="rounded-full border border-ink-500 px-2.5 py-1 text-xs text-cream-300">{w}</span>)}</div>}
          </div>
        </div>
      )}
      <div className="mt-8">
        <SectionTitle>{lang === "en" ? "Company news" : "Vesti o kompaniji"}</SectionTitle>
        {news.length ? <>
          <div className="mb-3"><NewsBrief digest={s.ai_news} items={companyNews} label={lang === "en" ? "AI overview of company news" : "AI pregled vesti o kompaniji"}
            sub={lang === "en" ? "Last 7 days · linked sources" : "Poslednjih 7 dana · povezani izvori"} /></div>
          <div className="grid gap-4 md:grid-cols-2">{news.map((n, i) => <NewsCard key={n.id} it={n} i={i} translateAlways />)}</div>
        </> : <Empty>{lang === "en" ? "No news for this company in the last 30 days." : "U poslednjih 30 dana nema dostupnih vesti o ovoj kompaniji."}</Empty>}
      </div>
    </div>
  );
}

function ETFPanel({ stocks, prices, lang }) {
  const [query, setQuery] = useState("");
  const [sector, setSector] = useState("all");
  const [open, setOpen] = useState("");
  const [show, setShow] = useState(15);
  const [historyPeriod, setHistoryPeriod] = useState("MAX");
  const L = (sr, en) => lang === "en" ? en : sr;
  const funds = stocks.filter((stock) => stock.etf).map((fund) => {
    const history = series(prices, fund.ticker);
    const changeSince = (years) => {
      if (history.length < 2) return null;
      const cutoff = new Date(Date.now()); cutoff.setFullYear(cutoff.getFullYear() - years);
      const start = history.find((point) => point.time >= cutoff.toISOString().slice(0, 10));
      return start?.value ? history[history.length - 1].value / start.value - 1 : null;
    };
    const maxDrawdown = (years) => {
      const cutoff = new Date(Date.now()); cutoff.setFullYear(cutoff.getFullYear() - years);
      const points = history.filter((point) => point.time >= cutoff.toISOString().slice(0, 10));
      let peak = 0, drawdown = 0;
      for (const point of points) { peak = Math.max(peak, point.value); if (peak) drawdown = Math.min(drawdown, point.value / peak - 1); }
      return points.length > 1 ? drawdown : null;
    };
    const ter = fund.fund?.ter ?? fund.fund?.expense_ratio;
    return { ...fund, return3y: changeSince(3), return5y: changeSince(5), drawdown5y: maxDrawdown(5), ter };
  });
  const sectors = [...new Set(funds.map((fund) => fund.etf_sector || fund.sector).filter(Boolean))].sort();
  const rank = (key, value, lowerIsBetter = false) => {
    const values = funds.map((fund) => fund[key]).filter((item) => item !== null && item !== undefined && Number.isFinite(+item)).map(Number);
    if (value === null || value === undefined || !Number.isFinite(+value) || !values.length) return null;
    return values.filter((item) => lowerIsBetter ? item >= +value : item <= +value).length / values.length * 100;
  };
  const ranked = funds.map((fund) => {
    const parts = [
      [rank("r6m", fund.r6m), 0.15], [rank("r1y", fund.r1y), 0.15],
      [rank("return3y", fund.return3y), 0.20], [rank("return5y", fund.return5y), 0.20],
      [rank("vol", fund.vol, true), 0.10], [rank("drawdown5y", fund.drawdown5y), 0.10],
      [rank("ter", fund.ter, true), 0.10],
    ].filter(([value]) => value !== null);
    const weight = parts.reduce((sum, [, w]) => sum + w, 0);
    return { ...fund, researchScore: weight ? parts.reduce((sum, [value, w]) => sum + value * w, 0) / weight : null };
  }).sort((a, b) => (b.researchScore ?? -1) - (a.researchScore ?? -1));
  const visible = ranked.filter((fund) => (sector === "all" || (fund.etf_sector || fund.sector) === sector)
    && (!query.trim() || (fund.ticker + " " + fund.name + " " + (fund.etf_sector || "") + " " + (fund.fund?.category || "")).toLowerCase().includes(query.trim().toLowerCase())));
  return (
    <div>
      <Card hover={false} className="mb-5 border-gold-500/25 bg-ink-950/80 p-4 md:p-5">
        <div className="flex items-start gap-3">
          <LineChart size={20} className="mt-0.5 shrink-0 text-gold-400" />
          <div className="min-w-0">
            <h2 className="font-display text-xl font-semibold text-cream-50">{L("ETF-ovi: dugoročno kretanje i detalji fonda", "ETFs: long-term performance and fund details")}</h2>
            <p className="mt-1 text-sm leading-relaxed text-cream-300">{L("Uporedi kretanje kroz duži period i otvori fond da vidiš dostupne podatke o troškovima, indeksu, isplatama i načinu praćenja indeksa.", "Explore long-term performance and available details on costs, index, distributions and replication method.")}</p>
            <p className="mt-2 text-xs leading-relaxed text-gold-200">{L("Ocena /100 poredi prinose za 6 meseci, 1, 3 i 5 godina, volatilnost, najveći pad i TER. Vesti i ocena prilike ne ulaze u nju.", "The /100 score compares 6-month, 1-, 3- and 5-year returns, volatility, maximum drawdown and TER. News tone and opportunity score are excluded.")}</p>
          </div>
        </div>
      </Card>
      <div className="mb-4 grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(180px,260px)]">
        <div className="relative min-w-0">
          <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gold-400" />
          <input className="field pl-10" value={query} onChange={(event) => { setQuery(event.target.value); setShow(15); }}
            placeholder={L("Pretraži ETF po nazivu ili tickeru", "Search ETFs by name or ticker")} />
        </div>
        <Select className="w-full" width={300} value={sector} onChange={(v) => { setSector(v); setShow(15); }}
          options={[["all", L("Svi sektori i kategorije", "All sectors and categories")], ...sectors.map((item) => [item, item])]} />
      </div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-cream-400">
        <span>{visible.length} {L("ETF-ova u bazi", "ETFs tracked")}</span>
        <span>{L("Dostupne cene i finansijski podaci iz poslednjeg ažuriranja", "Prices and financial data from the latest update")}</span>
      </div>
      {visible.length ? <div className="grid min-w-0 gap-3 md:grid-cols-2">
        {visible.slice(0, show).map((fund, index) => {
          const chart = series(prices, fund.ticker);
          const history = filterPeriod(chart, historyPeriod);
          const chartHistory = groupSeries(history, ["5Y", "10Y", "MAX"].includes(historyPeriod) ? "M" : historyPeriod === "3Y" ? "W" : "D");
          const holdings = Array.isArray(fund.holdings) ? fund.holdings.slice(0, 10) : [];
          const fundInfo = fund.fund || {};
          const distribution = fundInfo.distribution || (/\b(acc|accumulating)\b/i.test(fund.name) ? "acc" : /\b(dist|distributing)\b/i.test(fund.name) ? "dist" : null);
          const ter = fundInfo.ter ?? fundInfo.expense_ratio;
          const details = [
            [L("Indeks", "Index tracked"), fundInfo.index],
            ["TER", ter != null ? `${num(ter * 100, 2, lang)}%` : null],
            [L("Isplata dividende", "Distribution policy"), distribution === "acc" ? L("Akumulirajući", "Accumulating") : distribution === "dist" ? L("Isplaćujući", "Distributing") : null],
            [L("Replikacija", "Replication"), fundInfo.replication === "physical" ? L("Fizička", "Physical") : fundInfo.replication === "sampling" ? L("Fizičko uzorkovanje", "Physical sampling") : fundInfo.replication === "synthetic" ? L("Sintetička", "Synthetic") : null],
            [L("Valuta fonda", "Fund currency"), fund.currency],
            [L("Domicil", "Domicile"), fundInfo.domicile],
            ["ISIN", fundInfo.isin],
            [L("Broj pozicija", "Number of holdings"), fundInfo.holdings_count],
            [L("Veličina fonda", "Fund assets"), fundInfo.assets ? big(fundInfo.assets, lang) : null],
            [L("Izdavač", "Fund provider"), fundInfo.family],
            [L("Kategorija", "Category"), fundInfo.category || fund.etf_sector],
          ].filter(([, value]) => value !== null && value !== undefined && value !== "");
          const expanded = open === fund.ticker;
          return <Card key={fund.ticker} hover={false} className="min-w-0 overflow-hidden border-ink-600 bg-[#0d090b] p-4 transition hover:border-white/25">
            <button type="button" aria-expanded={expanded} onClick={() => setOpen(expanded ? "" : fund.ticker)}
              className="block w-full min-w-0 rounded-xl text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold-400">
              <div className="flex min-w-0 items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-bold text-gold-300">{fund.ticker}</span>
                    {fund.researchScore !== null && <span className="rounded-full border border-gold-500/30 bg-gold-500/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-gold-200">{L("ocena", "score")} {num(fund.researchScore, 0, lang)}/100</span>}
                    {index < 15 && <span className="rounded-full border border-white/15 bg-white/[0.04] px-2 py-0.5 text-[10px] font-semibold text-cream-100">#{index + 1}</span>}
                  </div>
                  <div className="mt-1 break-words font-semibold leading-snug text-cream-50">{fund.name}</div>
                  {(fund.etf_sector || fund.fund?.category) && <div className="mt-1 text-xs text-cream-400">{fund.etf_sector || fund.fund.category}</div>}
                </div>
                <div className="shrink-0 text-right">
                  <div className="font-mono text-lg text-cream-50">{num(fund.price, 2, lang)} {fund.currency}</div>
                </div>
              </div>
              <div className="mt-3 h-9 w-full opacity-90"><SparkLite data={(fund.spark || []).slice(-45).map((value) => ({ value }))} /></div>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[[L("Danas", "1 day"), fund.r1d, "return"], [L("1 ned.", "1 week"), fund.r1w, "return"], [L("1 mes.", "1 month"), fund.r1m, "return"], ["6M", fund.r6m, "return"], ["1Y", fund.r1y, "return"], ["3Y", fund.return3y, "return"], ["5Y", fund.return5y, "return"], [L("Volatilnost", "Volatility"), fund.vol, "vol"], ["TER", fund.ter, "ter"], [L("Maks. pad 5G", "5Y max drawdown"), fund.drawdown5y, "return"], [L("Dividenda", "Yield"), fund.div, "return"]].filter(([, value]) => value !== null && value !== undefined).map(([label, value, type]) =>
                  <div key={label} className="rounded-lg border border-ink-600 bg-black/40 px-2 py-2">
                    <div className="stat-label">{label}</div>
                    <div className={cls("mt-1 font-mono text-xs", type === "vol" ? "text-cream-200" : upDown(value))}>{type === "ter" ? `${num(value * 100, 2, lang)}%` : pct(value, type === "vol" ? 0 : 1, lang)}</div>
                  </div>)}
              </div>
            </button>
            {expanded && <div className="mt-4 border-t border-ink-600 pt-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="font-semibold text-cream-100">{L("Istorijsko kretanje cene", "Historical price performance")}</div>
                <div className="flex flex-wrap gap-1.5">{["1Y", "3Y", "5Y", "10Y", "MAX"].map((period) => <button key={period} type="button" onClick={() => setHistoryPeriod(period)} className={cls("rounded-lg border px-2.5 py-1.5 text-xs transition", historyPeriod === period ? "border-gold-400 bg-gold-500/15 text-gold-200" : "border-ink-600 text-cream-300 hover:border-gold-400/60 hover:text-cream-50")}>{period === "MAX" ? L("Sve", "Max") : period}</button>)}</div>
              </div>
              {chartHistory.length > 1 ? <><PriceChart data={chartHistory} height={250} /><div className="mt-2 text-xs text-cream-400">{history[0].time} – {history[history.length - 1].time} · {chartHistory.length} {L("tačaka na grafikonu", "chart points")}</div></> : <p className="text-sm text-cream-400">{L("Za izabrani period nema dovoljno istorijskih cena.", "There is not enough price history for this period.")}</p>}
              {details.length > 0 && <div className="mt-5"><h3 className="mb-3 font-display text-lg font-semibold text-cream-50">{L("Podaci o fondu", "Fund details")}</h3><dl className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{details.map(([label, value]) => <div key={label} className="rounded-lg border border-ink-600 bg-black/35 p-3"><dt className="stat-label">{label}</dt><dd className="mt-1 break-words text-sm text-cream-100">{value}</dd></div>)}</dl></div>}
              {holdings.length > 0 && <div className="mt-5">
                <h3 className="font-display text-lg font-semibold text-cream-50">{L("10 najvećih pozicija fonda", "Fund's 10 largest holdings")}</h3>
                <ol className="mt-3 grid gap-2 sm:grid-cols-2">
                {holdings.map((holding, i) => <li key={holding.ticker || holding.name} className="flex min-w-0 items-center gap-2 rounded-lg border border-ink-600 bg-black/35 px-3 py-2">
                  <span className="w-5 shrink-0 font-mono text-xs text-gold-400">{i + 1}.</span>
                  <span className="min-w-0 flex-1 truncate text-sm text-cream-100">{holding.name} {holding.ticker && <span className="font-mono text-xs text-cream-400">· {holding.ticker}</span>}</span>
                  {holding.weight !== null && holding.weight !== undefined && <span className="shrink-0 font-mono text-xs text-gold-300">{num(holding.weight <= 1 ? holding.weight * 100 : holding.weight, 1, lang)}%</span>}
                </li>)}
                </ol>
              </div>}
              {fund.news?.length > 0 && <div className="mt-4"><div className="mb-2 font-semibold text-cream-100">{L("Najnovije vesti o ETF-u", "Latest ETF news")}</div><div className="space-y-2">{fund.news.slice(0, 3).map((news) => <a key={news.id} href={news.link} target="_blank" rel="noreferrer" className="block rounded-lg border border-ink-600 p-3 text-sm text-cream-200 hover:border-white/25">{news.title}</a>)}</div></div>}
            </div>}
            <button type="button" onClick={() => setOpen(expanded ? "" : fund.ticker)} className="mt-3 min-h-10 w-full rounded-lg border border-ink-600 px-3 text-sm font-medium text-gold-300 transition hover:border-gold-400/60 hover:bg-gold-500/5">
              {expanded ? L("Sakrij detalje", "Hide details") : L("Kretanje i pozicije fonda", "Performance and fund holdings")}
            </button>
          </Card>;
        })}
      </div> : <Empty>{L("Nema ETF-ova za ovaj filter.", "No ETFs match this filter.")}</Empty>}
      {visible.length > show && <div className="mt-5 text-center"><button className="btn" onClick={() => setShow((value) => value + 15)}>{L("Učitaj još", "Load more")}</button></div>}
    </div>
  );
}

export default function StocksPage() {
  const { lang } = useLang();
  const t = useT();
  const { route, setQuery } = useRoute();
  const { data: [data, prices], loading } = useData(["stocks.json", "prices_all.json"]);
  const [tierF, setTierF] = useState(null);
  const [how, setHow] = useState(false);
  const tab = route.q.tab || "opp";
  const [q, setQ] = useState(route.q.q || "");
  const [secs, setSecs] = useState([]);
  const [sectorSearch, setSectorSearch] = useState("");
  const [secOpen, setSecOpen] = useState(false);
  const secBtn = useRef(null);
  const closeSec = useCallback(() => setSecOpen(false), []);
  const [sort, setSort] = useState("opp");
  const [fallen, setFallen] = useState(false);
  const [instrumentFilter, setInstrumentFilter] = useState("stocks");
  const [show, setShow] = useState(12);
  const [days, setDays] = useState(30);
  const list = (data && data.stocks) || [];
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    let r = list.filter((x) => {
      const themeName = data?.theme_names?.[x.theme]?.[lang === "en" ? 1 : 0] || "";
      const focusMatch = !secs.length || secs.some((focus) => focus.startsWith("theme:")
        ? x.theme === focus.slice(6)
        : x.sector === focus.slice(7));
      return (instrumentFilter === "all" || (instrumentFilter === "etf" ? !!x.etf : !x.etf)) && focusMatch
        && (!tierF || x.tier === tierF) && (!fallen || (x.dd !== undefined && x.dd <= -0.08))
        && (!s || [x.name, x.ticker, x.sector, x.sector_sr, x.industry, x.industry_sr, themeName].join(" ").toLowerCase().includes(s));
    });
    const k = { opp: (x) => -(x.opp ?? -1), score: (x) => -(x.score ?? -1), dd: (x) => x.dd ?? 0, up: (x) => -(x.upside ?? -9), r1y: (x) => -(x.r1y ?? -9), r1d: (x) => -(x.r1d ?? -9), div: (x) => -(x.div ?? 0) }[sort];
    return [...r].sort((a, b) => k(a) - k(b));
  }, [list, data, lang, q, secs, sort, fallen, instrumentFilter, tierF]);
  if (route.parts[1]) return data && prices ? <Detail tk={decodeURIComponent(route.parts[1])} data={data} prices={prices} /> : <Skeleton className="h-[500px]" />;
  const smap = Object.fromEntries(list.map((x) => [x.ticker, x]));
  const opps = ((data && (data.top25 || data.top20)) || []).map((t) => smap[t]).filter(Boolean);
  const sectors = [...new Set(list.filter((x) => x.sector).map((x) => x.sector))].sort();
  const tw = (data && data.tailwind) || {};
  const good = Object.entries(tw).filter(([, v]) => v > 0.1).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const bad = Object.entries(tw).filter(([, v]) => v < -0.1).sort((a, b) => a[1] - b[1]).slice(0, 2);
  const sectorProspects = sectors.map((sector) => {
    const members = list.filter((stock) => stock.sector === sector && !stock.etf);
    const scores = members.map((stock) => +stock.opp).filter(Number.isFinite);
    return { sector, count: members.length, score: scores.length ? scores.reduce((sum, value) => sum + value, 0) / scores.length : null, tailwind: +(tw[sector] || 0) };
  }).sort((a, b) => {
    const signal = (item) => (item.tailwind > 0.1 ? 2 : item.tailwind < -0.1 ? 0 : 1);
    return signal(b) - signal(a) || (b.score ?? -1) - (a.score ?? -1);
  });
  const sn = (k) => (lang === "sr" ? (data.sectors_sr || {})[k] || k : k);
  const themeOptions = Object.entries(data?.theme_names || {}).filter(([key]) => list.some((stock) => stock.theme === key))
    .map(([key, names]) => ({ value: "theme:" + key, label: names[lang === "en" ? 1 : 0] }))
    .filter((option) => !sectorSearch.trim() || option.label.toLocaleLowerCase().includes(sectorSearch.trim().toLocaleLowerCase()) || option.value.toLocaleLowerCase().includes(sectorSearch.trim().toLocaleLowerCase()));
  const visibleSectors = sectors.filter((sector) => !sectorSearch.trim() || sn(sector).toLocaleLowerCase().includes(sectorSearch.trim().toLocaleLowerCase()) || sector.toLocaleLowerCase().includes(sectorSearch.trim().toLocaleLowerCase()));
  return (
    <div>
      <PageHead title={t("stocks")} sub={lang === "en" ? "Today's opportunities, public stocks and UCITS ETFs with charts, and the themes moving the market." : "Današnje prilike, javna lista akcija i UCITS ETF-ova sa grafikonima i teme koje pokreću tržište."} right={<ProvenanceBadge provenance={data?.provenance} />} />
      <Tabs value={tab} onChange={(v) => setQuery({ tab: v })} options={[["opp", t("oppNow"), <Sparkles size={15} key="i" />], ["all", t("explore"), <Compass size={15} key="i" />],
        ["markets", t("markets"), <LineChart size={15} key="i" />], ["themes", t("themes"), <Flame size={15} key="i" />], ["etfs", lang === "en" ? "ETFs" : "ETF-ovi", <LineChart size={15} key="i" />]]} />
      <TabPanel k={tab}>
      {loading ? <Skeleton className="h-96" /> : !data ? <Empty>{lang === "en" ? "We couldn't load the stock data. Check your connection and try again." : "Nismo uspeli da učitamo podatke o akcijama. Proveri vezu i pokušaj ponovo."}<button className="btn mt-3" onClick={() => window.location.reload()}>{lang === "en" ? "Retry" : "Pokušaj ponovo"}</button></Empty> : tab === "opp" ? (
        <div>
          <Card hover={false} className="mb-6 p-5">
            <button onClick={() => setHow((x) => !x)} className="flex w-full items-center justify-between text-left">
              <span className="flex items-center gap-2 font-display text-lg font-semibold"><BookOpen size={18} className="text-gold-500" />{lang === "en" ? "How up to 25 ideas are ranked" : "Kako rangiramo do 25 predloga"}</span>
              <span className="text-cream-400">{how ? "▲" : "▼"}</span>
            </button>
            {how && (
              <motion.ul initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-4 space-y-2 text-sm text-cream-300">
                {(lang === "en" ? [
                  "Quality at a discount: profitable, growing companies that are at least 8% below their 52-week high, where analysts see upside.",
                  "Trend first: the 200-day average shows direction. A pullback inside an uptrend is preferred. A stock that keeps falling below its 200-day average is ranked lower.",
                  "Entry timing: RSI 30-50 and turning up is the entry zone. Above 70 the stock has risen too fast - wait for a pullback.",
                  "Growth, valuation and quality: revenue growth, margins, ROE, debt, forward P/E and PEG, plus free-cash-flow yield when Yahoo Finance supplies it. P/S is shown as context because it needs peer comparison.",
                  "Supportive news: sectors helped by what the news is talking about now (AI, power, defence, rates...), plus the tone of company news.",
                  "Position size by risk tier: blue chip up to ~10%, growth 1-5%, speculative under 1% - and buy in parts (DCA), keeping 5-15% in cash. Metrics such as insider/13F activity, MACD and Bollinger Bands are not available in this app's current data feed, so they are not scored.",
                ] : [
                  "Kvalitet po nižoj ceni: profitabilne kompanije koje rastu, a cena im je bar 8% ispod najviše u poslednjih godinu dana i analitičari očekuju rast.",
                  "Prvo trend: 200-dnevni prosek pokazuje pravac. Prednost ima kratka korekcija u rastućem trendu. Akcija koja uporno pada ispod 200-dnevnog proseka rangira se niže.",
                  "Trenutak ulaza: RSI između 30 i 50 koji počinje da raste je dobra zona za kupovinu. Iznad 70 akcija je prekupljena, odnosno prebrzo je porasla - bolje je sačekati korekciju.",
                  "Rast, vrednovanje i kvalitet: rast prihoda, marže, ROE, dug, forward P/E i PEG, kao i prinos slobodnog novčanog toka kada ga Yahoo Finance dostavi. P/S se prikazuje kao kontekst jer ga treba porediti sa sličnim kompanijama.",
                  "Podrška iz vesti: sektori kojima idu na ruku teme o kojima se trenutno piše (AI, struja, odbrana, kamate...), kao i ton vesti o samoj kompaniji.",
                  "Veličina pozicije po nivou rizika: blue chip do ~10%, rast 1-5%, spekulativno ispod 1% - kupuj u delovima (DCA) i drži 5-15% u gotovini. Podaci poput insajderskih/13F transakcija, MACD-a i Bollingerovih opsega nisu dostupni u trenutnom izvoru aplikacije i zato ne ulaze u ocenu.",
                ]).map((x, i) => <li key={i} className="flex gap-2.5"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rotate-45 bg-gold-500" />{x}</li>)}
              </motion.ul>
            )}
          </Card>
          <Card hover={false} className="mb-6 p-5">
            <div className="mb-1 font-display text-lg font-semibold text-cream-50">{lang === "en" ? "Sector outlook" : "Pregled sektora"}</div>
            <p className="mb-4 text-sm leading-relaxed text-cream-400">{lang === "en" ? "Every sector in the tracked universe, ranked by recent news tailwind and average opportunity score of tracked companies. These are research signals, not forecasts." : "Svi sektori iz baze, poređani prema podršci iz aktuelnih vesti i prosečnoj oceni prilike praćenih kompanija. Ovo su signali za istraživanje, ne prognoze."}</p>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {sectorProspects.map((item) => <button type="button" key={item.sector} onClick={() => { setSecs(["sector:" + item.sector]); setQuery({ tab: "all" }); }}
                className="group rounded-xl border border-ink-600 bg-ink-850/70 p-3 text-left transition hover:border-white/25 hover:bg-white/[0.03] focus:outline-none focus:ring-2 focus:ring-gold-400/60">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-semibold text-cream-50">{sn(item.sector)}</span>
                  {item.score !== null && <span className="shrink-0 font-mono text-xs text-gold-300">{lang === "en" ? "avg score" : "prosek"} {num(item.score, 0, lang)}</span>}
                </div>
                <div className="mt-1 flex items-center justify-between gap-2 text-xs">
                  <span className={item.tailwind > 0.1 ? "text-up" : item.tailwind < -0.1 ? "text-down" : "text-cream-400"}>
                    {item.tailwind > 0.1 ? (lang === "en" ? "Positive news signal" : "Pozitivan signal iz vesti") : item.tailwind < -0.1 ? (lang === "en" ? "News headwind" : "Negativan signal iz vesti") : (lang === "en" ? "No clear news signal" : "Bez jasnog signala iz vesti")}
                  </span>
                  <span className="text-cream-500">{countOf(item.count, "companies", lang)}</span>
                </div>
                <span className="mt-2 inline-flex text-xs font-medium text-gold-500 group-hover:text-cream-50">{lang === "en" ? "View this sector" : "Prikaži sektor"} →</span>
              </button>)}
            </div>
          </Card>
          <div className="space-y-5">{opps.length ? opps.map((s, i) => <OppCard key={s.ticker} s={s} prices={prices} i={i} sectors={data.sectors_sr} tierSize={data.tier_size} />)
            : <Empty>{lang === "en" ? "There isn't enough recent price history to rank ideas yet." : "Još nema dovoljno skorašnjih cena da bismo rangirali predloge."}</Empty>}</div>
        </div>
      ) : tab === "all" ? (
        <div>
          <div className="mb-3 flex flex-wrap gap-2">
            <div className="relative min-w-[220px] flex-1">
              <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-cream-500" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={lang === "en" ? "Name, symbol or sector" : "Naziv, simbol ili sektor"} className="field pl-10" />
            </div>
            <Select value={sort} onChange={setSort} width={280} align="right" options={[["opp", lang === "en" ? "Best opportunity" : "Najbolja prilika"], ["score", lang === "en" ? "Factor score" : "Faktorska ocena"], ["dd", lang === "en" ? "Biggest drop" : "Najveći pad od maksimuma"],
                ["up", lang === "en" ? "Analyst upside" : "Najveći potencijal po analitičarima"], ["r1y", lang === "en" ? "Best 1 year" : "Najveći rast za godinu"], ["r1d", lang === "en" ? "Best today" : "Najveći rast danas"],
                ["div", lang === "en" ? "Highest dividend" : "Najveća dividenda"]]} />
          </div>
          <div className="filter-panel mb-5 rounded-2xl border p-3 md:p-4">
            <div className="grid gap-3 md:grid-cols-[auto_1fr] md:items-center md:gap-x-5">
              <span className="filter-label">{lang === "en" ? "Type" : "Vrsta"}</span>
              <Segmented size="sm" className="w-fit" value={instrumentFilter} onChange={setInstrumentFilter}
                options={[["stocks", lang === "en" ? "Stocks" : "Akcije"], ["etf", "ETF-ovi"], ["all", lang === "en" ? "All" : "Sve"]]} />
              <span className="filter-label">{lang === "en" ? "Risk" : "Rizik"}</span>
              <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
                {Object.entries(data.tiers || {}).map(([k, v]) => <Chip key={k} active={tierF === k} onClick={() => setTierF(tierF === k ? null : k)}>{v[lang === "en" ? 1 : 0]}</Chip>)}
              </div>
              <span className="filter-label">{lang === "en" ? "Narrow down" : "Suzi izbor"}</span>
              <div className="flex flex-wrap items-center gap-1.5">
                <Chip active={fallen} onClick={() => setFallen((x) => !x)}>{t("onlyFallen")}</Chip>
                <button type="button" ref={secBtn} onClick={() => setSecOpen((x) => !x)} aria-expanded={secOpen}
                  className={cls("dropdown-trigger flex min-h-10 shrink-0 items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium", (secOpen || secs.length) && "is-open")}>
                  {lang === "en" ? "Sector or theme" : "Sektor ili tema"}{secs.length ? <span className="rounded-full bg-wine-600 px-2 py-0.5 text-xs text-cream-50">{secs.length}</span> : null}
                  <ChevronDown size={15} className={cls("text-cream-400 transition-transform duration-300", secOpen && "rotate-180")} />
                </button>
            <Popover open={secOpen} onClose={closeSec} anchor={secBtn} width={320}>
              <div className="flex items-center justify-between gap-2 px-2 pb-2 pt-1.5">
                <span className="text-sm font-semibold text-cream-50">{lang === "en" ? "Choose sectors or themes" : "Izaberi sektore ili teme"}</span>
                <button type="button" onClick={() => setSecs([])} className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-gold-400 transition hover:bg-white/[0.04] hover:text-cream-50">
                  {lang === "en" ? "Clear" : "Očisti"}
                </button>
              </div>
              <div className="relative mb-1.5 px-1">
                <Search size={14} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-cream-500" />
                <input className="field min-h-10 py-2 pl-9 text-sm" value={sectorSearch} onChange={(event) => setSectorSearch(event.target.value)}
                  placeholder={lang === "en" ? "Search sectors or themes" : "Pretraži sektore ili teme"} aria-label={lang === "en" ? "Search sectors or themes" : "Pretraži sektore ili teme"} />
              </div>
              {visibleSectors.length > 0 && <p className="dropdown-label">{lang === "en" ? "Company sectors" : "Sektori kompanija"}</p>}
              {visibleSectors.map((sector) => {
                const value = "sector:" + sector;
                return <DropItem key={value} selected={secs.includes(value)} onClick={() => setSecs((current) => current.includes(value) ? current.filter((item) => item !== value) : [...current, value])}>{sn(sector)}</DropItem>;
              })}
              {themeOptions.length > 0 && <p className="dropdown-label">{lang === "en" ? "Investment themes" : "Investicione teme"}</p>}
              {themeOptions.map((option) => <DropItem key={option.value} selected={secs.includes(option.value)} onClick={() => setSecs((current) => current.includes(option.value) ? current.filter((item) => item !== option.value) : [...current, option.value])}>{option.label}</DropItem>)}
              {!visibleSectors.length && !themeOptions.length &&
                <p className="px-3 py-4 text-sm text-cream-400">{lang === "en" ? "No matching sectors or themes." : "Nema sektora ili tema za ovu pretragu."}</p>}
              <div className="sticky bottom-0 -mx-1.5 -mb-1.5 mt-1.5 border-t border-white/[0.08] bg-[#0d090b] p-2">
                <button type="button" onClick={closeSec} className="btn btn-primary w-full">{lang === "en" ? `Show ${countOf(filtered.length, "stocks", lang)}` : `Prikaži ${countOf(filtered.length, "stocks", lang)}`}</button>
              </div>
            </Popover>
              </div>
            </div>
            <AnimatePresence initial={false}>
              {(secs.length > 0 || fallen || tierF || instrumentFilter !== "stocks" || q) && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }} className="overflow-hidden">
                  <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-white/[0.08] pt-3">
                    <span className="mr-1 text-xs text-cream-400">{lang === "en" ? "Active:" : "Aktivno:"}</span>
                    {q && <ActiveTag onRemove={() => setQ("")}>„{q}“</ActiveTag>}
                    {instrumentFilter !== "stocks" && <ActiveTag onRemove={() => setInstrumentFilter("stocks")}>{instrumentFilter === "etf" ? "ETF-ovi" : (lang === "en" ? "All types" : "Sve vrste")}</ActiveTag>}
                    {tierF && <ActiveTag onRemove={() => setTierF(null)}>{(data.tiers || {})[tierF]?.[lang === "en" ? 1 : 0]}</ActiveTag>}
                    {fallen && <ActiveTag onRemove={() => setFallen(false)}>{t("onlyFallen")}</ActiveTag>}
                    {secs.map((v) => <ActiveTag key={v} onRemove={() => setSecs((c) => c.filter((x) => x !== v))}>{v.startsWith("sector:") ? sn(v.slice(7)) : (themeOptions.find((o) => o.value === v) || {}).label || v}</ActiveTag>)}
                    <button type="button" onClick={() => { setQ(""); setInstrumentFilter("stocks"); setTierF(null); setFallen(false); setSecs([]); }}
                      className="ml-auto rounded-full px-3 py-1.5 text-xs font-semibold text-gold-400 transition hover:bg-white/[0.05] hover:text-cream-50">{lang === "en" ? "Reset all" : "Poništi sve"}</button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          <div className="mb-3 flex items-center gap-2 text-sm text-cream-300"><motion.b key={filtered.length} initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} className="font-mono text-cream-50">{filtered.length}</motion.b>{plural(filtered.length, "stocks", lang)}</div>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{filtered.slice(0, show).map((s, i) => <StockCard key={s.ticker} s={s} i={i} sectors={data.sectors_sr} />)}</div>
          {filtered.length > show && <div className="mt-6 text-center"><button className="btn" onClick={() => setShow((x) => x + 12)}>{t("loadMore")}</button></div>}
        </div>
      ) : tab === "etfs" ? (
        <ETFPanel stocks={list} prices={prices} lang={lang} />
      ) : tab === "markets" ? (
        <div>
          <div className="mb-5"><Segmented size="sm" value={days} onChange={setDays} options={periodOpts(t)} /></div>
          <MarketsPanel prices={prices} stocks={list} days={days} />
        </div>
      ) : (
        <div>
          <p className="mb-5 text-sm text-cream-400">{lang === "en" ? "Last 7 days compared with the previous 4 weeks - and which sectors each theme helps or hurts." : "Poslednjih 7 dana u odnosu na prethodne 4 nedelje - i kojim sektorima svaka tema pomaže ili šteti."}</p>
          <div className="grid gap-4 md:grid-cols-2">{(data.themes || []).map((th, i) => <ThemeCard key={th.sr} th={th} i={i} sectors={data.sectors_sr} />)}</div>
        </div>
      )}
      </TabPanel>
    </div>
  );
}
