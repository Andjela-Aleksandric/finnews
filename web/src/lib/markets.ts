export interface MarketInfo {
  n: string;
  en_n?: string;
  unit: string;
  sr: string;
  en: string;
}

export const MARKET_INFO: Record<string, MarketInfo> = {
  "^GSPC": {
    n: "S&P 500",
    unit: "pts",
    sr: "Indeks 500 najvećih američkih kompanija, ponderisan tržišnom vrednošću. Najčešće se koristi kao mera celog američkog tržišta akcija i kao merilo za poređenje većine fondova.",
    en: "An index of the 500 largest US companies, weighted by market value. It is the most common gauge of the whole US stock market and the benchmark most funds are compared against.",
  },
  "^NDX": {
    n: "Nasdaq 100",
    unit: "pts",
    sr: "Sto najvećih nefinansijskih kompanija sa berze Nasdaq. Dominiraju tehnologija, poluprovodnici i internet kompanije, pa se kreće brže od šireg tržišta - i naviše i naniže.",
    en: "The 100 largest non-financial companies listed on Nasdaq. Technology, semiconductors and internet names dominate, so it tends to move faster than the broad market - in both directions.",
  },
  "^STOXX": {
    n: "STOXX 600",
    unit: "pts",
    sr: "Širok evropski indeks sa 600 kompanija iz 17 zemalja. Dobar pregled stanja evropskog tržišta - banke, industrija, farmacija i potrošačka dobra imaju veći udeo nego u SAD.",
    en: "A broad European index of 600 companies from 17 countries. A good read on European markets - banks, industrials, pharma and consumer goods weigh more than in the US.",
  },
  "^GDAXI": {
    n: "DAX",
    unit: "pts",
    sr: "40 najvećih nemačkih kompanija sa Frankfurtske berze (Xetra). DAX je indeks ukupnog prinosa, što znači da uključuje reinvestirane dividende.",
    en: "The 40 largest German companies on the Frankfurt exchange (Xetra). DAX is a total-return index, so reinvested dividends are included.",
  },
  "EURUSD=X": {
    n: "EUR/USD",
    unit: "",
    sr: "Koliko dolara vredi jedan evro. Kada raste, američke akcije izražene u evrima vrede manje, što direktno utiče na prinos kada kupuješ američke hartije u evrima.",
    en: "How many US dollars one euro buys. When it rises, US stocks are worth less in euros - which matters for your return when you buy US securities in euros.",
  },
  "GC=F": {
    n: "Zlato $",
    en_n: "Gold $",
    unit: "$/oz",
    sr: "Cena unce zlata u dolarima (fjučers). Zlato se obično koristi kao zaštita od inflacije i nesigurnosti. Često raste kada padaju realne kamatne stope.",
    en: "The price of an ounce of gold in dollars (futures). Gold is commonly used as a hedge against inflation and uncertainty and often rises when real interest rates fall.",
  },
  "BZ=F": {
    n: "Brent $",
    unit: "$/bbl",
    sr: "Cena barela nafte Brent, glavnog evropskog referentnog tipa. Utiče na inflaciju, troškove transporta i na akcije energetskih kompanija.",
    en: "The price of a barrel of Brent crude, the main European benchmark. It feeds into inflation, transport costs and energy stocks.",
  },
  "BTC-USD": {
    n: "Bitcoin $",
    unit: "$",
    sr: "Cena bitkoina u dolarima. Veoma promenljiva imovina - dnevne promene od nekoliko procenata su uobičajene.",
    en: "The price of bitcoin in dollars. A very volatile asset - daily moves of several percent are common.",
  },
  "^TNX": {
    n: "US 10g %",
    en_n: "US 10y %",
    unit: "%",
    sr: "Prinos na desetogodišnje američke državne obveznice. Kada raste, zaduživanje je skuplje, a akcije rasta (tehnologija) obično trpe najviše.",
    en: "The yield on 10-year US Treasury bonds. When it rises, borrowing gets more expensive and growth stocks (tech) usually suffer the most.",
  },
  "^VIX": {
    n: "VIX",
    unit: "",
    sr: "„Indeks straha“ - očekivana kolebljivost S&P 500 u narednih 30 dana, izvedena iz cena opcija. Ispod 15 je mirno tržište, iznad 30 vlada strah.",
    en: "The 'fear index' - expected S&P 500 volatility over the next 30 days, derived from option prices. Below 15 is calm. Above 30 signals fear.",
  },
};

export const MARKET_BY_NAME: Record<string, string> = Object.fromEntries(
  Object.entries(MARKET_INFO).map(([t, m]) => [m.n, t]),
);
