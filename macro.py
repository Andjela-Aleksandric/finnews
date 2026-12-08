"""Makroekonomski pokazatelji i kalendar centralnih banaka iz javnih zvaničnih izvora.

Svi izvori su besplatni i javni (ECB Data Portal, FRED, Narodna banka Srbije).
Ako spoljni izvor ne odgovori, zadržava se poslednji ispravan podatak iz lokalnog
snapshota uz jasnu oznaku kašnjenja (stale=True).
"""
from __future__ import annotations

import csv
import io
import json
import re
import urllib.request
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import data_quality

TIMEOUT = 12
UA = "FinNews/2.0 (+https://andjela-aleksandric.github.io/finnews/)"

# Zvanični datumi sednica monetarne politike za 2026. (ECB, Fed FOMC, NBS Izvršni odbor).
# Izvori: ecb.europa.eu, federalreserve.gov, nbs.rs
CENTRAL_BANK_DATES: list[tuple[str, str, str, str, str]] = [
    # (ISO datum, entitet, naslov_sr, naslov_en, izvor)
    ("2026-01-28", "Fed", "Odluka Fed-a o kamatnoj stopi (FOMC)", "Fed interest rate decision (FOMC)", "Federal Reserve"),
    ("2026-02-05", "ECB", "Odluka ECB-a o kamatnim stopama", "ECB monetary policy decision", "ECB"),
    ("2026-02-12", "NBS", "Sednica Izvršnog odbora NBS o referentnoj stopi", "NBS Executive Board rate decision", "NBS"),
    ("2026-03-12", "NBS", "Sednica Izvršnog odbora NBS o referentnoj stopi", "NBS Executive Board rate decision", "NBS"),
    ("2026-03-18", "Fed", "Odluka Fed-a o kamatnoj stopi (FOMC)", "Fed interest rate decision (FOMC)", "Federal Reserve"),
    ("2026-03-19", "ECB", "Odluka ECB-a o kamatnim stopama", "ECB monetary policy decision", "ECB"),
    ("2026-04-09", "NBS", "Sednica Izvršnog odbora NBS o referentnoj stopi", "NBS Executive Board rate decision", "NBS"),
    ("2026-04-29", "Fed", "Odluka Fed-a o kamatnoj stopi (FOMC)", "Fed interest rate decision (FOMC)", "Federal Reserve"),
    ("2026-04-30", "ECB", "Odluka ECB-a o kamatnim stopama", "ECB monetary policy decision", "ECB"),
    ("2026-05-14", "NBS", "Sednica Izvršnog odbora NBS o referentnoj stopi", "NBS Executive Board rate decision", "NBS"),
    ("2026-06-11", "ECB", "Odluka ECB-a o kamatnim stopama", "ECB monetary policy decision", "ECB"),
    ("2026-06-11", "NBS", "Sednica Izvršnog odbora NBS o referentnoj stopi", "NBS Executive Board rate decision", "NBS"),
    ("2026-06-17", "Fed", "Odluka Fed-a o kamatnoj stopi (FOMC)", "Fed interest rate decision (FOMC)", "Federal Reserve"),
    ("2026-07-09", "NBS", "Sednica Izvršnog odbora NBS o referentnoj stopi", "NBS Executive Board rate decision", "NBS"),
    ("2026-07-23", "ECB", "Odluka ECB-a o kamatnim stopama", "ECB monetary policy decision", "ECB"),
    ("2026-07-29", "Fed", "Odluka Fed-a o kamatnoj stopi (FOMC)", "Fed interest rate decision (FOMC)", "Federal Reserve"),
    ("2026-08-13", "NBS", "Sednica Izvršnog odbora NBS o referentnoj stopi", "NBS Executive Board rate decision", "NBS"),
    ("2026-09-10", "ECB", "Odluka ECB-a o kamatnim stopama", "ECB monetary policy decision", "ECB"),
    ("2026-09-10", "NBS", "Sednica Izvršnog odbora NBS o referentnoj stopi", "NBS Executive Board rate decision", "NBS"),
    ("2026-09-16", "Fed", "Odluka Fed-a o kamatnoj stopi (FOMC)", "Fed interest rate decision (FOMC)", "Federal Reserve"),
    ("2026-10-08", "NBS", "Sednica Izvršnog odbora NBS o referentnoj stopi", "NBS Executive Board rate decision", "NBS"),
    ("2026-10-28", "Fed", "Odluka Fed-a o kamatnoj stopi (FOMC)", "Fed interest rate decision (FOMC)", "Federal Reserve"),
    ("2026-10-29", "ECB", "Odluka ECB-a o kamatnim stopama", "ECB monetary policy decision", "ECB"),
    ("2026-11-12", "NBS", "Sednica Izvršnog odbora NBS o referentnoj stopi", "NBS Executive Board rate decision", "NBS"),
    ("2026-12-09", "Fed", "Odluka Fed-a o kamatnoj stopi (FOMC)", "Fed interest rate decision (FOMC)", "Federal Reserve"),
    ("2026-12-10", "NBS", "Sednica Izvršnog odbora NBS o referentnoj stopi", "NBS Executive Board rate decision", "NBS"),
    ("2026-12-17", "ECB", "Odluka ECB-a o kamatnim stopama", "ECB monetary policy decision", "ECB"),
]

