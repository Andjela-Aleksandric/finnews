import { useState } from "react";
import { AlertTriangle, Calculator, Plus, Scale, Trash2 } from "lucide-react";
import { useLang } from "../lib/i18n";
import { eur, num } from "../lib/fmt";
import {
  EMPTY_REBALANCE_SETTINGS,
  FRENCH_FTT_RULE,
  computeTopUpPlan,
} from "../lib/rebalance";
import { Card, SectionTitle, toast } from "./ui";

const ASSET_CLASS_LABELS = {
  etf: ["ETF-ovi", "ETFs"],
  equity: ["Pojedinačne akcije", "Individual equities"],
  bond: ["Obveznice", "Bonds"],
  gold: ["Zlato", "Gold"],
  savings: ["Štednja", "Savings"],
  cash: ["Gotovina", "Cash"],
  other: ["Ostalo", "Other"],
};

export default function RebalanceCalculator({ state, valuedPositions, valuedAssets, stockMap, onSave }) {
  const { lang } = useLang();
  const L = (sr, en) => (lang === "en" ? en : sr);

  const savedSettings = state?.settings || EMPTY_REBALANCE_SETTINGS;
  const assetTargets = savedSettings.assetTargets || {};
  const tickerTargets = savedSettings.tickerTargets || {};
  const brokerFees = savedSettings.brokerFees || EMPTY_REBALANCE_SETTINGS.brokerFees;

  const [amountInput, setAmountInput] = useState("1000");
  const [newTicker, setNewTicker] = useState("");
  const [newTickerPct, setNewTickerPct] = useState("");
  const [showSettings, setShowSettings] = useState(false);

  const amountEur = Math.max(0, Number(String(amountInput).replace(",", ".")) || 0);
  const plan = computeTopUpPlan(amountEur, valuedPositions, valuedAssets, savedSettings, stockMap);

  const updateSettings = async (nextSettings) => {
    await onSave({ ...state, settings: nextSettings });
  };

  const setAssetTarget = async (key, valStr) => {
    const next = { ...assetTargets };
    const n = Number(String(valStr).replace(",", "."));
    if (!valStr.trim() || !Number.isFinite(n) || n <= 0) delete next[key];
    else next[key] = n;
    await updateSettings({ ...savedSettings, assetTargets: next });
  };

  const addTickerTarget = async (e) => {
    e.preventDefault();
    const tk = newTicker.trim().toUpperCase();
    const n = Number(String(newTickerPct).replace(",", "."));
    if (!tk || !Number.isFinite(n) || n <= 0 || n > 100) {
      toast(L("Unesi tiker i ciljni procenat između 1 i 100.", "Enter a ticker and target percentage between 1 and 100."), "err");
      return;
    }
    const next = { ...tickerTargets, [tk]: n };
    await updateSettings({ ...savedSettings, tickerTargets: next });
    setNewTicker("");
    setNewTickerPct("");
  };

  const removeTickerTarget = async (tk) => {
    const next = { ...tickerTargets };
    delete next[tk];
    await updateSettings({ ...savedSettings, tickerTargets: next });
  };

  const setFeeField = async (field, valStr) => {
    const n = valStr.trim() === "" ? null : Number(String(valStr).replace(",", "."));
    const nextFees = {
      ...brokerFees,
      [field]: n !== null && Number.isFinite(n) && n >= 0 ? n : null,
    };
    await updateSettings({ ...savedSettings, brokerFees: nextFees });
  };

  return (
    <section className="mt-10 space-y-5">
      <SectionTitle
        action={
          <button type="button" onClick={() => setShowSettings((x) => !x)} className="btn text-xs">
            <Scale size={14} />
            {showSettings ? L("Sakrij ciljeve i naknade", "Hide targets & fees") : L("Podesi ciljeve i naknade", "Edit targets & fees")}
          </button>
        }
      >
        <span className="inline-flex items-center gap-2">
          <Calculator size={18} className="text-wine-400" />
          {L("Kalkulator dopune i rebalansa", "Top-up & rebalance calculator")}
        </span>
      </SectionTitle>

      {/* Upozorenje ako troškovi brokera nisu podešeni */}
      {!plan.feesConfigured && (
        <div className="flex items-start gap-2.5 rounded-xl border border-wine-500/40 bg-wine-900/40 px-4 py-3 text-xs text-cream-200">
          <AlertTriangle size={15} className="mt-0.5 shrink-0 text-wine-400" />
          <div>
            {L(
              "Troškovi brokera nisu podešeni u tvom profilu. Kalkulator računa bruto raspodelu i francuski FTT, a za neto obračun unesi proviziju, minimum, naknadu berze i FX konverziju klikom na „Podesi ciljeve i naknade“.",
              "Broker fees are not configured in your profile yet. The calculator shows gross allocation and French FTT. Enter commission, minimum, exchange fee and FX rate to include broker costs.",
            )}
          </div>
        </div>
      )}

      {/* Podešavanje ciljnih udela (oba nivoa) i troškova brokera — čuva se samo u šifrovanom profilu */}
      {showSettings && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <Card hover={false} className="space-y-3 p-4">
            <div className="flex items-center justify-between">
              <span className="stat-label">{L("Ciljni udeli po klasama (%)", "Asset class targets (%)")}</span>
              <span className="font-mono text-xs text-cream-400">{num(plan.assetTargetSum, 1, lang)}%</span>
            </div>
            <div className="space-y-2">
              {Object.entries(ASSET_CLASS_LABELS).map(([k, [sr, en]]) => (
                <label key={k} className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-cream-200">{lang === "en" ? en : sr}</span>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="1"
                    value={assetTargets[k] ?? ""}
                    onChange={(e) => setAssetTarget(k, e.target.value)}
                    placeholder="-"
                    className="field w-24 py-1.5 text-right font-mono text-xs"
                  />
                </label>
              ))}
            </div>
          </Card>

          <Card hover={false} className="space-y-3 p-4">
            <div className="flex items-center justify-between">
              <span className="stat-label">{L("Ciljni udeli po tikerima (%)", "Ticker targets (%)")}</span>
              <span className="font-mono text-xs text-cream-400">{num(plan.tickerTargetSum, 1, lang)}%</span>
            </div>
            <form onSubmit={addTickerTarget} className="flex gap-2">
              <input
                value={newTicker}
                onChange={(e) => setNewTicker(e.target.value)}
                placeholder="VWCE.DE"
                className="field flex-1 py-1.5 font-mono text-xs uppercase"
              />
              <input
                type="number"
                min="1"
                max="100"
                step="1"
                value={newTickerPct}
                onChange={(e) => setNewTickerPct(e.target.value)}
                placeholder="%"
                className="field w-20 py-1.5 text-right font-mono text-xs"
              />
              <button type="submit" className="btn btn-primary px-3 py-1.5 text-xs">
                <Plus size={14} />
              </button>
            </form>
            {Object.keys(tickerTargets).length > 0 && (
              <ul className="divide-y divide-ink-600">
                {Object.entries(tickerTargets).map(([tk, pctVal]) => (
                  <li key={tk} className="flex items-center justify-between py-1.5 text-xs">
                    <span className="font-mono font-semibold text-cream-100">{tk}</span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-cream-200">{pctVal}%</span>
                      <button
                        type="button"
                        onClick={() => removeTickerTarget(tk)}
                        className="text-cream-400 hover:text-down"
                        aria-label={`Remove ${tk}`}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card hover={false} className="space-y-3 p-4">
            <div className="stat-label">{L("Troškovi brokera (šifrovani profil)", "Broker fees (encrypted profile)")}</div>
            <div className="space-y-2 text-xs">
              <label className="flex items-center justify-between gap-2">
                <span className="text-cream-200">{L("Provizija (%)", "Commission (%)")}</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={brokerFees.commissionPct ?? ""}
                  onChange={(e) => setFeeField("commissionPct", e.target.value)}
                  placeholder="-"
                  className="field w-24 py-1.5 text-right font-mono text-xs"
                />
              </label>
              <label className="flex items-center justify-between gap-2">
                <span className="text-cream-200">{L("Minimum (EUR)", "Minimum (EUR)")}</span>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  value={brokerFees.commissionMinEur ?? ""}
                  onChange={(e) => setFeeField("commissionMinEur", e.target.value)}
                  placeholder="-"
                  className="field w-24 py-1.5 text-right font-mono text-xs"
                />
              </label>
              <label className="flex items-center justify-between gap-2">
                <span className="text-cream-200">{L("Naknada berze (EUR)", "Exchange fee (EUR)")}</span>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  value={brokerFees.exchangeFeeEur ?? ""}
                  onChange={(e) => setFeeField("exchangeFeeEur", e.target.value)}
                  placeholder="-"
                  className="field w-24 py-1.5 text-right font-mono text-xs"
                />
              </label>
              <label className="flex items-center justify-between gap-2">
                <span className="text-cream-200">{L("FX konverzija (%)", "FX conversion (%)")}</span>
                <input
                  type="number"
                  step="0.05"
                  min="0"
                  value={brokerFees.fxPct ?? ""}
                  onChange={(e) => setFeeField("fxPct", e.target.value)}
                  placeholder="-"
                  className="field w-24 py-1.5 text-right font-mono text-xs"
                />
              </label>
            </div>
          </Card>
        </div>
      )}

      {/* Unos iznosa dopune i predlog raspodele */}
      <Card hover={false} className="space-y-4 p-4 md:p-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <label className="w-full sm:w-56">
            <span className="mb-1 block text-xs font-medium text-cream-300">
              {L("Iznos nove uplate (EUR)", "New deposit amount (EUR)")}
            </span>
            <input
              type="number"
              min="0"
              step="50"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              className="field font-mono text-base font-semibold"
            />
          </label>
          <div className="text-xs text-cream-400">
            {L(
              `Francuski FTT (${num(FRENCH_FTT_RULE.rate * 100, 2, lang)}%) primenjuje se na kupovinu francuskih akcija. Izvor ${FRENCH_FTT_RULE.source}, provereno ${FRENCH_FTT_RULE.verifiedDate}.`,
              `French FTT (${num(FRENCH_FTT_RULE.rate * 100, 2, lang)}%) applies to French equity purchases. Source ${FRENCH_FTT_RULE.source}, verified ${FRENCH_FTT_RULE.verifiedDate}.`,
            )}
          </div>
        </div>

        {plan.assetTargetSum === 0 && plan.tickerTargetSum === 0 ? (
          <p className="text-sm text-cream-400">
            {L(
              "Unesi ciljne udele (po klasama imovine ili po tikerima) da bi kalkulator predložio raspodelu nove uplate.",
              "Enter target weights (by asset class or ticker) so the calculator can suggest how to allocate your deposit.",
            )}
          </p>
        ) : (
          <div className="space-y-5">
            {plan.assetTargetSum > 0 && (
              <div className="overflow-x-auto">
                <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-cream-400">
                  {L("Predlog po klasama imovine", "Suggested allocation by asset class")}
                </div>
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-ink-600">
                      <th className="py-2 pr-3">{L("Klasa", "Class")}</th>
                      <th className="py-2 pr-3 text-right">{L("Sada", "Now")}</th>
                      <th className="py-2 pr-3 text-right">{L("Cilj", "Target")}</th>
                      <th className="py-2 pr-3 text-right">{L("Predlog", "Suggest")}</th>
                      <th className="py-2 text-right">{L("Posle", "After")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink-600">
                    {plan.assetSuggestions.map((row) => (
                      <tr key={row.key}>
                        <td className="py-2 pr-3 font-medium text-cream-100">
                          {ASSET_CLASS_LABELS[row.key] ? ASSET_CLASS_LABELS[row.key][lang === "en" ? 1 : 0] : row.key}
                        </td>
                        <td className="py-2 pr-3 text-right font-mono text-cream-300">{num(row.currentPct, 1, lang)}%</td>
                        <td className="py-2 pr-3 text-right font-mono text-cream-300">{num(row.targetPct, 1, lang)}%</td>
                        <td className="py-2 pr-3 text-right font-mono font-semibold text-wine-400">
                          {row.suggestedEur > 0 ? eur(row.suggestedEur, 0, lang) : "-"}
                        </td>
                        <td className="py-2 text-right font-mono text-cream-100">{num(row.afterPct, 1, lang)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {plan.tickerTargetSum > 0 && (
              <div className="overflow-x-auto">
                <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-cream-400">
                  {L("Predlog po tikerima", "Suggested allocation by ticker")}
                </div>
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-ink-600">
                      <th className="py-2 pr-3">{L("Tiker", "Ticker")}</th>
                      <th className="py-2 pr-3 text-right">{L("Sada", "Now")}</th>
                      <th className="py-2 pr-3 text-right">{L("Cilj", "Target")}</th>
                      <th className="py-2 pr-3 text-right">{L("Bruto", "Gross")}</th>
                      <th className="py-2 pr-3 text-right">{L("Trošak + FTT", "Fee + FTT")}</th>
                      <th className="py-2 text-right">{L("Posle", "After")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink-600">
                    {plan.tickerSuggestions.map((row) => (
                      <tr key={row.key}>
                        <td className="py-2 pr-3 font-mono font-semibold text-cream-100">{row.key}</td>
                        <td className="py-2 pr-3 text-right font-mono text-cream-300">{num(row.currentPct, 1, lang)}%</td>
                        <td className="py-2 pr-3 text-right font-mono text-cream-300">{num(row.targetPct, 1, lang)}%</td>
                        <td className="py-2 pr-3 text-right font-mono font-semibold text-wine-400">
                          {row.suggestedEur > 0 ? eur(row.suggestedEur, 0, lang) : "-"}
                        </td>
                        <td className="py-2 pr-3 text-right font-mono text-cream-300">
                          {row.suggestedEur <= 0
                            ? "-"
                            : row.brokerFeeEur !== null
                              ? eur((row.brokerFeeEur || 0) + (row.fxFeeEur || 0) + row.frenchFttEur, 2, lang)
                              : row.frenchFttEur > 0
                                ? `FTT ${eur(row.frenchFttEur, 2, lang)}`
                                : L("nije podešeno", "unset")}
                        </td>
                        <td className="py-2 text-right font-mono text-cream-100">{num(row.afterPct, 1, lang)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </Card>
    </section>
  );
}
