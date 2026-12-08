"""Look-through sastav (sektori, regioni, valute, top pozicije) za javnu listu UCITS ETF-ova.

Privatnost: uvek obrađuje celu javnu listu od 35 UCITS ETF-ova iz public_instruments.json,
nikad samo ETF-ove iz portfolija korisnika.
Izvori: zvanični fajlovi izdavača (iShares CSV, Vanguard UCITS portfoliji) sa datumom,
a Yahoo Finance top 10 služi isključivo kao rezerva kada zvanični izvor nije dostupan.
"""
from __future__ import annotations

import csv
import io
import json
import re
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any

import data_quality

TIMEOUT = 12
UA = "Mozilla/5.0 (compatible; FinNews/2.0; +https://andjela-aleksandric.github.io/finnews/)"

# Mapiranje iShares UCITS ETF-ova na zvanični product ID (deljeno između klasa istog fonda).
ISHARES_PRODUCTS: dict[str, tuple[str, str, str]] = {
    # ticker: (product_id, slug, file_name)
    "EUNL.DE": ("251882", "ishares-msci-world-ucits-etf-acc-fund", "SWDA_holdings"),
    "IWDA.AS": ("251882", "ishares-msci-world-ucits-etf-acc-fund", "SWDA_holdings"),
    "IUSQ.DE": ("251850", "ishares-msci-acwi-ucits-etf", "SSAC_holdings"),
    "SXR8.DE": ("253743", "ishares-sp-500-b-ucits-etf-acc-fund", "CSPX_holdings"),
    "CSPX.L": ("253743", "ishares-sp-500-b-ucits-etf-acc-fund", "CSPX_holdings"),
    "SXRV.DE": ("253741", "ishares-nasdaq-100-ucits-etf", "CNDX_holdings"),
    "IS3N.DE": ("264659", "ishares-msci-emerging-markets-imi-ucits-etf", "EIMI_holdings"),
    "EIMI.L": ("264659", "ishares-msci-emerging-markets-imi-ucits-etf", "EIMI_holdings"),
    "EUNK.DE": ("251861", "ishares-msci-europe-ucits-etf-acc-fund", "SMEA_holdings"),
    "EXSA.DE": ("251931", "ishares-stoxx-europe-600-ucits-etf-de-fund", "EXSA_holdings"),
    "EUN2.DE": ("251783", "ishares-euro-stoxx-50-ucits-etf-inc-fund", "EUE_holdings"),
    "IUSN.DE": ("296576", "ishares-msci-world-small-cap-ucits-etf", "WSML_holdings"),
    "QDVE.DE": ("280510", "ishares-sp-500-information-technology-sector-ucits-etf", "IUIT_holdings"),
    "IQQH.DE": ("251911", "ishares-global-clean-energy-ucits-etf", "INRG_holdings"),
    "EUNA.DE": ("291770", "ishares-core-global-aggregate-bond-ucits-etf", "AGGG_holdings"),
}

# Mapiranje Vanguard UCITS ETF-ova na zvanični Vanguard portId (IE UCITS).
VANGUARD_PORT_IDS: dict[str, str] = {
    "VWCE.DE": "9679",
    "VWRL.AS": "9505",
    "VWRA.L": "9679",
    "VUAA.DE": "9694",
    "VUSA.DE": "9503",
    "VFEA.DE": "9678",
    "VHYL.AS": "9506",
    "VAGF.DE": "9443",
}

# Region i osnovna valuta na osnovu zemlje izdavaoca u holdings fajlu.
COUNTRY_TO_REGION: dict[str, str] = {
    "united states": "US",
    "usa": "US",
    "us": "US",
    "canada": "North America (ex-US)",
    "united kingdom": "Europe",
    "germany": "Europe",
    "france": "Europe",
    "netherlands": "Europe",
    "switzerland": "Europe",
    "sweden": "Europe",
    "denmark": "Europe",
    "spain": "Europe",
    "italy": "Europe",
    "ireland": "Europe",
    "belgium": "Europe",
    "finland": "Europe",
    "norway": "Europe",
    "austria": "Europe",
    "portugal": "Europe",
    "luxembourg": "Europe",
    "japan": "Developed Asia",
    "australia": "Developed Asia",
    "hong kong": "Developed Asia",
    "singapore": "Developed Asia",
    "new zealand": "Developed Asia",
    "israel": "Developed Asia",
    "china": "Emerging",
    "taiwan": "Emerging",
    "india": "Emerging",
    "korea (south)": "Emerging",
    "south korea": "Emerging",
    "brazil": "Emerging",
    "saudi arabia": "Emerging",
    "south africa": "Emerging",
    "mexico": "Emerging",
    "indonesia": "Emerging",
    "thailand": "Emerging",
    "malaysia": "Emerging",
    "poland": "Emerging",
    "turkey": "Emerging",
    "united arab emirates": "Emerging",
}