# Zvanični datumi objava inflacije (US CPI, Evrozona HICP, Srbija CPI) za 2026.
MACRO_RELEASE_DATES: list[tuple[str, str, str, str, str]] = [
    ("2026-04-10", "BLS", "Inflacija u SAD (CPI)", "US CPI inflation release", "BLS"),
    ("2026-04-13", "RZS", "Inflacija u Srbiji (CPI)", "Serbia CPI inflation release", "RZS"),
    ("2026-04-17", "Eurostat", "Inflacija u evrozoni (HICP)", "Eurozone HICP inflation release", "Eurostat"),
    ("2026-05-12", "BLS", "Inflacija u SAD (CPI)", "US CPI inflation release", "BLS"),
    ("2026-05-12", "RZS", "Inflacija u Srbiji (CPI)", "Serbia CPI inflation release", "RZS"),
    ("2026-06-10", "BLS", "Inflacija u SAD (CPI)", "US CPI inflation release", "BLS"),
    ("2026-06-12", "RZS", "Inflacija u Srbiji (CPI)", "Serbia CPI inflation release", "RZS"),
    ("2026-07-14", "BLS", "Inflacija u SAD (CPI)", "US CPI inflation release", "BLS"),
    ("2026-07-13", "RZS", "Inflacija u Srbiji (CPI)", "Serbia CPI inflation release", "RZS"),
    ("2026-08-12", "BLS", "Inflacija u SAD (CPI)", "US CPI inflation release", "BLS"),
    ("2026-08-12", "RZS", "Inflacija u Srbiji (CPI)", "Serbia CPI inflation release", "RZS"),
    ("2026-09-11", "BLS", "Inflacija u SAD (CPI)", "US CPI inflation release", "BLS"),
    ("2026-09-14", "RZS", "Inflacija u Srbiji (CPI)", "Serbia CPI inflation release", "RZS"),
    ("2026-10-14", "BLS", "Inflacija u SAD (CPI)", "US CPI inflation release", "BLS"),
    ("2026-10-12", "RZS", "Inflacija u Srbiji (CPI)", "Serbia CPI inflation release", "RZS"),
    ("2026-11-12", "BLS", "Inflacija u SAD (CPI)", "US CPI inflation release", "BLS"),
    ("2026-11-12", "RZS", "Inflacija u Srbiji (CPI)", "Serbia CPI inflation release", "RZS"),
    ("2026-12-10", "BLS", "Inflacija u SAD (CPI)", "US CPI inflation release", "BLS"),
    ("2026-12-14", "RZS", "Inflacija u Srbiji (CPI)", "Serbia CPI inflation release", "RZS"),
    ("2026-12-16", "Eurostat", "Inflacija u evrozoni (HICP)", "Eurozone HICP inflation release", "Eurostat"),
]


def _http_get(url: str, timeout: int = TIMEOUT) -> str:
    headers = {"User-Agent": UA, "Accept": "text/csv,application/json,text/html,*/*"}
    try:
        import requests
        r = requests.get(url, headers=headers, timeout=timeout)
        r.raise_for_status()
        return r.text
    except ImportError:
        req = urllib.request.Request(url, headers=headers)
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.read().decode("utf-8", errors="replace")


def parse_ecb_csv(text: str) -> tuple[float, str] | None:
    """Čita poslednje validno opažanje (OBS_VALUE, TIME_PERIOD) iz ECB Data Portal CSV-a."""
    rows = list(csv.DictReader(io.StringIO(text)))
    for row in reversed(rows):
        val_s = (row.get("OBS_VALUE") or "").strip()
        period = (row.get("TIME_PERIOD") or "").strip()
        if not val_s or not period:
            continue
        try:
            return float(val_s), period
        except ValueError:
            continue
    return None


