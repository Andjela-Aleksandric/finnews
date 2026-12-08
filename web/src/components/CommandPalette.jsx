import { useEffect, useMemo, useRef, useState } from "react";
import { CornerDownLeft, FlaskConical, Newspaper, Search, Sparkles, TrendingUp, X } from "lucide-react";
import { useLang, useT } from "../lib/i18n";
import { cls, itTitle, pct, timeAgo } from "../lib/fmt";
import { load } from "../lib/data";

export default function CommandPalette({ open, onClose, navItems, go }) {
  const t = useT();
  const { lang } = useLang();
  const [q, setQ] = useState("");
  const [scope, setScope] = useState("all");
  const [sel, setSel] = useState(0);
  const [data, setData] = useState({ stocks: [], news: [], papers: [] });
  const [ragLoading, setRagLoading] = useState(false);
  const [ragProgress, setRagProgress] = useState(0);
  const [ragError, setRagError] = useState("");
  const [ragHits, setRagHits] = useState([]);
  const inp = useRef(null);

  useEffect(() => {
    if (!open) return;
    setQ("");
    setSel(0);
    setRagHits([]);
    setRagError("");
    const timer = setTimeout(() => inp.current && inp.current.focus(), 30);
    Promise.all([load("stocks.json"), load("news/recent.json"), load("research.json")]).then(([s, n, r]) =>
      setData({
        stocks: (s && s.stocks) || [],
        news: Array.isArray(n) ? n : [],
        papers: (r && r.papers) || [],
      }),
    );
    const onEsc = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onEsc);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", onEsc);
    };
  }, [open, onClose]);

  const runRag = async () => {
    const query = q.trim();
    if (!query || ragLoading) return;
    setRagLoading(true);
    setRagError("");
    setRagProgress(0);
    try {
      // Lenjo učitavanje RAG modula i transformers.js tek na izričit zahtev.
      const { semanticSearch } = await import("../lib/semantic");
      const [newsHits, paperHits] = await Promise.all([
        semanticSearch(query, { kind: "news", k: 6, onProgress: (p) => setRagProgress(Math.round(p * 100)) }).catch(() => []),
        semanticSearch(query, { kind: "papers", k: 4 }).catch(() => []),
      ]);
      const combined = [
        ...newsHits.map(({ it, score }) => ({
          kind: "rag-news",
          label: itTitle(it, lang),
          sub: `${it.s || "Vest"} · ${timeAgo(it.p, lang)}`,
          badge: `${Math.round(Math.max(0, score) * 100)}%`,
          path: "/vesti?open=" + it.id,
        })),
        ...paperHits.map(({ it, score }) => ({
          kind: "rag-paper",
          label: it.t || it.title || "",
          sub: `${it.venue || "Studija"}${it.year ? " · " + it.year : ""}`,
          badge: `${Math.round(Math.max(0, score) * 100)}%`,
          path: "/istrazivanja",
        })),
      ];
      setRagHits(combined);
      if (!combined.length) {
        setRagError(lang === "en" ? "No semantic matches found." : "Nema rezultata po smislu za ovaj upit.");
      }
    } catch {
      setRagError(
        lang === "en"
          ? "Semantic search index is unavailable right now."
          : "Indeks za pretragu po smislu trenutno nije dostupan.",
      );
    } finally {
      setRagLoading(false);
    }
  };

  const res = useMemo(() => {
    const s = q.trim().toLowerCase();
    const pages = navItems
      .filter((item) => !s || item.label.toLowerCase().includes(s))
      .map((item) => ({ kind: "page", label: item.label, icon: item.icon, path: "/" + item.path }));
    if (!s) return pages;

    const st =
      scope === "all" || scope === "stocks"
        ? data.stocks
            .filter((x) =>
              `${x.name || ""} ${x.ticker || ""} ${x.xetra?.t || ""} ${x.isin || ""} ${x.sector || ""}`
                .toLowerCase()
                .includes(s),
            )
            .slice(0, scope === "stocks" ? 14 : 6)
            .map((x) => ({
              kind: "stock",
              label: x.name || x.ticker,
              sub: [x.ticker, x.xetra?.t && x.xetra.t !== x.ticker ? `XETRA ${x.xetra.t}` : "", x.isin || ""]
                .filter(Boolean)
                .join(" · "),
              path: "/akcije/" + encodeURIComponent(x.ticker),
              ch: x.r1d,
            }))
        : [];

    const nw =
      scope === "all" || scope === "news"
        ? data.news
            .filter((x) => `${x.t || ""} ${itTitle(x, lang)} ${x.tk || ""}`.toLowerCase().includes(s))
            .slice(0, scope === "news" ? 12 : 5)
            .map((x) => ({
              kind: "news",
              label: itTitle(x, lang),
              sub: `${x.s} · ${timeAgo(x.p, lang)}`,
              path: "/vesti?open=" + x.id,
            }))
        : [];

    const pp =
      scope === "all" || scope === "papers"
        ? data.papers
            .filter((x) => `${x.t || x.title || ""} ${x.venue || ""} ${x.authors || ""}`.toLowerCase().includes(s))
            .slice(0, scope === "papers" ? 12 : 4)
            .map((x) => ({
              kind: "paper",
              label: x.t || x.title || "",
              sub: `${x.venue || (lang === "en" ? "Research" : "Studija")}${x.year ? " · " + x.year : ""}`,
              path: "/istrazivanja",
            }))
        : [];

    const ragFiltered = ragHits.filter((r) =>
      scope === "all" ? true : scope === "news" ? r.kind === "rag-news" : scope === "papers" ? r.kind === "rag-paper" : false,
    );

    return [...st, ...nw, ...pp, ...ragFiltered, ...(scope === "all" ? pages.slice(0, 3) : [])];
  }, [q, scope, data, lang, navItems, ragHits]);

  const pick = (r) => {
    onClose();
    go(r.path);
  };

  const onKeyDown = (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSel((x) => Math.min(Math.max(0, res.length - 1), x + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSel((x) => Math.max(0, x - 1));
    } else if (e.key === "Enter" && res[sel]) {
      pick(res[sel]);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[85] flex items-start justify-center px-3 pt-[8vh]">
      <div className="modal-backdrop absolute inset-0 bg-black/60" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={lang === "en" ? "Quick search" : "Brza pretraga"}
        className="relative w-full max-w-2xl overflow-hidden rounded-2xl border border-ink-500 bg-ink-850"
      >
        <div className="flex items-center gap-3 border-b border-ink-600 px-4">
          <Search size={18} className="shrink-0 text-cream-400" />
          <input
            ref={inp}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setSel(0);
              setRagHits([]);
              setRagError("");
            }}
            onKeyDown={onKeyDown}
            placeholder={
              lang === "en"
                ? "Search tickers, ISIN, news, research papers..."
                : "Pretraži tikere, ISIN, vesti, studije..."
            }
            className="palette-input w-full py-3.5 text-base text-cream-50 placeholder:text-cream-500"
          />
          {q.trim().length >= 3 && (
            <button
              type="button"
              onClick={runRag}
              disabled={ragLoading}
              className="btn shrink-0 px-2.5 py-1.5 text-xs"
            >
              <Sparkles size={13} className="text-wine-400" />
              {ragLoading
                ? ragProgress > 0 && ragProgress < 100
                  ? `${ragProgress}%`
                  : lang === "en"
                    ? "Searching..."
                    : "Tražim..."
                : lang === "en"
                  ? "Semantic RAG"
                  : "Po smislu (RAG)"}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label={lang === "en" ? "Close search" : "Zatvori pretragu"}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-cream-400 hover:bg-ink-800 hover:text-cream-50"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex items-center gap-1.5 border-b border-ink-600 px-4 py-2">
          {[
            ["all", lang === "en" ? "All" : "Sve"],
            ["stocks", lang === "en" ? "Stocks & ETFs" : "Akcije i ETF"],
            ["news", lang === "en" ? "News" : "Vesti"],
            ["papers", lang === "en" ? "Papers" : "Radovi"],
          ].map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => {
                setScope(k);
                setSel(0);
              }}
              className={cls(
                "rounded-lg px-2.5 py-1 text-xs font-medium transition-colors",
                scope === k ? "bg-wine-600 text-white" : "text-cream-400 hover:bg-ink-800 hover:text-cream-100",
              )}
            >
              {lbl}
            </button>
          ))}
        </div>

        {ragError && (
          <div className="border-b border-ink-600 bg-ink-800 px-4 py-2 text-xs text-cream-300">{ragError}</div>
        )}

        <div className="max-h-[62vh] overflow-y-auto p-2">
          {res.map((r, i) => {
            const Icon =
              r.icon ||
              (r.kind === "stock"
                ? TrendingUp
                : r.kind === "paper" || r.kind === "rag-paper"
                  ? FlaskConical
                  : Newspaper);
            return (
              <button
                key={`${r.kind}-${r.path}-${i}`}
                type="button"
                onMouseEnter={() => setSel(i)}
                onClick={() => pick(r)}
                className={cls(
                  "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors",
                  i === sel ? "bg-wine-900/60" : "hover:bg-ink-800",
                )}
              >
                <span
                  className={cls(
                    "grid h-8 w-8 shrink-0 place-items-center rounded-lg",
                    i === sel ? "bg-wine-600 text-white" : "bg-ink-800 text-cream-300",
                  )}
                >
                  <Icon size={16} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-cream-100">{r.label}</span>
                  {r.sub && <span className="block truncate text-xs text-cream-400">{r.sub}</span>}
                </span>
                {r.badge && (
                  <span className="rounded-md border border-wine-500/35 bg-wine-900/50 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-wine-400">
                    RAG {r.badge}
                  </span>
                )}
                {r.ch !== undefined && r.ch !== null && (
                  <span className={cls("font-mono text-xs font-medium", r.ch >= 0 ? "text-up" : "text-down")}>
                    {pct(r.ch, 2, lang)}
                  </span>
                )}
                {i === sel && <CornerDownLeft size={14} className="shrink-0 text-cream-400" />}
              </button>
            );
          })}
          {!res.length && (
            <div className="px-4 py-8 text-center text-sm text-cream-400">
              {t("nothing")}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