COUNTRY_TO_CURRENCY: dict[str, str] = {
    "united states": "USD",
    "usa": "USD",
    "us": "USD",
    "canada": "CAD",
    "united kingdom": "GBP",
    "germany": "EUR",
    "france": "EUR",
    "netherlands": "EUR",
    "spain": "EUR",
    "italy": "EUR",
    "ireland": "EUR",
    "belgium": "EUR",
    "finland": "EUR",
    "austria": "EUR",
    "portugal": "EUR",
    "luxembourg": "EUR",
    "switzerland": "CHF",
    "sweden": "SEK",
    "denmark": "DKK",
    "norway": "NOK",
    "japan": "JPY",
    "australia": "AUD",
    "hong kong": "HKD",
    "singapore": "SGD",
    "china": "HKD",
    "taiwan": "TWD",
    "india": "INR",
    "korea (south)": "KRW",
    "south korea": "KRW",
    "brazil": "BRL",
}

# Rezervna geografska i valutna struktura po kategoriji indeksa (samo kad zvanični holdings fajl nije dostupan).
FALLBACK_PROFILE_BY_SECTOR: dict[str, dict[str, dict[str, float]]] = {
    "US large-cap": {"regions": {"US": 1.0}, "currencies": {"USD": 1.0}},
    "Nasdaq 100": {"regions": {"US": 0.97, "Europe": 0.03}, "currencies": {"USD": 1.0}},
    "Technology": {"regions": {"US": 1.0}, "currencies": {"USD": 1.0}},
    "Semiconductors": {"regions": {"US": 0.78, "Developed Asia": 0.12, "Europe": 0.10}, "currencies": {"USD": 0.80, "TWD": 0.10, "EUR": 0.10}},
    "Global equity": {
        "regions": {"US": 0.65, "Europe": 0.15, "Developed Asia": 0.10, "Emerging": 0.07, "Other": 0.03},
        "currencies": {"USD": 0.65, "EUR": 0.08, "JPY": 0.06, "GBP": 0.04, "CHF": 0.03, "Other": 0.14},
    },
    "Europe equity": {
        "regions": {"Europe": 1.0},
        "currencies": {"EUR": 0.52, "GBP": 0.22, "CHF": 0.14, "SEK": 0.05, "DKK": 0.05, "Other": 0.02},
    },
    "Eurozone equity": {"regions": {"Europe": 1.0}, "currencies": {"EUR": 1.0}},
    "Emerging markets": {
        "regions": {"Emerging": 0.98, "Other": 0.02},
        "currencies": {"HKD": 0.28, "TWD": 0.19, "INR": 0.19, "KRW": 0.11, "USD": 0.06, "Other": 0.17},
    },
    "Small-cap": {"regions": {"US": 0.62, "Europe": 0.16, "Developed Asia": 0.14, "Other": 0.08}, "currencies": {"USD": 0.62, "EUR": 0.08, "JPY": 0.11, "GBP": 0.06, "Other": 0.13}},
    "Dividend": {"regions": {"US": 0.50, "Europe": 0.28, "Developed Asia": 0.14, "Emerging": 0.08}, "currencies": {"USD": 0.50, "EUR": 0.15, "GBP": 0.08, "CHF": 0.05, "JPY": 0.08, "Other": 0.14}},
    "Clean energy": {"regions": {"US": 0.45, "Europe": 0.28, "Emerging": 0.20, "Developed Asia": 0.07}, "currencies": {"USD": 0.45, "EUR": 0.20, "HKD": 0.15, "Other": 0.20}},
    "Bonds": {"regions": {"US": 0.45, "Europe": 0.30, "Developed Asia": 0.15, "Other": 0.10}, "currencies": {"EUR": 1.0}},  # EUR Hedged
    "Money market": {"regions": {"Europe": 1.0}, "currencies": {"EUR": 1.0}},
    "Gold": {"regions": {"Global": 1.0}, "currencies": {"USD": 1.0}},
}