def parse_fred_csv(text: str) -> list[tuple[str, float]]:
    """Čita validne (datum, vrednost) parove iz FRED CSV serije."""
    out: list[tuple[str, float]] = []
    reader = csv.reader(io.StringIO(text))
    next(reader, None)  # zaglavlje
    for row in reader:
        if len(row) < 2:
            continue
        d, v = row[0].strip(), row[1].strip()
        if not d or not v or v == ".":
            continue
        try:
            out.append((d, float(v)))
        except ValueError:
            continue
    return out


def fetch_ecb_deposit() -> tuple[float, str] | None:
    url = "https://data-api.ecb.europa.eu/service/data/FM/D.U2.EUR.4F.KR.DFR.LEV?lastNObservations=1&format=csvdata"
    return parse_ecb_csv(_http_get(url))


def fetch_ez_hicp() -> tuple[float, str] | None:
    url = "https://data-api.ecb.europa.eu/service/data/ICP/M.U2.N.000000.4.ANR?lastNObservations=1&format=csvdata"
    return parse_ecb_csv(_http_get(url))


def fetch_de10y() -> tuple[float, str] | None:
    url = "https://data-api.ecb.europa.eu/service/data/FM/M.U2.EUR.4F.BB.U2_10Y.YLD?lastNObservations=1&format=csvdata"
    return parse_ecb_csv(_http_get(url))


def fetch_fed_range() -> tuple[float, float, str] | None:
    lo = parse_fred_csv(_http_get("https://fred.stlouisfed.org/graph/fredgraph.csv?id=DFEDTARL"))
    hi = parse_fred_csv(_http_get("https://fred.stlouisfed.org/graph/fredgraph.csv?id=DFEDTARU"))
    if not lo or not hi:
        return None
    d_lo, v_lo = lo[-1]
    d_hi, v_hi = hi[-1]
    return v_lo, v_hi, max(d_lo, d_hi)


def fetch_us_cpi_yoy() -> tuple[float, str] | None:
    pts = parse_fred_csv(_http_get("https://fred.stlouisfed.org/graph/fredgraph.csv?id=CPIAUCSL"))
    if len(pts) < 13:
        return None
    d_now, v_now = pts[-1]
    _, v_prev = pts[-13]
    if v_prev <= 0:
        return None
    return round((v_now / v_prev - 1.0) * 100.0, 2), d_now[:7]


def fetch_us10y() -> tuple[float, str] | None:
    pts = parse_fred_csv(_http_get("https://fred.stlouisfed.org/graph/fredgraph.csv?id=DGS10"))
    if not pts:
        return None
    d, v = pts[-1]
    return round(v, 2), d


def fetch_nbs_eur_rsd() -> tuple[float, str] | None:
    """Zvanični srednji kurs EUR/RSD (NBS kursna lista preko javnog JSON API-ja)."""
    raw = _http_get("https://kurs.resenje.org/api/v1/currencies/eur/rates/today")
    obj = json.loads(raw)
    val = obj.get("exchange_middle")
    dt = obj.get("date") or date.today().isoformat()
    if val is None:
        return None
    v = float(val)
    if not (90.0 < v < 150.0):
        return None
    return round(v, 4), str(dt)


def _nbs_homepage_text() -> str:
    html = _http_get("https://www.nbs.rs/en/indeks/index.html")
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", html))


def fetch_nbs_policy_rate() -> tuple[float, str] | None:
    """Referentna kamatna stopa NBS sa zvanične naslovne strane nbs.rs."""
    txt = _nbs_homepage_text()
    m = re.search(r"NBS\s+interest\s+rates\s+(\d+[,.]\d+)\s*%", txt, re.I)
    if not m:
        return None
    val = float(m.group(1).replace(",", "."))
    if not (0.0 <= val <= 25.0):
        return None
    return round(val, 2), date.today().isoformat()


def fetch_rs_cpi_yoy() -> tuple[float, str] | None:
    """Međugodišnja inflacija u Srbiji sa zvanične naslovne strane NBS."""
    txt = _nbs_homepage_text()
    m = re.search(r"Inflation\s+in\s+([A-Za-z]+)\s+(\d+[,.]\d+)\s*%", txt, re.I)
    if not m:
        return None
    val = float(m.group(2).replace(",", "."))
    if not (-5.0 <= val <= 40.0):
        return None
    return round(val, 2), f"{m.group(1)} {date.today().year}"


