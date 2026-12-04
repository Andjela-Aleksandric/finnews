import { useEffect, useMemo, useRef, useState } from "react";
import { Bookmark, Search, Sparkles } from "lucide-react";
import { countOf, plural, useLang, useT } from "../lib/i18n";
import { itSum, itTitle } from "../lib/fmt";
import { getMeta, useData } from "../lib/data";
import { PageHead, useRoute } from "../components/Shell";
import { NewsCard, NewsRow, useApp } from "../components/News";
import { Empty, Segmented, Select, Skeleton, Tabs } from "../components/ui";
import { PaperRow } from "./Research";
import { MODEL_MB, loadIndex, modelReady, semanticSearch } from "../lib/semantic";
import { TabPanel } from "../components/ui";

export default function ArchivePage() {
  const { lang } = useLang();
  const t = useT();
  const app = useApp();
  const { route, setQuery } = useRoute();
  const tab = route.q.tab || "search";
  const meta = getMeta();
  const months = ["recent", ...[...((meta && meta.months) || [])].reverse()];
  const [m, setM] = useState("recent");
  const [q, setQ] = useState("");
  const mode = route.q.mode === "meaning" ? "meaning" : "words";
  const { loading, data: [items] } = useData([mode === "words" ? (m === "recent" ? "news/recent.json" : `news/${m}.json`) : null]);
  const res = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (items || []).filter((x) => !s || (x.t + " " + itTitle(x, lang) + " " + itSum(x, lang) + " " + x.s).toLowerCase().includes(s))
      .sort((a, b) => b.p.localeCompare(a.p)).slice(0, 150);
  }, [items, q, lang]);
  const mLabel = (k) => (k === "recent" ? (lang === "en" ? "Last 8 days" : "Poslednjih 8 dana")
    : new Date(k + "-15").toLocaleDateString(lang === "en" ? "en-GB" : "sr-Latn-RS", { month: "long", year: "numeric" }));
  return (
    <div>
      <PageHead title={t("archive")} sub={lang === "en" ? "Search every story from the last 6 months, and your saved stories." : "Pretraži sve vesti iz poslednjih 6 meseci i svoje sačuvane vesti."} />
      <Tabs value={tab} onChange={(v) => setQuery({ tab: v })} options={[["search", t("search"), <Search size={15} key="s" />], ["saved", `${t("savedItems")} · ${app.starredItems.length}`, <Bookmark size={15} key="b" />]]} />
      <TabPanel k={tab}>
      {tab === "saved" ? (app.starredItems.length ? <div className="grid gap-4 md:grid-cols-2">{app.starredItems.map((it, i) => <NewsCard key={it.id} it={it} i={i} />)}</div>
        : <Empty icon={<Bookmark className="text-cream-500" />}>{lang === "en" ? "Tap the bookmark on any story and it will show up here." : "Klikni na znak za čuvanje kod bilo koje vesti i ona će se pojaviti ovde."}</Empty>) : (
        <>
          <div className="mb-4">
            <Segmented size="sm" value={mode} onChange={(v) => setQuery({ tab: "search", mode: v })}
              options={[["words", lang === "en" ? "By words" : "Po rečima"], ["meaning", lang === "en" ? "By meaning" : "Po smislu", <Sparkles size={13} key="s" />]]} />
          </div>
          {mode === "meaning" ? <MeaningSearch /> : <>
          <div className="mb-5 flex flex-wrap gap-2">
            <div className="relative min-w-[220px] flex-1">
              <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-cream-500" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={lang === "en" ? "Search titles and summaries" : "Pretraži naslove i opise"} className="field pl-10" />
            </div>
            <Select value={m} onChange={setM} width={220} options={months.map((k) => [k, mLabel(k)])} />
          </div>
          {loading ? <Skeleton className="h-96" /> : res.length ? (
            <>
              <div className="mb-2 text-xs text-cream-500">{countOf(res.length, "stories", lang)}</div>
              <ul className="archive-list -mx-3 divide-y divide-ink-600/50">{res.map((it) => <NewsRow key={it.id} it={it} />)}</ul>
            </>
          ) : <Empty>{t("nothing")}</Empty>}
          </>}
        </>
      )}
      </TabPanel>
    </div>
  );
}

const EXAMPLES = {
  sr: ["kamatne stope i bankarski sektor", "potražnja za čipovima za veštačku inteligenciju", "cena nafte i OPEK", "carine i trgovinski rat"],
  en: ["interest rates and the banking sector", "demand for AI chips", "oil prices and OPEC", "tariffs and trade war"],
};