def _normalize_weights(weights: dict[str, float], top_n: int = 12) -> dict[str, float]:
    clean = {k: v for k, v in weights.items() if v and v > 0}
    tot = sum(clean.values())
    if tot <= 0:
        return {}
    items = sorted(clean.items(), key=lambda x: -x[1])
    head = items[:top_n]
    rest = sum(v for _, v in items[top_n:])
    out = {k: round(v / tot, 4) for k, v in head}
    if rest > 0:
        out["Other"] = round(out.get("Other", 0.0) + rest / tot, 4)
    return out


def _parse_float(raw: str | float | int | None) -> float | None:
    if raw is None:
        return None
    if isinstance(raw, (int, float)):
        return float(raw)
    s = str(raw).strip().replace("%", "").replace(",", "")
    if not s or s in ("-", "N/A", "nan"):
        return None
    try:
        return float(s)
    except ValueError:
        return None


def parse_ishares_csv(text: str, source_label: str = "iShares official holdings CSV") -> dict[str, Any] | None:
    """Parsira zvanični iShares holdings CSV u sektore, regione, valute i top 25 pozicija."""
    lines = text.splitlines()
    as_of: str | None = None
    header_idx: int | None = None

    for idx, line in enumerate(lines[:25]):
        low = line.lower()
        if "fund holdings as of" in low or "as of" in low:
            m = re.search(r"(\d{1,2}[-/\s][A-Za-z]{3}[-/\s]\d{4}|\d{4}-\d{2}-\d{2}|[A-Za-z]{3}\s+\d{1,2},?\s+\d{4})", line)
            if m:
                as_of = m.group(1).strip()
        if ("ticker" in low or "issuer ticker" in low) and "name" in low and ("weight" in low or "gewichtung" in low):
            header_idx = idx
            break

    if header_idx is None:
        return None

    reader = csv.DictReader(io.StringIO("\n".join(lines[header_idx:])))
    sectors: dict[str, float] = {}
    regions: dict[str, float] = {}
    currencies: dict[str, float] = {}
    holdings: list[dict[str, Any]] = []
    total_w = 0.0

    for row in reader:
        if not row:
            continue
        asset_cls = (row.get("Asset Class") or row.get("Anlageklasse") or "").strip().lower()
        if asset_cls and any(skip in asset_cls for skip in ("cash", "futures", "fx", "money market", "derivatives")):
            continue
        w_pct = _parse_float(row.get("Weight (%)") or row.get("Gewichtung (%)"))
        if w_pct is None or w_pct <= 0:
            continue
        w = w_pct / 100.0
        total_w += w

        ticker = (row.get("Ticker") or row.get("Issuer Ticker") or "").strip()
        name = (row.get("Name") or "").strip()
        sector = (row.get("Sector") or row.get("Sektor") or "").strip()
        location = (row.get("Location") or row.get("Standort") or "").strip()
        ccy = (row.get("Market Currency") or row.get("Currency") or row.get("Währung") or "").strip().upper()

        if sector and sector != "-":
            sectors[sector] = sectors.get(sector, 0.0) + w
        loc_key = location.lower()
        reg = COUNTRY_TO_REGION.get(loc_key, "Other") if location else "Other"
        regions[reg] = regions.get(reg, 0.0) + w

        if not ccy or len(ccy) != 3:
            ccy = COUNTRY_TO_CURRENCY.get(loc_key, "Other")
        currencies[ccy] = currencies.get(ccy, 0.0) + w

        if name:
            holdings.append({
                "t": ticker,
                "n": name,
                "w": round(w, 5),
                "s": sector,
                "c": ccy,
                "r": reg,
            })

    if not holdings or total_w < 0.05:
        return None

    holdings.sort(key=lambda x: -x["w"])
    return {
        "source": source_label,
        "as_of": as_of or date.today().isoformat(),
        "coverage": round(min(1.0, total_w), 4),
        "holdings_count": len(holdings),
        "sectors": _normalize_weights(sectors),
        "regions": _normalize_weights(regions),
        "currencies": _normalize_weights(currencies),
        "top_holdings": holdings[:25],
        "stale": False,
    }


