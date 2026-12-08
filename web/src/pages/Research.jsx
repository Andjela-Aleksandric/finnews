import { useMemo, useRef, useState } from "react";
import { BookMarked, Download, ExternalLink, FlaskConical, GraduationCap, Search, Sparkles, StickyNote } from "lucide-react";
import { countOf, useLang, useT } from "../lib/i18n";
import { cls } from "../lib/fmt";
import { useData } from "../lib/data";
import { usePortfolio } from "../lib/usePortfolio";
import {
  RESEARCH_FOCUS_FILTERS,
  getPaperNote,
  isProfileUnlocked,
  matchesFocusFilter,
  paperToBibtex,
  paperToRis,
  papersToBibtex,
  papersToRis,
  setPaperNote,
} from "../lib/researchTools";
import { PageHead, useRoute } from "../components/Shell";
import { Card, Chip, Empty, ProvenanceBadge, Segmented, Skeleton, Tabs, TabPanel, toast } from "../components/ui";
import { AiDigest, FindingCard, FindingText, findingsIn } from "../components/Summary";

function downloadText(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function PaperRow({ p, i, unlocked = false, note = null, onSaveNote }) {
  const { lang } = useLang();
  const [open, setOpen] = useState(false);
  const [editingNote, setEditingNote] = useState(false);
  const [draft, setDraft] = useState(note?.text || "");
  const finding = p.f && (p.f[lang] || p.f.sr || p.f.en);
  const title = (lang === "sr" && p.ts) || p.t;
  const titleOriginal = p.ts && p.t && p.ts !== p.t ? p.t : "";

  const toggleNoteEditor = () => {
    setDraft(note?.text || "");
    setEditingNote((x) => !x);
  };

  const handleSaveNote = async () => {
    if (!onSaveNote) return;
    await onSaveNote(p.id, draft);
    setEditingNote(false);
    toast(
      draft.trim()
        ? (lang === "en" ? "Private note saved to session" : "Privatna beleška sačuvana u sesiji")
        : (lang === "en" ? "Private note removed" : "Privatna beleška uklonjena"),
    );
  };

  const exportOne = (fmt) => {
    const safeId = String(p.id || "paper").replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 40);
    if (fmt === "bib") {
      downloadText(`${safeId}.bib`, paperToBibtex(p, unlocked ? note : null), "application/x-bibtex;charset=utf-8");
    } else {
      downloadText(`${safeId}.ris`, paperToRis(p, unlocked ? note : null), "application/x-research-info-systems;charset=utf-8");
    }
    toast(lang === "en" ? `Exported .${fmt} for Zotero` : `Izvezen .${fmt} za Zotero`);
  };

  return (
    <Card delay={Math.min(i, 8) * 0.03} hover={false} className="research-entry flex h-full min-w-0 max-w-full flex-col overflow-hidden p-4 md:p-5">
      <button
        type="button"
        onClick={() => setOpen((x) => !x)}
        aria-expanded={open}
        className="flex w-full flex-1 flex-col rounded-xl text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold-500"
      >
        <div className="research-meta flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-cream-400">
          <span className="font-semibold text-gold-300">{p.v || (lang === "en" ? "Research paper" : "Naučni rad")}</span>
          <span>· {p.y}</span>
          {p.c ? <span>· {countOf(p.c, "citations", lang)}</span> : null}
          {unlocked && note?.text && (
            <span className="inline-flex items-center gap-1 rounded-full bg-wine-500/15 px-2 py-0.5 text-[11px] font-medium text-wine-300">
              <StickyNote size={11} />
              {lang === "en" ? "Note" : "Beleška"}
            </span>
          )}
        </div>
        <h3 title={title} className={cls("mt-2 min-w-0 break-words font-display text-lg font-semibold leading-snug text-cream-50 [overflow-wrap:anywhere] md:text-xl", !open && "line-clamp-3")}>
          {title}
        </h3>
        {titleOriginal && (
          <p className={cls("mt-1 break-words text-sm text-cream-400 [overflow-wrap:anywhere]", !open && "line-clamp-2")}>
            {titleOriginal}
          </p>
        )}
        {p.a && <p className="mt-1 truncate text-sm text-cream-400">{p.a}</p>}
        {!open ? (
          <div className="mt-4 flex flex-1 flex-col rounded-xl border border-white/15 bg-white/[0.04] p-3.5">
            {finding ? (
              <FindingText clamp text={finding} className="text-[15px] leading-relaxed text-cream-100" />
            ) : (
              <p className="text-[15px] leading-relaxed text-cream-300">
                {lang === "en" ? "Turn over for the available abstract and study details." : "Okreni karticu za dostupan apstrakt i detalje rada."}
              </p>
            )}
            <div className="flex-1" />
            <div className="flip-hint mt-4">{lang === "en" ? "Abstract and details ↻" : "Apstrakt i detalji ↻"}</div>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {finding && (
              <div className="rounded-xl border border-gold-500/25 bg-gold-500/5 p-3.5">
                <div className="stat-label">{lang === "en" ? "Finding and conclusion synthesis" : "Sinteza nalaza i zaključka"}</div>
                <FindingText text={finding} className="mt-1.5 text-[15px] leading-relaxed text-cream-100" />
              </div>
            )}
            {p.ab && (
              <div className="rounded-xl border border-ink-600 bg-ink-900/60 p-3.5">
                <div className="stat-label">{lang === "en" ? "Abstract" : "Apstrakt"}</div>
                <p className="mt-1.5 max-h-52 overflow-y-auto whitespace-pre-line text-sm leading-relaxed text-cream-300">{p.ab}</p>
              </div>
            )}
            <div className="flip-hint">{lang === "en" ? "Turn back to the study title ↻" : "Vrati karticu na naziv studije ↻"}</div>
          </div>
        )}
      </button>

      {unlocked && note?.text && !editingNote && (
        <div className="mt-3 rounded-xl border border-wine-500/25 bg-wine-500/5 px-3 py-2 text-xs text-cream-200">
          <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-wine-300">
            <span className="inline-flex items-center gap-1"><StickyNote size={12} /> {lang === "en" ? "Private note" : "Privatna beleška"}</span>
            {note.updatedAt && <span className="font-mono text-[10px] text-cream-500">{note.updatedAt.slice(0, 10)}</span>}
          </div>
          <p className="mt-1 whitespace-pre-line leading-relaxed text-cream-100">{note.text}</p>
        </div>
      )}

      {unlocked && editingNote && (
        <div className="mt-3 space-y-2 rounded-xl border border-ink-600 bg-ink-900/60 p-3">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={3}
            placeholder={lang === "en" ? "Write a private note (stored only in encrypted profile)..." : "Upiši privatnu belešku (čuva se isključivo u šifrovanom profilu)..."}
            className="field w-full resize-y text-xs"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-cream-500">
              {lang === "en" ? "Save changes in Portfolio to sync to encrypted cloud." : "Sačuvaj izmene u Portfoliju za sinhronizaciju."}
            </span>
            <div className="flex items-center gap-1.5">
              <button type="button" onClick={() => setEditingNote(false)} className="btn-ghost px-2.5 py-1 text-xs">
                {lang === "en" ? "Cancel" : "Otkaži"}
              </button>
              <button type="button" onClick={handleSaveNote} className="btn-primary px-3 py-1 text-xs">
                {lang === "en" ? "Save note" : "Sačuvaj"}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-ink-600 pt-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {p.u && (
            <a
              href={p.u}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-cream-200 transition hover:bg-ink-700 hover:text-cream-50"
            >
              <ExternalLink size={14} />
              {lang === "en" ? "Full paper" : "Ceo rad"}
            </a>
          )}
          <button
            type="button"
            onClick={() => exportOne("bib")}
            className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-ink-600 px-2.5 text-xs font-medium text-cream-300 transition hover:border-ink-400 hover:text-cream-50"
            title="Zotero BibTeX (.bib)"
          >
            <Download size={12} />
            .bib
          </button>
          <button
            type="button"
            onClick={() => exportOne("ris")}
            className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-ink-600 px-2.5 text-xs font-medium text-cream-300 transition hover:border-ink-400 hover:text-cream-50"
            title="Zotero RIS (.ris)"
          >
            <Download size={12} />
            .ris
          </button>
          {unlocked && (
            <button
              type="button"
              onClick={toggleNoteEditor}
              className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-ink-600 px-2.5 text-xs font-medium text-cream-300 transition hover:border-wine-500/60 hover:text-cream-50"
            >
              <StickyNote size={12} />
              {note?.text ? (lang === "en" ? "Edit note" : "Izmeni belešku") : (lang === "en" ? "Add note" : "Beleška")}
            </button>
          )}
        </div>
        <span className="text-[11px] text-cream-500">
          {lang === "en" ? "Synthesis uses abstract & conclusion." : "Sinteza koristi apstrakt i zaključak."}
        </span>
      </div>
    </Card>
  );
}

const PERIOD_MONTHS = [1, 3, 6, 12, 24];
const R_PERIODS = [7, 30, 60, 180];

function firstSentence(f) {
  const res = String(f || "").split(/\n\n/)[0].trim();
  const m = res.match(/^(.{40,260}?[.!?])(\s|$)/);
  return (m ? m[1] : res.slice(0, 240)).replace(/^\p{Ll}/u, (c) => c.toUpperCase());
}

function researchDigest(r, days, finds, filtered) {
  const base = r.digests && r.digests[String(days)];
  if (!filtered && base) return base;
  if (!finds.length) return null;
  const keep = new Set(finds.map((p) => p.id));
  const ids = [], en = [], sr = [];
  if (base) {
    base.en.forEach((pt, i) => {
      const refs = [...pt.matchAll(/\[(\d+)\]/g)].map((m) => +m[1]).filter((n) => keep.has(base.ids[n - 1]));
      if (!refs.length) return;
      const nums = refs.map((n) => { const id = base.ids[n - 1]; let k = ids.indexOf(id); if (k < 0) { ids.push(id); k = ids.length - 1; } return `[${k + 1}]`; }).join("");
      const strip = (x) => String(x || "").replace(/\s*\[\d+\]/g, "").trim();
      en.push(`${strip(pt)} ${nums}`); sr.push(`${strip((base.sr || base.en)[i])} ${nums}`);
    });
  }
  for (const p of finds) {
    if (en.length >= 4) break;
    if (ids.includes(p.id)) continue;
    ids.push(p.id);
    const n = `[${ids.length}]`;
    en.push(`${firstSentence(p.f.en || p.f.sr)} ${n}`); sr.push(`${firstSentence(p.f.sr || p.f.en)} ${n}`);
  }
  return en.length ? { ids, en, sr } : null;
}

const studWord = (n) => { const d = n % 10, h = n % 100; return d >= 2 && d <= 4 && (h < 12 || h > 14) ? "studije" : "studija"; };
function monthsAgo(m) {
  const d = new Date();
  d.setMonth(d.getMonth() - m);
  return d.toISOString().slice(0, 10);
}
function monthLabel(m, lang) {
  if (lang === "en") return m === 12 ? "year" : m === 24 ? "2 years" : `${m} month${m === 1 ? "" : "s"}`;
  return m === 1 ? "mesec dana" : m === 12 ? "godinu dana" : m === 24 ? "dve godine" : `${m} meseca`.replace("6 meseca", "6 meseci");
}
const fmtN = (n, lang) => new Intl.NumberFormat(lang === "en" ? "en-US" : "sr-Latn-RS").format(n);

function TopicPopularity({ r, lang, months, setMonths, topic, onPick }) {
  const [hov, setHov] = useState(null);
  const cut = monthsAgo(months);
  const rows = r.topics.map((tp) => {
    const n = tp.n && tp.n[String(months)];
    const local = r.papers.filter((p) => (p.tp || []).includes(tp.q) && (p.y || "") >= cut).length;
    return { tp, count: n ? n[0] : local, prev: n ? n[1] : null, local, src: n ? "oa" : "local" };
  }).sort((a, b) => b.count - a.count);
  const max = Math.max(1, ...rows.map((x) => x.count));
  const total = rows.reduce((a, x) => a + x.count, 0) || 1;
  const fromOA = rows.some((x) => x.src === "oa");
  const L = (a, b) => (lang === "en" ? b : a);
  return (
    <section className="topic-pop mb-6">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-lg font-semibold text-cream-50">{L("Popularnost tema", "Topic popularity")}</h3>
          <p className="mt-0.5 text-xs text-cream-400">{fromOA
            ? L(`Broj objavljenih radova u OpenAlex bazi za poslednjih ${monthLabel(months, "sr")}, uz promenu u odnosu na prethodni period iste dužine. Klikni na temu da vidiš njene studije.`, `Papers published in OpenAlex over the last ${monthLabel(months, "en")}, with the change vs the previous period of the same length. Click a topic to see its studies.`)
            : L("Broj pronađenih radova po temi. Klikni na temu da vidiš njene studije.", "Papers found per topic. Click a topic to see its studies.")}</p>
        </div>
        <Segmented
          size="sm"
          value={months}
          onChange={(v) => setMonths(Number(v))}
          options={PERIOD_MONTHS.map((m) => [m, lang === "en" ? (m >= 12 ? `${m / 12}y` : `${m}m`) : (m >= 12 ? `${m / 12} god.` : `${m} mes.`)])}
        />
      </div>
      <div className="space-y-1" onMouseLeave={() => setHov(null)}>
        {rows.map((row, i) => {
          const on = topic === row.tp.q, h = hov === row.tp.q;
          const ch = row.prev ? row.count / row.prev - 1 : null;
          return (
            <button
              type="button"
              key={row.tp.q}
              onPointerEnter={(e) => e.pointerType === "mouse" && setHov(row.tp.q)}
              onFocus={() => setHov(row.tp.q)}
              onClick={() => onPick(row.tp.q)}
              aria-pressed={on}
              className={cls("topic-row grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 text-left transition-colors sm:grid-cols-[minmax(220px,360px)_minmax(0,1fr)_auto]", on && "is-sel", h && "is-hov")}
            >
              <span className="flex min-w-0 items-center gap-2">
                <span className="w-5 shrink-0 text-right font-mono text-[11px] tabular-nums text-cream-500">{i + 1}</span>
                <span className="text-sm font-medium leading-snug text-cream-100">{lang === "en" ? row.tp.en : row.tp.sr}</span>
              </span>
              <span className="topic-bar col-span-2 sm:col-span-1">
                <i style={{ width: `${(row.count / max) * 100}%`, transition: "width 240ms ease" }} />
              </span>
              <span className="flex min-w-[118px] items-center justify-end gap-2 text-right tabular-nums">
                <span className="font-mono text-sm font-semibold text-cream-50">{fmtN(row.count, lang)}</span>
                {ch !== null && Number.isFinite(ch) && (
                  <span className={cls("font-mono text-[11px]", ch >= 0 ? "text-up" : "text-down")}>
                    {ch >= 0 ? "▲" : "▼"}{Math.abs(Math.round(ch * 100))}%
                  </span>
                )}
              </span>
              {(h || on) && (
                <span className="col-span-2 overflow-hidden text-xs text-cream-400 sm:col-span-3 sm:pl-7">
                  {L(`${Math.round(row.count / total * 100)}% svih radova u ovim temama`, `${Math.round(row.count / total * 100)}% of all papers across these topics`)}
                  {row.prev !== null ? L(` · prethodni period: ${fmtN(row.prev, "sr")}`, ` · previous period: ${fmtN(row.prev, "en")}`) : ""}
                  {L(` · u FinNews-u: ${row.local} izdvojenih studija`, ` · in FinNews: ${row.local} selected studies`)}
                  <b className="ml-2 font-medium text-wine-300">{on ? L("prikazane ispod ↓", "shown below ↓") : L("klikni za studije →", "click for studies →")}</b>
                </span>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}

export default function ResearchPage() {
  const { lang } = useLang();
  const t = useT();
  const { route, setQuery } = useRoute();
  const { state, save } = usePortfolio();
  const unlocked = isProfileUnlocked(state);
  const notesMap = state?.researchNotes || {};
  const notesCount = Object.keys(notesMap).length;

  const tab = route.q.tab || "find";
  const days = (() => {
    const v = +(route.q.p || 30);
    return R_PERIODS.includes(v) ? v : R_PERIODS.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
  })();
  const [topic, setTopic] = useState(null);
  const [focus, setFocus] = useState(null);
  const [onlyNoted, setOnlyNoted] = useState(false);
  const [topicMonths, setTopicMonths] = useState(6);
  const [q, setQ] = useState("");
  const listRef = useRef(null);
  const { data: [r] } = useData(["research.json"]);
  const [more, setMore] = useState(24);

  const handleSaveNote = async (paperId, text) => {
    if (!state) return;
    const nextNotes = setPaperNote(state.researchNotes, paperId, text);
    await save({ ...state, researchNotes: nextNotes });
  };

  const allFinds = useMemo(() => {
    const base = findingsIn(r, days, 100000, topic, q);
    return base.filter((p) => matchesFocusFilter(p, focus) && (!onlyNoted || !unlocked || Boolean(notesMap[p.id])));
  }, [r, days, topic, q, focus, onlyNoted, unlocked, notesMap]);
  const finds = allFinds.slice(0, more);

  const papers = useMemo(() => {
    if (!r) return [];
    const s = q.trim().toLowerCase();
    const cut = tab === "phd" ? monthsAgo(topicMonths) : "";
    return r.papers
      .filter((p) => (
        (!topic || (p.tp || []).includes(topic))
        && matchesFocusFilter(p, focus)
        && (!onlyNoted || !unlocked || Boolean(notesMap[p.id]))
        && (!cut || (p.y || "") >= cut)
        && (!s || (p.t + " " + (p.ts || "") + " " + (p.v || "") + " " + (p.ab || "")).toLowerCase().includes(s))
      ))
      .sort((a, b) => (tab === "phd" ? b.ps - a.ps : (b.y || "").localeCompare(a.y || "")))
      .slice(0, 60);
  }, [r, q, topic, focus, onlyNoted, unlocked, notesMap, tab, topicMonths]);

  const exportList = tab === "find" ? allFinds : papers;
  const exportBatch = (fmt) => {
    if (!exportList.length) return;
    const tag = focus || "research";
    if (fmt === "bib") {
      downloadText(`finnews-${tag}.bib`, papersToBibtex(exportList, unlocked ? notesMap : null), "application/x-bibtex;charset=utf-8");
    } else {
      downloadText(`finnews-${tag}.ris`, papersToRis(exportList, unlocked ? notesMap : null), "application/x-research-info-systems;charset=utf-8");
    }
    toast(
      lang === "en"
        ? `Exported ${exportList.length} papers as .${fmt}`
        : `Izvezeno ${exportList.length} radova u .${fmt}`,
    );
  };

  return (
    <div>
      <PageHead
        title={t("research")}
        sub={lang === "en"
          ? "What the studies actually found - each one's key result in a sentence or two - plus the newest papers, the classics and PhD ideas."
          : "Šta su studije zaista pokazale - ključni rezultat svake u rečenici-dve - uz najnovije radove, klasike i ideje za doktorat."}
        right={<ProvenanceBadge provenance={r?.provenance} />}
      />
      <Tabs
        value={tab}
        onChange={(v) => setQuery({ tab: v })}
        options={[
          ["find", t("keyFindings"), <Sparkles size={15} key="a" />],
          ["papers", t("papers"), <FlaskConical size={15} key="b" />],
          ["phd", t("phd"), <GraduationCap size={15} key="c" />],
          ["classics", t("classics"), <BookMarked size={15} key="d" />],
        ]}
      />
      <TabPanel k={tab}>
        {!r ? (
          <Skeleton className="h-96" />
        ) : tab === "classics" ? (
          <div className="grid gap-4 md:grid-cols-2">
            {r.classics.map((c, i) => (
              <Card key={c.title} delay={Math.min(i, 8) * 0.03} className="p-5">
                <div className="flex items-baseline gap-3">
                  <span className="font-display text-3xl font-bold italic text-gold-500">{c.year}</span>
                  <span className="text-xs text-cream-400">{c.authors} · {c.venue}</span>
                </div>
                <div className="mt-2 font-display text-lg font-semibold text-cream-50">{c.title}</div>
                <p className="mt-1.5 text-sm text-cream-300">{lang === "en" ? c.en : c.sr}</p>
              </Card>
            ))}
          </div>
        ) : (
          <>
            {tab === "phd" && (
              <TopicPopularity
                r={r}
                lang={lang}
                months={topicMonths}
                setMonths={setTopicMonths}
                topic={topic}
                onPick={(q2) => {
                  setTopic((x) => (x === q2 ? null : q2));
                  setTimeout(() => listRef.current && listRef.current.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
                }}
              />
            )}

            <div className="mb-3 flex flex-wrap items-center gap-2">
              {tab === "find" && (
                <Segmented size="sm" value={days} onChange={(v) => setQuery({ p: v })} options={R_PERIODS.map((p) => [p, t("d" + p)])} />
              )}
              <div className="relative min-w-[220px] flex-1">
                <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-cream-500" />
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="DFL, ANFIS, IBA, portfolio, neural network..."
                  className="field pl-10"
                />
              </div>
              {exportList.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => exportBatch("bib")}
                    className="btn-ghost inline-flex items-center gap-1.5 border border-ink-600 px-3 py-2 text-xs"
                  >
                    <Download size={13} />
                    {lang === "en" ? `Zotero .bib (${exportList.length})` : `Zotero .bib (${exportList.length})`}
                  </button>
                  <button
                    type="button"
                    onClick={() => exportBatch("ris")}
                    className="btn-ghost inline-flex items-center gap-1.5 border border-ink-600 px-3 py-2 text-xs"
                  >
                    <Download size={13} />
                    {lang === "en" ? `Zotero .ris (${exportList.length})` : `Zotero .ris (${exportList.length})`}
                  </button>
                </div>
              )}
            </div>

            <div className="mb-3 flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-xs font-medium text-cream-400">
                {lang === "en" ? "Focus" : "Fokus"}
              </span>
              <Chip active={!focus} onClick={() => setFocus(null)}>
                {lang === "en" ? "All methods" : "Sve metode"}
              </Chip>
              {RESEARCH_FOCUS_FILTERS.map((f) => (
                <Chip key={f.key} active={focus === f.key} onClick={() => setFocus((x) => (x === f.key ? null : f.key))}>
                  {lang === "en" ? f.en : f.sr}
                </Chip>
              ))}
              {unlocked && notesCount > 0 && (
                <Chip active={onlyNoted} onClick={() => setOnlyNoted((x) => !x)}>
                  {lang === "en" ? `With notes (${notesCount})` : `Sa beleškama (${notesCount})`}
                </Chip>
              )}
            </div>

            {r.topics.length > 0 && (
              <div className="no-scrollbar mb-6 flex gap-1.5 overflow-x-auto pb-1">
                <Chip active={!topic} onClick={() => setTopic(null)}>{lang === "en" ? "All topics" : "Sve teme"}</Chip>
                {r.topics.map((tp) => (
                  <Chip key={tp.q} active={topic === tp.q} onClick={() => setTopic(tp.q)}>
                    {lang === "en" ? tp.en : tp.sr}
                  </Chip>
                ))}
              </div>
            )}

            <div ref={listRef} className="scroll-mt-24" />
            {tab === "phd" && topic && (() => {
              const tp = r.topics.find((x) => x.q === topic);
              return tp && (
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-4 py-3">
                  <span className="text-sm text-cream-200">
                    {lang === "en" ? "Studies on" : "Studije o temi"} <b className="text-cream-50">{lang === "en" ? tp.en : tp.sr}</b> · {lang === "en" ? `last ${monthLabel(topicMonths, "en")}` : `poslednjih ${monthLabel(topicMonths, "sr")}`} · {papers.length}
                  </span>
                  <button type="button" onClick={() => setTopic(null)} className="btn-ghost text-xs">
                    {lang === "en" ? "Show all topics" : "Prikaži sve teme"} ×
                  </button>
                </div>
              );
            })()}

            {tab === "find" && (() => {
              const d = researchDigest(r, days, allFinds, !!(topic || focus || onlyNoted || q.trim()));
              if (!d) return null;
              const map = Object.fromEntries(r.papers.map((p) => [p.id, p]));
              return (
                <AiDigest
                  digest={d}
                  items={map}
                  onRef={(p) => p.u && window.open(p.u, "_blank", "noopener")}
                  titleOf={(p) => (lang === "sr" && p.ts) || p.t}
                  note={focus ? (lang === "en" ? "for the selected method" : "za izabranu metodu") : topic ? (lang === "en" ? "for the selected topic" : "za izabranu temu") : q.trim() ? (lang === "en" ? "for your search" : "za pretragu") : null}
                />
              );
            })()}

            {tab === "find" && allFinds.length > 0 && (
              <p className="mb-3 text-sm text-cream-300">
                <b className="font-mono text-cream-50">{allFinds.length}</b>{" "}
                {lang === "en"
                  ? (days === 1 ? "studies with a key finding in the last 24 hours" : `studies with a key finding in the last ${days} days`)
                  : `${studWord(allFinds.length)} sa ključnim nalazom ${days === 1 ? "u poslednja 24 sata" : `u poslednjih ${days} dana`}`}
                {allFinds.length > finds.length ? (lang === "en" ? ` · showing ${finds.length}` : ` · prikazano ${finds.length}`) : ""}
              </p>
            )}

            {tab === "find" ? (
              finds.length ? (
                <>
                  <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {finds.map((p, i) => <FindingCard key={p.id} p={p} i={i} big />)}
                  </div>
                  {allFinds.length > finds.length && (
                    <div className="mt-5 flex justify-center">
                      <button type="button" className="btn" onClick={() => setMore((x) => x + 24)}>
                        {lang === "en" ? "Show more" : "Prikaži još"}
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <Empty>{lang === "en" ? "Nothing for this filter yet - try clearing a filter or choosing a longer period." : "Za ovaj filter još nema nalaza - probaj bez filtera ili duži period."}</Empty>
              )
            ) : papers.length ? (
              <div className="grid gap-3 md:grid-cols-2">
                {papers.map((p, i) => (
                  <PaperRow
                    key={p.id}
                    p={p}
                    i={i}
                    unlocked={unlocked}
                    note={getPaperNote(state, p.id)}
                    onSaveNote={handleSaveNote}
                  />
                ))}
              </div>
            ) : (
              <Empty>{t("nothing")}</Empty>
            )}
          </>
        )}
      </TabPanel>
    </div>
  );
}
