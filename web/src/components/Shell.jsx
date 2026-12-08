import { Suspense, createContext, lazy, useContext, useEffect, useState } from "react";
import {
  Activity,
  Archive,
  Briefcase,
  CalendarRange,
  FlaskConical,
  Home,
  LineChart,
  Monitor,
  Moon,
  Newspaper,
  Search,
  Settings,
  Sun,
  TrendingUp,
} from "lucide-react";
import { useLang, useT } from "../lib/i18n";
import { cls, num, timeAgo } from "../lib/fmt";
import { getMeta } from "../lib/data";
import { MARKET_BY_NAME } from "../lib/markets";
import { useTheme } from "../lib/theme";
import { BackToTop, ProvenanceBadge, Segmented } from "./ui";

const CommandPalette = lazy(() => import("./CommandPalette"));

export const RouteCtx = createContext(null);
export const useRoute = () => useContext(RouteCtx);

// Sedam jasnih celina aplikacije.
export const GROUPS = [
  { key: "today", label: ["Danas", "Today"], icon: Home, pages: [["", ["Danas", "Today"], Home]] },
  {
    key: "markets",
    label: ["Tržišta", "Markets"],
    icon: LineChart,
    pages: [
      ["trzista", ["Pregled tržišta", "Market overview"], LineChart, ["Indeksi, valute, zlato i prinosi", "Indices, FX, gold and yields"]],
      ["vesti", ["Vesti", "News"], Newspaper, ["Najvažnije vesti po rubrikama", "Top stories by section"]],
      ["pregled", ["Pregled perioda", "Period review"], CalendarRange, ["Šta se desilo za dan, nedelju ili mesec", "What happened over a day, week or month"]],
      ["indikatori", ["Pokazatelji", "Metrics"], Activity, ["Šta znači svaki pokazatelj i kako se koristi", "What each metric means and how it is used"]],
    ],
  },
  { key: "portfolio", label: ["Portfolio", "Portfolio"], icon: Briefcase, pages: [["portfolio", ["Portfolio", "Portfolio"], Briefcase]] },
  { key: "stocks", label: ["Akcije i ETF", "Stocks & ETFs"], icon: TrendingUp, pages: [["akcije", ["Akcije i ETF", "Stocks & ETFs"], TrendingUp]] },
  { key: "research", label: ["Istraživanja", "Research"], icon: FlaskConical, pages: [["istrazivanja", ["Istraživanja", "Research"], FlaskConical]] },
  { key: "archive", label: ["Arhiva", "Archive"], icon: Archive, pages: [["arhiva", ["Arhiva", "Archive"], Archive]] },
  { key: "settings", label: ["Podešavanja", "Settings"], icon: Settings, pages: [["podesavanja", ["Podešavanja", "Settings"], Settings]] },
];

export const NAV = [
  ["", "home", Home],
  ["trzista", "markets", LineChart],
  ["portfolio", "portfolio", Briefcase],
  ["akcije", "stocks", TrendingUp],
  ["istrazivanja", "research", FlaskConical],
  ["arhiva", "archive", Archive],
  ["podesavanja", "settings", Settings],
];

export const groupOf = (page) => GROUPS.find((g) => g.pages.some(([p]) => p === page)) || GROUPS[0];

function SubNav({ group, cur, go, lang }) {
  if (!group || group.pages.length < 2) return null;
  const L = (x) => (lang === "en" ? x[1] : x[0]);
  const page = group.pages.find(([p]) => p === cur);
  return (
    <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-2">
      <Segmented
        size="sm"
        value={cur}
        onChange={(p) => go("/" + p)}
        options={group.pages.map(([p, l, I]) => [p, L(l), <I key="i" size={14} />])}
      />
      {page && page[3] && <span className="text-xs text-cream-400">{L(page[3])}</span>}
    </div>
  );
}

function Logo({ small }) {
  return (
    <div className="flex items-center gap-2.5">
      <img
        src="icons/favicon.png"
        alt=""
        width={small ? 30 : 34}
        height={small ? 30 : 34}
        className={cls("rounded-lg", small ? "h-[30px] w-[30px]" : "h-[34px] w-[34px]")}
      />
      <span className={cls("font-display font-semibold tracking-tight", small ? "text-lg" : "text-[1.35rem]")}>
        <span className="text-cream-50">Fin</span>
        <span className="text-wine-400">News</span>
      </span>
    </div>
  );
}