def _load_prev_indicators() -> dict[str, dict[str, Any]]:
    snap = data_quality.snapshot_dir() / "macro.json"
    if not snap.exists():
        return {}
    try:
        doc = json.loads(snap.read_text(encoding="utf-8"))
        return {x["id"]: x for x in doc.get("indicators", []) if isinstance(x, dict) and x.get("id")}
    except (OSError, ValueError):
        return {}


def _make_item(
    ind_id: str,
    group: str,
    label_sr: str,
    label_en: str,
    value: float | None,
    display: str | None,
    unit: str,
    obs_date: str | None,
    source: str,
    prev_map: dict[str, dict[str, Any]],
    err_reason: str | None = None,
) -> dict[str, Any]:
    now_iso = datetime.now(timezone.utc).isoformat(timespec="seconds")
    if value is not None and display is not None:
        return {
            "id": ind_id,
            "group": group,
            "label_sr": label_sr,
            "label_en": label_en,
            "value": value,
            "display": display,
            "unit": unit,
            "date": obs_date or date.today().isoformat(),
            "source": source,
            "updated_at": now_iso,
            "stale": False,
        }
    prev = prev_map.get(ind_id)
    if prev and prev.get("value") is not None:
        item = dict(prev)
        item["stale"] = True
        item["stale_reason"] = err_reason or "izvor trenutno nedostupan"
        return item
    return {
        "id": ind_id,
        "group": group,
        "label_sr": label_sr,
        "label_en": label_en,
        "value": None,
        "display": None,
        "unit": unit,
        "date": None,
        "source": source,
        "updated_at": now_iso,
        "stale": True,
        "stale_reason": err_reason or "podatak nije preuzet",
    }