def parse_vanguard_holdings(payload: dict[str, Any] | list[dict[str, Any]], source_label: str = "Vanguard official holdings") -> dict[str, Any] | None:
    """Parsira zvanični Vanguard UCITS JSON odgovor pozicija."""
    rows = payload if isinstance(payload, list) else (payload.get("fund", {}).get("entity") or payload.get("holdings") or [])
    if not isinstance(rows, list) or not rows:
        return None

    as_of = None
    if isinstance(payload, dict):
        as_of = payload.get("asOfDate") or payload.get("as_of")

    sectors: dict[str, float] = {}
    regions: dict[str, float] = {}
    currencies: dict[str, float] = {}
    holdings: list[dict[str, Any]] = []
    total_w = 0.0

    raw_weights = [
        _parse_float(row.get("percentWeight") or row.get("weight") or row.get("marketValuePercent"))
        for row in rows
        if isinstance(row, dict)
    ]
    is_percent = sum(x for x in raw_weights if x and x > 0) > 1.5

    for row in rows:
        if not isinstance(row, dict):
            continue
        w_pct = _parse_float(row.get("percentWeight") or row.get("weight") or row.get("marketValuePercent"))
        if w_pct is None or w_pct <= 0:
            continue
        w = w_pct / 100.0 if is_percent else w_pct
        total_w += w
        ticker = str(row.get("ticker") or row.get("symbol") or "").strip()
        name = str(row.get("longName") or row.get("shortName") or row.get("name") or "").strip()
        sector = str(row.get("sectorName") or row.get("sector") or "").strip()
        country = str(row.get("countryName") or row.get("country") or "").strip()
        ccy = str(row.get("currencyCode") or row.get("currency") or "").strip().upper()

        if sector:
            sectors[sector] = sectors.get(sector, 0.0) + w
        loc_key = country.lower()
        reg = COUNTRY_TO_REGION.get(loc_key, "Other") if country else "Other"
        regions[reg] = regions.get(reg, 0.0) + w
        if not ccy or len(ccy) != 3:
            ccy = COUNTRY_TO_CURRENCY.get(loc_key, "Other")
        currencies[ccy] = currencies.get(ccy, 0.0) + w
        if name:
            holdings.append({"t": ticker, "n": name, "w": round(w, 5), "s": sector, "c": ccy, "r": reg})

    if not holdings or total_w < 0.05:
        return None

    holdings.sort(key=lambda x: -x["w"])
    return {
        "source": source_label,
        "as_of": str(as_of or date.today().isoformat())[:10],
        "coverage": round(min(1.0, total_w), 4),
        "holdings_count": len(holdings),
        "sectors": _normalize_weights(sectors),
        "regions": _normalize_weights(regions),
        "currencies": _normalize_weights(currencies),
        "top_holdings": holdings[:25],
        "stale": False,
    }


def _http_get(url: str) -> str | None:
    try:
        import requests
        r = requests.get(url, headers={"User-Agent": UA}, timeout=TIMEOUT)
        if r.status_code != 200:
            return None
        return r.text
    except Exception:  # noqa: BLE001
        return None


def fetch_ishares_holdings(ticker: str) -> dict[str, Any] | None:
    meta = ISHARES_PRODUCTS.get(ticker)
    if not meta:
        return None
    pid, slug, fname = meta
    urls = [
        f"https://www.ishares.com/uk/individual/en/products/{pid}/{slug}/1506575576011.ajax?fileType=csv&fileName={fname}&dataType=fund",
        f"https://www.ishares.com/de/privatanleger/de/produkte/{pid}/{slug}/1478358465952.ajax?fileType=csv&fileName={fname}&dataType=fund",
    ]
    for url in urls:
        txt = _http_get(url)
        if txt and not txt.lstrip().startswith("<!doctype"):
            parsed = parse_ishares_csv(txt)
            if parsed:
                return parsed
    return None


def fetch_vanguard_holdings(ticker: str) -> dict[str, Any] | None:
    pid = VANGUARD_PORT_IDS.get(ticker)
    if not pid:
        return None
    url = f"https://www.ie.vanguard/api/product/fund/{pid}/holdings"
    txt = _http_get(url)
    if not txt:
        return None
    try:
        return parse_vanguard_holdings(json.loads(txt))
    except ValueError:
        return None


