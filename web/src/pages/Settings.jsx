import { useEffect, useState } from "react";
import { CheckCircle2, ExternalLink, Eye, EyeOff, KeyRound, LogOut, ShieldCheck, Smartphone } from "lucide-react";
import { useLang, useT } from "../lib/i18n";
import { cls, timeAgo } from "../lib/fmt";
import { getMeta } from "../lib/data";
import { owner, testOwner } from "../lib/github";
import { usePortfolio } from "../lib/usePortfolio";
import { LangSwitch, PageHead, ThemeSwitch } from "../components/Shell";
import { useApp } from "../components/News";
import { Card, SectionTitle, toast } from "../components/ui";

export default function SettingsPage() {
  const { lang } = useLang();
  const t = useT();
  const app = useApp();
  const pf = usePortfolio();
  const meta = getMeta() || {};
  const [cur, setCur] = useState(() => owner.get());
  const [repo, setRepo] = useState((cur && cur.repo) || "");
  const [token, setToken] = useState((cur && cur.token) || "");
  const [keepInProfile, setKeepInProfile] = useState(true);
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => owner.subscribe((next) => {
    setCur(next);
    if (next) {
      setRepo(next.repo);
      setToken(next.token);
    }
  }), []);

  const L = (a, b) => (lang === "en" ? b : a);

  const connect = async () => {
    setBusy(true);
    try {
      const next = { repo: repo.trim(), token: token.trim() };
      await testOwner(next);
      owner.set(next);
      if (keepInProfile && pf.state) {
        await pf.save({ ...pf.state, reader: next });
      }
      toast(L("Povezano samo za ovu sesiju ✓", "Connected for this session ✓"));
    } catch (e) {
      toast(e.message, "err");
    }
    setBusy(false);
  };

  const disconnect = async () => {
    owner.clear();
    if (pf.state && pf.state.reader) {
      await pf.save({ ...pf.state, reader: null });
    }
    setToken("");
    toast(L("Pristup punim tekstovima je uklonjen iz sesije.", "Full-text access removed from this session."));
  };

  return (
    <div className="max-w-3xl">
      <PageHead title={t("settings")} />

      <SectionTitle>{L("Prikaz", "Display")}</SectionTitle>
      <Card hover={false} className="divide-y divide-ink-600/70">
        <div className="flex flex-wrap items-center justify-between gap-4 p-4">
          <span>{L("Tema prikaza", "Appearance")}</span>
          <ThemeSwitch />
        </div>
        <div className="flex items-center justify-between gap-4 p-4"><span>{t("language")}</span><LangSwitch /></div>
        <label className="flex cursor-pointer items-center justify-between gap-4 p-4">
          <span>{L("Prikazuj vesti na originalnom jeziku (bez prevoda)", "Show stories in their original language")}</span>
          <button type="button" onClick={() => app.setOrig(!app.orig)} className={cls("relative h-6 w-11 rounded-full transition-colors", app.orig ? "bg-gold-500" : "bg-ink-600")}>
            <span className={cls("absolute top-0.5 h-5 w-5 rounded-full bg-cream-50 shadow transition-all", app.orig ? "left-[22px]" : "left-0.5")} />
          </button>
        </label>
      </Card>

      <div className="mt-10"><SectionTitle>{L("Privatnost i gde se šta čuva", "Privacy and data storage")}</SectionTitle></div>
      <Card hover={false} className="divide-y divide-ink-600/70 text-sm">
        <div className="flex gap-3 p-4">
          <ShieldCheck className="mt-0.5 shrink-0 text-up" size={18} />
          <div>
            <div className="font-semibold text-cream-100">{L("Portfolio, beleške i lista praćenja", "Portfolio, notes and watchlist rules")}</div>
            <p className="mt-1 leading-relaxed text-cream-300">
              {L("Drže se samo u radnoj memoriji trenutne sesije. Zatvaranjem kartice nestaju sa uređaja. Za pristup sa drugog uređaja čuvaju se klijentski šifrovani (AES-GCM, PBKDF2 600.000 iteracija) u Supabase bazi. Nikad ne ulaze u localStorage, javni build ni Service Worker keš.",
                "Kept only in session memory and cleared when the tab closes. For multi-device access, they are encrypted client-side (AES-GCM, PBKDF2 600,000 iterations) before being stored in Supabase. They are never written to localStorage, the public build, or the Service Worker cache.")}
            </p>
          </div>
        </div>
        <div className="p-4">
          <div className="font-semibold text-cream-100">{L("Javni sadržaj (vesti, prevodi, arhiva, istraživanja, javne cene)", "Public content (news, translations, archive, research, public prices)")}</div>
          <p className="mt-1 leading-relaxed text-cream-300">
            {L("Generiše se isključivo iz javne liste hartija u repozitorijumu i objavljuje na GitHub Pages-u. Service Worker kešira samo ove javne fajlove radi čitanja bez interneta.",
              "Built solely from the public instrument list in the repository and hosted on GitHub Pages. The Service Worker caches only these public files for offline reading.")}
          </p>
        </div>
        <div className="p-4">
          <div className="font-semibold text-cream-100">{L("Lokalna podešavanja pregledača", "Local browser preferences")}</div>
          <p className="mt-1 leading-relaxed text-cream-300">
            {L("U localStorage idu samo tema prikaza, jezik, izbor originalnog jezika vesti, oznaka da je preuzet RAG model i lista sačuvanih vesti. Nijedan finansijski podatak ni token se ne čuva u localStorage-u.",
              "Only theme preference, display language, original-language toggle, RAG model cache flag and bookmarked public stories are stored in localStorage. No financial data or tokens are written there.")}
          </p>
        </div>
      </Card>

      <div className="mt-10"><SectionTitle>{L("Puni tekstovi vesti (opciono)", "Full article texts (optional)")}</SectionTitle></div>
      <Card hover={false} className="p-5">
        {cur ? (
          <div className="flex flex-wrap items-center gap-3">
            <CheckCircle2 className="text-up" size={20} />
            <div className="flex-1">
              <div className="font-semibold">{L("Povezano za ovu sesiju (read-only)", "Connected for this session (read-only)")}</div>
              <div className="font-mono text-xs text-cream-400">{cur.repo}</div>
              <div className="text-xs text-cream-500">
                {L("Token je samo u radnoj memoriji. Ako želiš da se učitava automatski pri otključavanju portfolija, sačuvaj izmene na strani Portfolio.",
                  "The token is held in memory only. To load it automatically when unlocking your portfolio, click Save changes on the Portfolio page.")}
              </div>
            </div>
            <button type="button" onClick={disconnect} className="btn"><LogOut size={15} />{L("Odjavi", "Disconnect")}</button>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-cream-300">
              {L("Ova veza služi isključivo za čitanje punih tekstova vesti sa grane texts u tvom privatnom repozitorijumu. Portfolio se ne čuva na GitHub-u. Token ostaje samo u memoriji ove sesije i ne upisuje se u localStorage.",
                "This connection is only used to read full article texts from the texts branch of your private repository. Your portfolio is not stored on GitHub. The token stays in session memory only and is never saved to localStorage.")}
            </p>
            <label className="block">
              <span className="stat-label mb-1.5 block">{L("Privatni repozitorijum", "Private repository")}</span>
              <input className="field font-mono" value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="korisnik/finnews-data" />
            </label>
            <label className="block">
              <span className="stat-label mb-1.5 block">{L("Fine-grained GitHub token (Contents: Read-only)", "Fine-grained GitHub token (Contents: Read-only)")}</span>
              <div className="relative">
                <input className="field pr-10 font-mono" type={show ? "text" : "password"} autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} placeholder="github_pat_..." />
                <button type="button" aria-label={show ? L("Sakrij token", "Hide token") : L("Prikaži token", "Show token")} onClick={() => setShow((x) => !x)} className="absolute right-3 top-1/2 -translate-y-1/2 text-cream-400">
                  {show ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </label>
            <label className="flex cursor-pointer items-center gap-2.5 text-sm text-cream-300">
              <input type="checkbox" checked={keepInProfile} onChange={(e) => setKeepInProfile(e.target.checked)} />
              <span>{L("Uključi u šifrovani cloud profil kada klikneš „Sačuvaj izmene“ na strani Portfolio", "Include in your encrypted cloud profile when you click Save changes on the Portfolio page")}</span>
            </label>
            <button type="button" disabled={busy || !repo || !token} onClick={connect} className={cls("btn btn-primary", (busy || !repo || !token) && "pointer-events-none opacity-40")}>
              <KeyRound size={15} />{busy ? "..." : L("Poveži za sesiju", "Connect for session")}
            </button>
            <div className="rounded-xl border border-ink-600 bg-ink-850/60 p-4 text-sm text-cream-300">
              <div className="mb-2 font-semibold text-cream-100">{L("Minimalna prava za token (preporučeno)", "Minimal token permissions (recommended)")}</div>
              <ol className="list-decimal space-y-1 pl-5">
                <li>{L("Otvori", "Open")} <a className="text-gold-500 underline" href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noreferrer">github.com → Fine-grained token <ExternalLink size={11} className="inline" /></a></li>
                <li>{L("Repository access → Only select repositories → izaberi samo privatni ", "Repository access → Only select repositories → select only your private ")}<b>{repo || "finnews-data"}</b></li>
                <li>{L("Repository permissions → Contents → ", "Repository permissions → Contents → ")}<b>Read-only</b> {L("(prava upisa nisu potrebna u pregledaču)", "(write access is not needed in the browser)")}</li>
                <li>{L("Postavi rok trajanja (npr. 90 dana), generiši token i unesi ga iznad.", "Set an expiration (e.g. 90 days), generate the token and paste it above.")}</li>
              </ol>
            </div>
          </div>
        )}
      </Card>

      <div className="mt-10"><SectionTitle>{t("install")}</SectionTitle></div>
      <Card hover={false} className="flex gap-4 p-5 text-sm text-cream-300">
        <Smartphone className="shrink-0 text-gold-500" />
        <div>
          <b className="text-cream-100">iPhone:</b> {L("otvori sajt u Safari-ju → Share → Add to Home Screen.", "open the site in Safari → Share → Add to Home Screen.")}<br />
          <b className="text-cream-100">Android:</b> {L("Chrome → meni ⋮ → Install app.", "Chrome → ⋮ menu → Install app.")}<br />
          <span className="text-cream-400">{L("Otvara se preko celog ekrana, kao prava aplikacija.", "It opens full-screen, like a real app.")}</span>
        </div>
      </Card>

      <div className="mt-10 text-xs text-cream-500">
        {L("Podaci se osvežavaju automatski na svakih 30 minuta.", "Data refreshes automatically every 30 minutes.")} {t("updated")} {timeAgo(meta.generated, lang)} · {(meta.sources || []).length} {t("sources")}. {L("Grafikoni:", "Charts:")} <a className="underline" href="https://www.tradingview.com/" target="_blank" rel="noreferrer">TradingView Lightweight Charts</a>.
        {" "}{L("Sadržaj služi za informisanje i istraživanje, a ne kao investicioni savet.", "Content is for information and research, not investment advice.")}
      </div>
    </div>
  );
}