def collect_macro(con=None, allow_network: bool = True) -> dict[str, Any]:
    """Prikuplja makro tabelu sa izvorima i datumima, uz automatski fallback na snapshot."""
    prev_map = _load_prev_indicators()
    now_iso = datetime.now(timezone.utc).isoformat(timespec="seconds")

    def _safe(fn):
        if not allow_network:
            return None, "mreža isključena"
        try:
            res = fn()
            return (res, None) if res is not None else (None, "prazan odgovor izvora")
        except Exception as ex:  # noqa: BLE001
            return None, str(ex)[:120]

    # DB fallback za EUR/RSD i US10Y ako javni API nije dostupan
    db_eur_rsd = None
    db_us10y = None
    if con is not None:
        try:
            r = con.execute("SELECT d, close FROM prices WHERE ticker='EURRSD=X' ORDER BY d DESC LIMIT 1").fetchone()
            if r and r["close"] and 90 < r["close"] < 150:
                db_eur_rsd = (round(float(r["close"]), 4), str(r["d"]))
            r2 = con.execute("SELECT d, close FROM prices WHERE ticker='^TNX' ORDER BY d DESC LIMIT 1").fetchone()
            if r2 and r2["close"] and 0 < r2["close"] < 20:
                db_us10y = (round(float(r2["close"]), 2), str(r2["d"]))
        except Exception:  # noqa: BLE001
            pass

    indicators: list[dict[str, Any]] = []

    # 1. ECB depozitna stopa
    res, err = _safe(fetch_ecb_deposit)
    indicators.append(_make_item(
        "ecb_deposit", "rates", "ECB depozitna stopa", "ECB Deposit Facility Rate",
        res[0] if res else None, f"{res[0]:.2f}%" if res else None, "%",
        res[1] if res else None, "ECB Data Portal", prev_map, err,
    ))

    # 2. Fed raspon referentne kamatne stope
    res, err = _safe(fetch_fed_range)
    indicators.append(_make_item(
        "fed_target", "rates", "Fed referentna stopa (raspon)", "Fed Funds Target Range",
        res[1] if res else None, f"{res[0]:.2f}% - {res[1]:.2f}%" if res else None, "%",
        res[2] if res else None, "Federal Reserve (FRED)", prev_map, err,
    ))

    # 3. NBS referentna kamatna stopa
    res, err = _safe(fetch_nbs_policy_rate)
    indicators.append(_make_item(
        "nbs_rate", "rates", "NBS referentna kamatna stopa", "NBS Key Policy Rate",
        res[0] if res else None, f"{res[0]:.2f}%" if res else None, "%",
        res[1] if res else None, "Narodna banka Srbije", prev_map, err,
    ))

    # 4. Zvanični srednji kurs EUR/RSD
    res, err = _safe(fetch_nbs_eur_rsd)
    src_rsd = "Narodna banka Srbije"
    if res is None and db_eur_rsd is not None:
        res = db_eur_rsd
        src_rsd = "Yahoo Finance (EURRSD=X)"
        err = None
    indicators.append(_make_item(
        "eur_rsd", "fx", "Zvanični srednji kurs EUR/RSD", "Official EUR/RSD Middle Rate",
        res[0] if res else None, f"{res[0]:.4f}" if res else None, "RSD",
        res[1] if res else None, src_rsd, prev_map, err,
    ))

    # 5. Inflacija u SAD (CPI YoY)
    res, err = _safe(fetch_us_cpi_yoy)
    indicators.append(_make_item(
        "us_cpi", "inflation", "Inflacija u SAD (CPI g/g)", "US CPI Inflation (YoY)",
        res[0] if res else None, f"{res[0]:.2f}%" if res else None, "%",
        res[1] if res else None, "BLS (FRED)", prev_map, err,
    ))

    # 6. Inflacija u evrozoni (HICP YoY)
    res, err = _safe(fetch_ez_hicp)
    indicators.append(_make_item(
        "ez_hicp", "inflation", "Inflacija u evrozoni (HICP g/g)", "Eurozone HICP Inflation (YoY)",
        res[0] if res else None, f"{res[0]:.2f}%" if res else None, "%",
        res[1] if res else None, "ECB / Eurostat", prev_map, err,
    ))

    # 7. Inflacija u Srbiji (CPI YoY)
    res, err = _safe(fetch_rs_cpi_yoy)
    indicators.append(_make_item(
        "rs_cpi", "inflation", "Inflacija u Srbiji (CPI g/g)", "Serbia CPI Inflation (YoY)",
        res[0] if res else None, f"{res[0]:.2f}%" if res else None, "%",
        res[1] if res else None, "Narodna banka Srbije / RZS", prev_map, err,
    ))

    # 8. Prinos na američku 10-godišnju obveznicu
    res, err = _safe(fetch_us10y)
    src_us10 = "U.S. Treasury (FRED)"
    if res is None and db_us10y is not None:
        res = db_us10y
        src_us10 = "Yahoo Finance (^TNX)"
        err = None
    indicators.append(_make_item(
        "us10y", "yields", "SAD 10G obveznica", "US 10Y Treasury Yield",
        res[0] if res else None, f"{res[0]:.2f}%" if res else None, "%",
        res[1] if res else None, src_us10, prev_map, err,
    ))

    # 9. Prinos na nemačku 10-godišnju obveznicu
    res, err = _safe(fetch_de10y)
    indicators.append(_make_item(
        "de10y", "yields", "Evrozona 10G obveznica", "Eurozone 10Y Bond Yield",
        res[0] if res else None, f"{res[0]:.2f}%" if res else None, "%",
        res[1] if res else None, "ECB Data Portal", prev_map, err,
    ))

    any_live = any(x["value"] is not None and not x["stale"] for x in indicators)
    any_stale = any(x["stale"] for x in indicators)
    prov = data_quality.make_provenance(
        "ECB, Fed (FRED), NBS",
        now_iso,
        stale=(not any_live) or any_stale,
        stale_reason="deo makro izvora kasni ili je nedostupan" if any_stale else None,
    )
    return {
        "provenance": prov,
        "indicators": indicators,
        "calendar": upcoming_macro_events(days=30),
    }


def upcoming_macro_events(days: int = 14, ref_date: date | None = None) -> list[dict[str, Any]]:
    """Vraća zvanične događaje centralnih banaka i makro objava u narednih `days` dana."""
    start = ref_date or date.today()
    end = start + timedelta(days=days)
    s_iso, e_iso = start.isoformat(), end.isoformat()
    events: list[dict[str, Any]] = []
    for dt, entity, sr, en, src in CENTRAL_BANK_DATES:
        if s_iso <= dt <= e_iso:
            events.append({"d": dt, "kind": "cb", "entity": entity, "title_sr": sr, "title_en": en, "source": src})
    for dt, entity, sr, en, src in MACRO_RELEASE_DATES:
        if s_iso <= dt <= e_iso:
            events.append({"d": dt, "kind": "macro", "entity": entity, "title_sr": sr, "title_en": en, "source": src})
    events.sort(key=lambda x: (x["d"], x["kind"], x["entity"]))
    return events