def fallback_yahoo_holdings(
    ticker: str,
    sector_label: str,
    yh_holdings: list[tuple[str, str, float]] | None,
    yh_sectors: dict[str, float] | None,
) -> dict[str, Any]:
    """Rezervni look-through iz Yahoo Finance top-10 pozicija + indeksnog profila."""
    prof = FALLBACK_PROFILE_BY_SECTOR.get(sector_label) or FALLBACK_PROFILE_BY_SECTOR["Global equity"]
    top_h = []
    cov = 0.0
    for tk, name, w in (yh_holdings or [])[:15]:
        if w and w > 0:
            cov += float(w)
            top_h.append({"t": tk, "n": name, "w": round(float(w), 5), "s": "", "c": "", "r": ""})
    sectors = _normalize_weights(yh_sectors or {}) if yh_sectors else {sector_label or "Equity": 1.0}
    return {
        "source": "Yahoo Finance (top 10 fallback)",
        "as_of": date.today().isoformat(),
        "coverage": round(min(1.0, cov), 4) if cov > 0 else 0.0,
        "holdings_count": len(top_h),
        "sectors": sectors,
        "regions": dict(prof["regions"]),
        "currencies": dict(prof["currencies"]),
        "top_holdings": top_h,
        "stale": False,
    }


def _load_prev_snapshot() -> dict[str, dict[str, Any]]:
    snap = data_quality.snapshot_dir() / "etf_lookthrough.json"
    if not snap.exists():
        return {}
    try:
        doc = json.loads(snap.read_text(encoding="utf-8"))
        return doc.get("etfs") if isinstance(doc, dict) and isinstance(doc.get("etfs"), dict) else {}
    except (OSError, ValueError):
        return {}


def collect_ucits_lookthrough(
    con=None,
    allow_network: bool = True,
    yh_holdings_map: dict[str, list[tuple[str, str, float]]] | None = None,
    yh_sectors_map: dict[str, dict[str, float]] | None = None,
) -> dict[str, Any]:
    """Gradi javni etf_lookthrough.json za svih 35 UCITS ETF-ova iz public_instruments.json."""
    pub = json.loads((data_quality.ROOT / "public_instruments.json").read_text(encoding="utf-8"))
    ucits = pub.get("ucits_etfs") or []
    prev = _load_prev_snapshot()
    yh_h = yh_holdings_map or {}
    yh_s = yh_sectors_map or {}

    # Keš po fondu (npr. EUNL.DE i IWDA.AS dele isti iShares product ID)
    fund_cache: dict[str, dict[str, Any] | None] = {}
    etfs_out: dict[str, dict[str, Any]] = {}
    official_count = 0

    for item in ucits:
        tk = item["ticker"]
        sec_label = item.get("sector") or "Global equity"
        entry: dict[str, Any] | None = None

        if allow_network:
            if tk in ISHARES_PRODUCTS:
                key = f"ishares:{ISHARES_PRODUCTS[tk][0]}"
                if key not in fund_cache:
                    fund_cache[key] = fetch_ishares_holdings(tk)
                if fund_cache[key]:
                    entry = dict(fund_cache[key])
                    official_count += 1
            elif tk in VANGUARD_PORT_IDS:
                key = f"vanguard:{VANGUARD_PORT_IDS[tk]}"
                if key not in fund_cache:
                    fund_cache[key] = fetch_vanguard_holdings(tk)
                if fund_cache[key]:
                    entry = dict(fund_cache[key])
                    official_count += 1

        # Ako zvanični izvor nije vratio svež fajl, zadrži prethodni zvanični snapshot sa oznakom stale=True
        if entry is None and tk in prev and "official" in str(prev[tk].get("source", "")).lower():
            entry = dict(prev[tk])
            entry["stale"] = True
            entry["stale_reason"] = "zvanični holdings fajl trenutno nije dostupan"
        elif entry is None:
            entry = fallback_yahoo_holdings(tk, sec_label, yh_h.get(tk), yh_s.get(tk))

        entry["name"] = item.get("name", tk)
        entry["category"] = sec_label
        etfs_out[tk] = entry

    now_iso = datetime.now(timezone.utc).isoformat(timespec="seconds")
    prov = data_quality.make_provenance(
        "iShares, Vanguard (Yahoo Finance fallback)",
        now_iso,
        stale=False,
    )
    return {
        "provenance": prov,
        "count": len(etfs_out),
        "official_count": official_count,
        "etfs": etfs_out,
    }
