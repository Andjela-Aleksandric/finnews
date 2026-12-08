import { useState } from "react";
import { CheckCircle2, Download, FileSpreadsheet, Plus, Trash2 } from "lucide-react";
import { useLang } from "../lib/i18n";
import { cls, eur, num } from "../lib/fmt";
import {
  SERBIAN_TAX_RULES,
  computeFifoDisposals,
  computePpOpoLog,
  exportTaxCsv,
  groupPpdg3rPeriods,
} from "../lib/serbianTax";
import { Card, SectionTitle, Segmented, toast } from "./ui";

export default function TaxLog({ state, onSave }) {
  const { lang } = useLang();
  const L = (sr, en) => (lang === "en" ? en : sr);
  const [tab, setTab] = useState("ppdg");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [ticker, setTicker] = useState("");
  const [gross, setGross] = useState("");
  const [currency, setCurrency] = useState("EUR");
  const [wht, setWht] = useState("");

  const disposals = computeFifoDisposals(state?.txns);
  const periods = groupPpdg3rPeriods(disposals);
  const dividends = computePpOpoLog(state?.dividends);

  const addDividend = async (e) => {
    e.preventDefault();
    const tk = ticker.trim().toUpperCase();
    const g = Number(String(gross).replace(",", "."));
    const w = Number(String(wht || "0").replace(",", "."));
    if (!tk || !Number.isFinite(g) || g <= 0) {
      toast(L("Unesi tiker i bruto iznos dividende.", "Enter ticker and gross dividend amount."), "err");
      return;
    }
    const next = [
      ...(state?.dividends || []),
      {
        id: `${Date.now()}_${tk}`,
        date,
        ticker: tk,
        grossAmount: g,
        currency,
        foreignWht: Number.isFinite(w) && w >= 0 ? w : 0,
        filed: false,
      },
    ];
    await onSave({ ...state, dividends: next });
    setTicker("");
    setGross("");
    setWht("");
    toast(L("Dividenda dodata u šifrovani poreski dnevnik.", "Dividend added to encrypted tax log."));
  };

  const toggleFiled = async (id) => {
    const next = (state?.dividends || []).map((d) => (d.id === id ? { ...d, filed: !d.filed } : d));
    await onSave({ ...state, dividends: next });
  };

  const removeDividend = async (id) => {
    const next = (state?.dividends || []).filter((d) => d.id !== id);
    await onSave({ ...state, dividends: next });
  };

  const downloadCsv = () => {
    const csv = exportTaxCsv(disposals, dividends);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `finnews-poreski-dnevnik-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="mt-10 space-y-4">
      <SectionTitle
        action={
          <button type="button" onClick={downloadCsv} className="btn text-xs">
            <Download size={14} /> {L("Izvezi CSV", "Export CSV")}
          </button>
        }
      >
        <span className="inline-flex items-center gap-2">
          <FileSpreadsheet size={18} className="text-wine-400" />
          {L("Poreski dnevnik (Srbija · FIFO, PPDG-3R i PP OPO)", "Tax log (Serbia · FIFO, PPDG-3R & PP OPO)")}
        </span>
      </SectionTitle>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          size="sm"
          value={tab}
          onChange={setTab}
          options={[
            ["ppdg", L("PPDG-3R (Kapitalni dobitak)", "PPDG-3R (Capital gains)")],
            ["ppopo", L("PP OPO (Dividende)", "PP OPO (Dividends)")],
          ]}
        />
        <span className="text-[11px] text-cream-400">
          {SERBIAN_TAX_RULES.source} · {L("provereno", "verified")} {SERBIAN_TAX_RULES.verifiedDate}
        </span>
      </div>

      {tab === "ppdg" ? (
        <Card hover={false} className="space-y-4 p-4 md:p-5">
          <p className="text-xs leading-relaxed text-cream-400">
            {L(
              "Obračun koristi FIFO metod po lotovima kupovine. Hartije držane neprekidno 10 i više godina označene su kao oslobođene poreza (čl. 72a ZPDG). Informativni prikaz, proveri na ePorezi pre podnošenja.",
              "Uses FIFO lot matching. Securities held continuously for 10+ years are marked tax-exempt (Art. 72a ZPDG). Informational estimate only; verify on ePorezi before filing.",
            )}
          </p>

          {!periods.length ? (
            <p className="text-sm text-cream-400">
              {L("Nema realizovanih prodaja hartija u ovom profilu.", "No realized security disposals in this profile yet.")}
            </p>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {periods.map((p) => (
                  <div key={p.period} className="rounded-xl border border-ink-600 bg-ink-800/50 p-3.5">
                    <div className="flex items-center justify-between text-xs">
                      <b className="font-mono text-cream-50">{p.period}</b>
                      <span className="font-mono text-cream-400">
                        {L("rok", "due")} {p.dueDate}
                      </span>
                    </div>
                    <div className="mt-2 font-mono text-xl font-semibold text-cream-50">
                      {L("Porez 15%", "Est. tax 15%")}: {eur(p.estimatedTax15, 2, lang)}
                    </div>
                    <div className="mt-1 space-y-0.5 text-[11px] text-cream-400">
                      <div>
                        {L("Oporezivi neto dobitak", "Net taxable gain")}: <b className="font-mono text-cream-200">{eur(p.netTaxable, 2, lang)}</b>
                      </div>
                      {p.exempt10yGain !== 0 && (
                        <div>
                          {L("Oslobođeno (10+ god.)", "10y+ exempt")}: <b className="font-mono text-up">{eur(p.exempt10yGain, 2, lang)}</b>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-ink-600">
                      <th className="py-2 pr-3">{L("Period", "Period")}</th>
                      <th className="py-2 pr-3">{L("Tiker", "Ticker")}</th>
                      <th className="py-2 pr-3">{L("Kupljeno", "Bought")}</th>
                      <th className="py-2 pr-3">{L("Prodato", "Sold")}</th>
                      <th className="py-2 pr-3 text-right">{L("Kol.", "Qty")}</th>
                      <th className="py-2 pr-3 text-right">{L("Dobitak/gubitak", "Gain/loss")}</th>
                      <th className="py-2 text-right">{L("Status", "Status")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink-600">
                    {disposals.map((d, i) => (
                      <tr key={`${d.ticker}-${d.sellDate}-${i}`}>
                        <td className="py-2 pr-3 font-mono text-cream-300">{d.period}</td>
                        <td className="py-2 pr-3 font-mono font-semibold text-cream-100">{d.ticker}</td>
                        <td className="py-2 pr-3 font-mono text-cream-400">{d.buyDate}</td>
                        <td className="py-2 pr-3 font-mono text-cream-400">{d.sellDate}</td>
                        <td className="py-2 pr-3 text-right font-mono text-cream-200">{num(d.qty, 2, lang)}</td>
                        <td className={cls("py-2 pr-3 text-right font-mono font-semibold", d.gainLoss >= 0 ? "text-up" : "text-down")}>
                          {eur(d.gainLoss, 2, lang)}
                        </td>
                        <td className="py-2 text-right">
                          {d.exempt10y ? (
                            <span className="rounded bg-wine-900/60 px-1.5 py-0.5 text-[10px] font-semibold text-wine-400">
                              {L("10g oslobođeno", "10y exempt")}
                            </span>
                          ) : (
                            <span className="font-mono text-cream-300">15%</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </Card>
      ) : (
        <Card hover={false} className="space-y-4 p-4 md:p-5">
          <p className="text-xs leading-relaxed text-cream-400">
            {L(
              "Evidencija primljenih dividendi iz inostranstva (čuva se isključivo u šifrovanom profilu). Rok za PP OPO je 30 dana od isplate; inostrani porez po odbitku priznaje se kao kredit do 15%.",
              "Log received foreign dividends (stored only in your encrypted profile). PP OPO deadline is 30 days from payout; foreign WHT is credited up to 15%.",
            )}
          </p>

          <form onSubmit={addDividend} className="grid grid-cols-2 gap-2.5 sm:grid-cols-12 sm:items-end">
            <label className="sm:col-span-2">
              <span className="mb-1 block text-[11px] text-cream-300">{L("Datum", "Date")}</span>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="field py-1.5 font-mono text-xs" />
            </label>
            <label className="sm:col-span-2">
              <span className="mb-1 block text-[11px] text-cream-300">{L("Tiker", "Ticker")}</span>
              <input value={ticker} onChange={(e) => setTicker(e.target.value)} placeholder="MSFT" className="field py-1.5 font-mono text-xs uppercase" />
            </label>
            <label className="sm:col-span-2">
              <span className="mb-1 block text-[11px] text-cream-300">{L("Bruto", "Gross")}</span>
              <input type="number" step="0.01" min="0" value={gross} onChange={(e) => setGross(e.target.value)} placeholder="100" className="field py-1.5 font-mono text-xs" />
            </label>
            <label className="sm:col-span-2">
              <span className="mb-1 block text-[11px] text-cream-300">{L("Inostrani WHT", "Foreign WHT")}</span>
              <input type="number" step="0.01" min="0" value={wht} onChange={(e) => setWht(e.target.value)} placeholder="15" className="field py-1.5 font-mono text-xs" />
            </label>
            <label className="sm:col-span-2">
              <span className="mb-1 block text-[11px] text-cream-300">{L("Valuta", "Currency")}</span>
              <select value={currency} onChange={(e) => setCurrency(e.target.value)} className="field py-1.5 font-mono text-xs">
                <option value="EUR">EUR</option>
                <option value="USD">USD</option>
                <option value="CHF">CHF</option>
                <option value="GBP">GBP</option>
              </select>
            </label>
            <div className="col-span-2 sm:col-span-2">
              <button type="submit" className="btn btn-primary w-full py-1.5 text-xs">
                <Plus size={14} /> {L("Dodaj", "Add")}
              </button>
            </div>
          </form>

          {dividends.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-ink-600">
                    <th className="py-2 pr-3">{L("Isplata", "Paid")}</th>
                    <th className="py-2 pr-3">{L("Rok PP OPO", "PP OPO due")}</th>
                    <th className="py-2 pr-3">{L("Tiker", "Ticker")}</th>
                    <th className="py-2 pr-3 text-right">{L("Bruto", "Gross")}</th>
                    <th className="py-2 pr-3 text-right">{L("WHT kredit", "WHT credit")}</th>
                    <th className="py-2 pr-3 text-right">{L("Doplata RS", "RS top-up")}</th>
                    <th className="py-2 text-right">{L("Prijavljeno", "Filed")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink-600">
                  {dividends.map((d) => (
                    <tr key={d.id}>
                      <td className="py-2 pr-3 font-mono text-cream-300">{d.date}</td>
                      <td className="py-2 pr-3 font-mono text-wine-400">{d.dueDate}</td>
                      <td className="py-2 pr-3 font-mono font-semibold text-cream-100">{d.ticker}</td>
                      <td className="py-2 pr-3 text-right font-mono text-cream-200">{num(d.grossAmount, 2, lang)} {d.currency}</td>
                      <td className="py-2 pr-3 text-right font-mono text-cream-300">{num(d.foreignCredit, 2, lang)} {d.currency}</td>
                      <td className="py-2 pr-3 text-right font-mono font-semibold text-cream-50">{num(d.serbiaTopUp, 2, lang)} {d.currency}</td>
                      <td className="py-2 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button type="button" onClick={() => toggleFiled(d.id)} className={cls("rounded-md p-1", d.filed ? "text-up" : "text-cream-400 hover:text-cream-100")} aria-label="Toggle filed">
                            <CheckCircle2 size={15} />
                          </button>
                          <button type="button" onClick={() => removeDividend(d.id)} className="rounded-md p-1 text-cream-400 hover:text-down" aria-label="Remove dividend">
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
    </section>
  );
}