export function LangSwitch() {
  const { lang, setLang } = useLang();
  return (
    <div className="inline-flex rounded-lg border border-ink-600 bg-ink-800 p-0.5 text-xs font-semibold">
      {["sr", "en"].map((l) => (
        <button
          key={l}
          type="button"
          onClick={() => setLang(l)}
          aria-pressed={lang === l}
          className={cls(
            "rounded-md px-2.5 py-1 transition-colors",
            lang === l ? "bg-wine-600 text-white" : "text-cream-400 hover:text-cream-50",
          )}
        >
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );
}

export function ThemeSwitch({ compact = false }) {
  const { pref, resolved, setTheme } = useTheme();
  const { lang } = useLang();
  if (compact) {
    const next = resolved === "dark" ? "light" : "dark";
    return (
      <button
        type="button"
        onClick={() => setTheme(next)}
        aria-label={
          resolved === "dark"
            ? lang === "en"
              ? "Switch to light theme"
              : "Prebaci na svetlu temu"
            : lang === "en"
              ? "Switch to dark theme"
              : "Prebaci na tamnu temu"
        }
        title={resolved === "dark" ? (lang === "en" ? "Light theme" : "Svetla tema") : lang === "en" ? "Dark theme" : "Tamna tema"}
        className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-ink-600 bg-ink-850 text-cream-200 transition hover:border-wine-500 hover:text-cream-50"
      >
        {resolved === "dark" ? <Sun size={16} /> : <Moon size={16} />}
      </button>
    );
  }
  const opts = [
    ["system", lang === "en" ? "System" : "Sistemska", <Monitor key="s" size={14} />],
    ["light", lang === "en" ? "Light" : "Svetla", <Sun key="l" size={14} />],
    ["dark", lang === "en" ? "Dark" : "Tamna", <Moon key="d" size={14} />],
  ];
  return <Segmented size="sm" value={pref} onChange={setTheme} options={opts} />;
}

function Ticker() {
  const meta = getMeta();
  const { lang } = useLang();
  const { go } = useRoute();
  const items = (meta && meta.markets) || [];
  if (!items.length) return null;
  const nameEn = { "Zlato $": "Gold $", "US 10g %": "US 10y %" };
  const open = (m) => {
    const tk = m.t || MARKET_BY_NAME[m.n];
    if (tk) go("/akcije/" + encodeURIComponent(tk));
  };
  return (
    <div className="no-scrollbar flex items-center overflow-x-auto rounded-xl border border-ink-600 bg-ink-850">
      {items.map((m, i) => (
        <button
          type="button"
          key={i}
          onClick={() => open(m)}
          title={
            [
              lang === "en" ? "Open chart" : "Otvori grafikon",
              m.source ? m.source : "",
              m.updated_at ? m.updated_at : "",
              m.stale ? (lang === "en" ? "Stale" : "Kasni") : "",
            ]
              .filter(Boolean)
              .join(" · ")
          }
          className="ticker-item flex shrink-0 items-baseline gap-2 border-r border-ink-600 px-4 py-2 text-left last:border-r-0"
        >
          <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-cream-400">
            {lang === "en" ? nameEn[m.n] || m.n : m.n}
          </span>
          <b className="font-mono text-sm font-semibold text-cream-50">{num(m.v, m.dec, lang)}</b>
          <span className={cls("font-mono text-xs font-medium", m.ch >= 0 ? "text-up" : "text-down")}>
            {m.ch >= 0 ? "▲" : "▼"} {num(Math.abs(m.ch) * 100, 2, lang)}%
          </span>
          {m.stale && (
            <span className="rounded bg-wine-900/70 px-1 py-0.5 text-[9px] font-semibold uppercase text-wine-400">
              {lang === "en" ? "Stale" : "Kasni"}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

const MOBILE_TABS = GROUPS.slice(0, 5);

export default function Shell({ children }) {
  const t = useT();
  const { lang } = useLang();
  const { route, go } = useRoute();
  const [pal, setPal] = useState(false);
  const meta = getMeta();

  useEffect(() => {
    const k = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPal((x) => !x);
      }
      if (e.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName || "")) {
        e.preventDefault();
        setPal(true);
      }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);

  const cur = route.page;
  const curGroup = groupOf(cur);
  const navItems = GROUPS.map((g) => ({
    label: lang === "en" ? g.label[1] : g.label[0],
    icon: g.icon,
    path: g.pages[0][0],
  }));

  const anyStale = meta?.datasets && Object.values(meta.datasets).some((d) => d && d.stale);

  return (
    <div className="min-h-screen">
      <BackToTop />

      {/* Bočni meni - računar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[240px] flex-col border-r border-ink-600 bg-ink-900 px-3.5 py-5 lg:flex">
        <button type="button" onClick={() => go("/")} className="mb-6 px-2 text-left">
          <Logo />
        </button>

        <button
          type="button"
          onClick={() => setPal(true)}
          className="mb-4 flex items-center gap-2 rounded-xl border border-ink-600 bg-ink-850 px-3 py-2 text-sm text-cream-400 transition hover:border-wine-500 hover:text-cream-50"
        >
          <Search size={15} />
          <span className="flex-1 text-left">{t("search")}</span>
          <kbd className="rounded border border-ink-500 px-1.5 py-0.5 font-mono text-[10px]">⌘K</kbd>
        </button>

        <nav aria-label={lang === "en" ? "Main navigation" : "Glavna navigacija"} className="flex flex-col gap-0.5">
          {GROUPS.map((g) => {
            const on = curGroup && curGroup.key === g.key;
            const Icon = g.icon;
            return (
              <div key={g.key}>
                <button
                  type="button"
                  onClick={() => go("/" + g.pages[0][0])}
                  aria-current={on ? "page" : undefined}
                  className={cls(
                    "flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors",
                    on
                      ? "bg-wine-900/70 text-wine-400"
                      : "text-cream-300 hover:bg-ink-800 hover:text-cream-50",
                  )}
                >
                  <Icon size={17} className="shrink-0" />
                  <span>{lang === "en" ? g.label[1] : g.label[0]}</span>
                </button>
                {on && g.pages.length > 1 && (
                  <div className="ml-5 mt-1 flex flex-col gap-0.5 border-l border-ink-600 pl-3">
                    {g.pages.map(([p, l]) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => go("/" + p)}
                        className={cls(
                          "rounded-lg px-2.5 py-1.5 text-left text-[13px] transition-colors",
                          cur === p
                            ? "font-semibold text-cream-50"
                            : "text-cream-400 hover:bg-ink-800 hover:text-cream-100",
                        )}
                      >
                        {lang === "en" ? l[1] : l[0]}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        <div className="mt-auto space-y-3 border-t border-ink-600 pt-4">
          <div className="flex items-center justify-between gap-2">
            <LangSwitch />
            <ThemeSwitch compact />
          </div>
          {meta && (
            <div className="space-y-1 text-[11px] text-cream-400">
              <div>
                {t("updated")} {timeAgo(meta.generated, lang)}
              </div>
              {anyStale && (
                <ProvenanceBadge
                  compact
                  stale
                  source={lang === "en" ? "Some sources delayed" : "Deo izvora kasni"}
                />
              )}
            </div>
          )}
        </div>
      </aside>

      {/* Gornja traka - telefon i tablet */}
      <header className="mobile-top sticky top-0 z-[60] flex items-center justify-between px-3.5 pb-2.5 pt-[calc(env(safe-area-inset-top)+12px)] lg:hidden">
        <button type="button" onClick={() => go("/")}>
          <Logo small />
        </button>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPal(true)}
            aria-label={t("search")}
            className="grid h-9 w-9 place-items-center rounded-lg border border-ink-600 bg-ink-850 text-cream-200"
          >
            <Search size={16} />
          </button>
          <ThemeSwitch compact />
          <LangSwitch />
          <button
            type="button"
            onClick={() => go("/arhiva")}
            aria-label={lang === "en" ? "Archive" : "Arhiva"}
            className={cls(
              "grid h-9 w-9 place-items-center rounded-lg border",
              cur === "arhiva"
                ? "border-wine-500 bg-wine-900/70 text-wine-400"
                : "border-ink-600 bg-ink-850 text-cream-200",
            )}
          >
            <Archive size={16} />
          </button>
          <button
            type="button"
            onClick={() => go("/podesavanja")}
            aria-label={lang === "en" ? "Settings" : "Podešavanja"}
            className={cls(
              "grid h-9 w-9 place-items-center rounded-lg border",
              cur === "podesavanja"
                ? "border-wine-500 bg-wine-900/70 text-wine-400"
                : "border-ink-600 bg-ink-850 text-cream-200",
            )}
          >
            <Settings size={16} />
          </button>
        </div>
      </header>

      <main className="lg:pl-[240px]">
        <div className="mx-auto max-w-6xl px-3.5 pb-24 pt-3 sm:px-5 md:px-8 md:pb-28 md:pt-6 lg:pb-14">
          <div className="mb-5 min-h-[40px]">
            <Ticker />
          </div>
          <SubNav group={curGroup} cur={cur} go={go} lang={lang} />
          <div>{children}</div>
        </div>
      </main>

      {/* Donja traka - telefon */}
      <nav
        aria-label={lang === "en" ? "Mobile navigation" : "Mobilna navigacija"}
        className="fixed inset-x-0 bottom-0 z-50 border-t border-ink-600 bg-ink-900 pb-[max(6px,env(safe-area-inset-bottom))] lg:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-5 px-1">
          {MOBILE_TABS.map((g) => {
            const on = curGroup && curGroup.key === g.key;
            const Icon = g.icon;
            return (
              <button
                key={g.key}
                type="button"
                onClick={() => go("/" + g.pages[0][0])}
                aria-current={on ? "page" : undefined}
                className="relative flex flex-col items-center gap-1 pb-1 pt-2"
              >
                {on && <span className="absolute top-0 h-[2px] w-8 rounded-full bg-wine-600" />}
                <Icon size={20} className={on ? "text-wine-400" : "text-cream-400"} />
                <span
                  className={cls(
                    "whitespace-nowrap text-[10px] font-semibold",
                    on ? "text-cream-50" : "text-cream-400",
                  )}
                >
                  {lang === "en" ? g.label[1] : g.label[0]}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {pal && (
        <Suspense fallback={null}>
          <CommandPalette open={pal} onClose={() => setPal(false)} navItems={navItems} go={go} />
        </Suspense>
      )}
    </div>
  );
}

export function PageHead({ title, sub, right }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="font-display text-[1.9rem] font-semibold leading-[1.08] tracking-tight text-cream-50 md:text-[2.5rem]">
          {title}
        </h1>
        {sub && <p className="mt-1.5 max-w-2xl text-[15px] leading-relaxed text-cream-300">{sub}</p>}
      </div>
      {right}
    </div>
  );
}
