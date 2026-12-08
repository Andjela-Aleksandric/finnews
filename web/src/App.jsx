import { Component, Suspense, lazy, useCallback, useEffect, useMemo, useState } from "react";
import { LangCtx } from "./lib/i18n";
import { loadMeta, store } from "./lib/data";
import { owner } from "./lib/github";
import { applyTheme, useTheme } from "./lib/theme";
import Shell, { RouteCtx } from "./components/Shell";
import { AppCtx, Reader } from "./components/News";
import { Skeleton, Toaster, toast } from "./components/ui";

import Home from "./pages/Home";
const MarketsPage = lazy(() => import("./pages/Markets"));
const NewsPage = lazy(() => import("./pages/News"));
const StocksPage = lazy(() => import("./pages/Stocks"));
const IndicatorsPage = lazy(() => import("./pages/Indicators"));
const PortfolioPage = lazy(() => import("./pages/Portfolio"));
const Review = lazy(() => import("./pages/Review"));
const ResearchPage = lazy(() => import("./pages/Research"));
const ArchivePage = lazy(() => import("./pages/Archive"));
const SettingsPage = lazy(() => import("./pages/Settings"));

class PageErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false, diagnostics: "" };
  }
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error, info) {
    console.error(`FinNews page render failed (${this.props.pageLabel || "unknown"}):`, error);
    this.setState({
      diagnostics: [error?.stack || String(error), info?.componentStack].filter(Boolean).join("\n\n"),
    });
  }
  render() {
    if (this.state.failed) {
      const en = this.props.lang === "en";
      const name = this.props.pageLabel || (en ? "Page" : "Stranica");
      return (
        <div role="alert" className="mx-auto my-8 max-w-xl rounded-2xl border border-ink-600 bg-ink-850 p-6 text-cream-100">
          <h2 className="font-display text-xl font-semibold">
            {en ? `Could not load ${name}` : `Stranica „${name}“ nije mogla da se učita`}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-cream-300">
            {en
              ? "This view encountered an error. Technical details are shown below so you do not need to open the console."
              : "Prikaz je naišao na grešku. Detalji su ispod, tako da ne moraš da otvaraš konzolu."}
          </p>
          <details className="mt-4 rounded-xl border border-ink-600 bg-ink-800 p-3">
            <summary className="cursor-pointer text-sm font-medium text-wine-400">
              {en ? "Error details" : "Detalji greške"}
            </summary>
            <pre className="mt-3 max-h-72 overflow-auto whitespace-pre-wrap break-words text-xs leading-relaxed text-cream-200">
              {this.state.diagnostics || (en ? "Details are not available yet." : "Detalji još nisu dostupni.")}
            </pre>
          </details>
          <button type="button" className="btn btn-primary mt-4" onClick={() => window.location.reload()}>
            {en ? "Reload page" : "Osveži stranicu"}
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const PAGE_LABELS = {
  "": ["Danas", "Today"],
  trzista: ["Tržišta", "Markets"],
  vesti: ["Vesti", "News"],
  akcije: ["Akcije i ETF", "Stocks & ETFs"],
  indikatori: ["Pokazatelji", "Metrics"],
  portfolio: ["Portfolio", "Portfolio"],
  pregled: ["Pregled perioda", "Period review"],
  istrazivanja: ["Istraživanja", "Research"],
  arhiva: ["Arhiva", "Archive"],
  podesavanja: ["Podešavanja", "Settings"],
};

const PAGES = {
  "": Home,
  trzista: MarketsPage,
  vesti: NewsPage,
  akcije: StocksPage,
  indikatori: IndicatorsPage,
  portfolio: PortfolioPage,
  pregled: Review,
  istrazivanja: ResearchPage,
  arhiva: ArchivePage,
  podesavanja: SettingsPage,
};

function parseHash() {
  const h = decodeURI(location.hash.replace(/^#/, "")) || "/";
  const [path, qs] = h.split("?");
  const parts = path.split("/").filter(Boolean);
  const q = Object.fromEntries(new URLSearchParams(qs || ""));
  return { page: parts[0] || "", parts, q, path };
}

function PageFallback() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-10 w-56" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}

export default function App() {
  const [, setReady] = useState(false);
  const [err, setErr] = useState(null);
  const [route, setRoute] = useState(parseHash());
  const [lang, setLangS] = useState(store.get("lang", "sr"));
  const [orig, setOrigS] = useState(store.get("orig", false));
  const [starredItems, setStarred] = useState(store.get("starred", []));
  const [reading, setReading] = useState(null);
  const [ownerState, setOwnerState] = useState(() => owner.get());
  const { pref } = useTheme();

  useEffect(() => {
    applyTheme(pref);
  }, [pref]);

  useEffect(() => owner.subscribe(setOwnerState), []);
  useEffect(() => {
    loadMeta()
      .then(() => setReady(true))
      .catch((e) => {
        setErr(String(e));
        setReady(true);
      });
  }, []);
  useEffect(() => {
    const f = () => {
      setRoute(parseHash());
      window.scrollTo({ top: 0, behavior: "instant" in window ? "instant" : "auto" });
    };
    window.addEventListener("hashchange", f);
    return () => window.removeEventListener("hashchange", f);
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const go = useCallback((p) => {
    location.hash = p.startsWith("/") ? p : "/" + p;
  }, []);

  const setQuery = useCallback((upd) => {
    const r = parseHash();
    const q = { ...r.q, ...upd };
    Object.keys(q).forEach((k) => (q[k] === undefined || q[k] === null || q[k] === "") && delete q[k]);
    const qs = new URLSearchParams(q).toString();
    history.replaceState(null, "", "#" + r.path + (qs ? "?" + qs : ""));
    setRoute(parseHash());
  }, []);

  const app = useMemo(
    () => ({
      orig,
      setOrig: (v) => {
        setOrigS(v);
        store.set("orig", v);
      },
      isOwner: !!ownerState,
      starredItems,
      starred: starredItems.map((x) => x.id),
      toggleStar: (it) =>
        setStarred((l) => {
          const has = l.some((x) => x.id === it.id);
          const n = has ? l.filter((x) => x.id !== it.id) : [{ ...it }, ...l].slice(0, 500);
          store.set("starred", n);
          toast(
            has
              ? lang === "en"
                ? "Removed from saved"
                : "Uklonjeno iz sačuvanih"
              : lang === "en"
                ? "Saved ★"
                : "Sačuvano ★",
          );
          return n;
        }),
      open: (it) => setReading(it),
    }),
    [orig, ownerState, starredItems, lang],
  );

  const langCtx = useMemo(
    () => ({
      lang,
      setLang: (l) => {
        setLangS(l);
        store.set("lang", l);
      },
    }),
    [lang],
  );

  const Page = PAGES[route.page] || Home;
  const pageLabelPair = PAGE_LABELS[route.page] || PAGE_LABELS[""];
  const pageLabel = lang === "en" ? pageLabelPair[1] : pageLabelPair[0];

  return (
    <LangCtx.Provider value={langCtx}>
      <RouteCtx.Provider value={{ route, go, setQuery }}>
        <AppCtx.Provider value={app}>
          {err && (
            <div role="status" className="mx-auto max-w-7xl px-4 pt-4">
              <div className="rounded-xl border border-wine-500/40 bg-ink-850 px-4 py-3 text-sm text-cream-200">
                FinNews je pokrenut, ali dodatni podaci nisu učitani. Proveri vezu i osveži stranicu.
              </div>
            </div>
          )}
          <Shell>
            <PageErrorBoundary key={route.page} pageLabel={pageLabel} lang={lang}>
              <Suspense fallback={<PageFallback />}>
                <Page />
              </Suspense>
            </PageErrorBoundary>
          </Shell>
          {reading && <Reader it={reading} onClose={() => setReading(null)} />}
          <Toaster />
        </AppCtx.Provider>
      </RouteCtx.Provider>
    </LangCtx.Provider>
  );
}