// Pretraga po smislu kroz 6 meseci vesti i studije. Model radi u pregledaču, bez slanja upita na server.
function MeaningSearch() {
  const { lang } = useLang();
  const t = useT();
  const L = (sr, en) => (lang === "en" ? en : sr);
  const [kind, setKind] = useState("news");
  const [q, setQ] = useState("");
  const [state, setState] = useState({ status: "idle", res: [] });
  const [progress, setProgress] = useState(null);
  const [missing, setMissing] = useState(0);
  const [ready, setReady] = useState(modelReady());
  const last = useRef(0);
  useEffect(() => { loadIndex().then((ix) => setMissing(ix ? ix.missing : -1)); }, []);
  const run = async (text, k = kind) => {
    const s = text.trim();
    if (s.length < 3) return;
    const id = ++last.current;
    setState((x) => ({ ...x, status: ready ? "searching" : "model" }));
    try {
      const res = await semanticSearch(s, { kind: k, onProgress: (p) => setProgress(p) });
      if (id !== last.current) return;
      setReady(true);
      setState({ status: "done", res, q: s });
    } catch (e) {
      if (id === last.current) setState({ status: e && e.message === "index" ? "noindex" : "error", res: [] });
    }
  };
  useEffect(() => { // kad je model već učitan, rezultati prate kucanje
    if (!ready || state.status === "idle" || q.trim().length < 3) return undefined;
    const h = setTimeout(() => run(q), 350);
    return () => clearTimeout(h);
  }, [q]); // eslint-disable-line
  const pick = (k) => { setKind(k); if (q.trim().length >= 3 && state.status !== "idle") run(q, k); };
  const busy = state.status === "model" || state.status === "searching";
  return (
    <div>
      <form className="mb-3 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); run(q); }}>
        <div className="relative min-w-[220px] flex-1">
          <Sparkles size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-cream-500" />
          <input value={q} onChange={(e) => setQ(e.target.value)} className="field pl-10" enterKeyHint="search"
            aria-label={L("Pretraga po smislu", "Search by meaning")}
            placeholder={L("Opiši temu svojim rečima, na srpskom ili engleskom", "Describe a topic in your own words, in English or Serbian")} />
        </div>
        <button type="submit" disabled={busy || q.trim().length < 3} className="btn btn-primary min-h-10 px-4 disabled:opacity-50">{L("Traži", "Search")}</button>
      </form>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segmented size="sm" value={kind} onChange={pick} options={[["news", L("Vesti", "News")], ["papers", L("Studije", "Research")]]} />
        {state.status === "idle" && EXAMPLES[lang === "en" ? "en" : "sr"].map((x) => (
          <button key={x} type="button" onClick={() => { setQ(x); run(x); }} className="rounded-full border border-white/10 px-3 py-1 text-xs text-cream-300 transition hover:border-white/25 hover:text-cream-50">{x}</button>
        ))}
      </div>
      {!ready && state.status !== "model" && <p className="mb-4 text-xs leading-relaxed text-cream-400">
        {L(`Pretraga po smislu nalazi vesti i studije o istoj temi i kada ne sadrže iste reči. Prva pretraga preuzima jezički model (oko ${MODEL_MB} MB) u pregledač. Posle toga radi odmah i bez slanja upita na server.`,
          `Search by meaning finds stories and studies on the same topic even when they use different words. The first search downloads a language model (about ${MODEL_MB} MB) into your browser. After that it is instant and your query never leaves your device.`)}
      </p>}
      {missing > 0 && <p className="mb-4 text-xs text-cream-500">{L(`Indeks se još dopunjuje: za ${missing} starijih dokumenata pretraga po smislu biće dostupna posle narednih osvežavanja.`,
        `The index is still being filled: ${missing} older documents will become searchable by meaning after the next refreshes.`)}</p>}
      {state.status === "model" ? <div className="rounded-2xl border border-white/10 p-5 text-sm text-cream-300" role="status">
        {L("Preuzimam jezički model", "Downloading the language model")}{progress != null ? ` · ${Math.round(progress * 100)}%` : "..."}
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full bg-gold-500 transition-all" style={{ width: `${Math.round((progress || 0) * 100)}%` }} /></div>
      </div>
        : state.status === "searching" && !state.res.length ? <Skeleton className="h-64" />
        : state.status === "noindex" ? <Empty>{L("Indeks za pretragu po smislu još nije napravljen. Pojaviće se posle sledećeg osvežavanja sajta.", "The search index is not ready yet. It will appear after the next site refresh.")}</Empty>
        : state.status === "error" ? <Empty>{L("Model nije mogao da se učita. Proveri vezu i pokušaj ponovo.", "The model could not be loaded. Check your connection and try again.")}</Empty>
        : state.status === "done" && !state.res.length ? <Empty>{t("nothing")}</Empty>
        : state.res.length ? <div className={busy ? "opacity-60 transition-opacity" : "transition-opacity"}>
          <div className="mb-2 text-xs text-cream-500">{L("Najsličnije po smislu, od najbližeg", "Closest in meaning first")}</div>
          {kind === "papers" ? <div className="grid gap-4 md:grid-cols-2">{state.res.map(({ it }, i) => <PaperRow key={it.id} p={it} i={i} />)}</div>
            : <ul className="archive-list -mx-3 divide-y divide-ink-600/50">{state.res.map(({ it }) => <NewsRow key={it.id} it={it} />)}</ul>}
        </div> : null}
    </div>
  );
}
