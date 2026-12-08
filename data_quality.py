"""Otpornost izvora, čuvanje poslednjeg ispravnog izlaza i provera kvaliteta podataka pre objave."""
from __future__ import annotations

import argparse
import json
import math
import os
import sys
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any

import db

ROOT = Path(__file__).resolve().parent
PUBLIC_INSTRUMENTS_PATH = ROOT / "public_instruments.json"


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def is_stale_date(day_iso: str | None, max_age_days: int = 5) -> bool:
    if not day_iso:
        return True
    try:
        d = date.fromisoformat(str(day_iso)[:10])
    except ValueError:
        return True
    return (date.today() - d).days > max_age_days


def make_provenance(
    source: str,
    updated_at: str | None,
    stale: bool = False,
    stale_reason: str | None = None,
) -> dict[str, Any]:
    out: dict[str, Any] = {
        "source": source,
        "updated_at": updated_at or utc_now_iso(),
        "stale": bool(stale),
    }
    if stale and stale_reason:
        out["stale_reason"] = stale_reason
    return out


def snapshot_dir() -> Path:
    return db.DATA_DIR / "snapshots"


def atomic_write_text(path: Path, text: str) -> int:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f".{path.name}.tmp.{os.getpid()}")
    tmp.write_text(text, encoding="utf-8")
    os.replace(tmp, path)
    return path.stat().st_size


def atomic_write_json(path: Path, obj: Any) -> int:
    raw = json.dumps(obj, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    return atomic_write_text(path, raw)


def save_snapshot(rel_name: str, obj: Any) -> Path:
    dest = snapshot_dir() / rel_name
    atomic_write_json(dest, obj)
    return dest


def restore_snapshot(
    rel_name: str,
    out_dir: Path,
    source: str,
    reason: str,
) -> dict[str, Any] | None:
    """Vraća poslednji ispravan snapshot u out_dir i označava kašnjenje (stale=True)."""
    src = snapshot_dir() / rel_name
    if not src.exists():
        return None
    try:
        payload = json.loads(src.read_text(encoding="utf-8"), parse_constant=_reject_constant)
    except (OSError, ValueError):
        return None
    prev_updated = None
    if isinstance(payload, dict) and "provenance" in payload:
        prev_prov = payload.get("provenance") if isinstance(payload.get("provenance"), dict) else {}
        prev_updated = prev_prov.get("updated_at")
        payload["provenance"] = make_provenance(source, prev_updated, stale=True, stale_reason=reason)
    elif isinstance(payload, dict):
        dates = [v.get("at") for v in payload.values() if isinstance(v, dict) and v.get("at")]
        prev_updated = max(dates) if dates else None
    atomic_write_json(out_dir / rel_name, payload)
    return make_provenance(source, prev_updated, stale=True, stale_reason=reason)


def _reject_constant(value: str) -> Any:
    raise ValueError(f"Non-finite JSON constant: {value}")


def _load_strict_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"), parse_constant=_reject_constant)


def load_public_sets() -> tuple[set[str], set[str], set[str]]:
    data = json.loads(PUBLIC_INSTRUMENTS_PATH.read_text(encoding="utf-8"))
    instruments = {
        x["ticker"]
        for k in ("ucits_etfs", "us_etfs", "eu_stocks", "us_core_stocks", "themed_stocks")
        for x in data.get(k, [])
    }
    ucits = {x["ticker"] for x in data.get("ucits_etfs", [])}
    core = {x["ticker"] for x in data.get("markets", [])} | set(data.get("extra_price_series", []))
    return instruments, ucits, core


def _validate_price_series(name: str, series_map: dict[str, Any], allowed: set[str], errors: list[str]) -> None:
    if not isinstance(series_map, dict):
        errors.append(f"{name}: očekivan objekat sa serijama cena")
        return
    extra = sorted(set(series_map.keys()) - allowed)
    if extra:
        errors.append(f"{name}: nedozvoljeni tikeri van javne liste: {extra[:10]}")
    for ticker, item in series_map.items():
        if not isinstance(item, dict):
            errors.append(f"{name}[{ticker}]: neispravan format serije")
            continue
        dates = item.get("d")
        closes = item.get("c")
        if not isinstance(dates, list) or not isinstance(closes, list) or not closes or len(dates) != len(closes):
            errors.append(f"{name}[{ticker}]: neusaglašena ili prazna serija (d/c)")
            continue
        if not item.get("src") or not item.get("at"):
            errors.append(f"{name}[{ticker}]: nedostaju izvor (src) ili vreme (at)")
        for val in closes:
            if not isinstance(val, (int, float)) or isinstance(val, bool) or not math.isfinite(val) or val <= 0:
                errors.append(f"{name}[{ticker}]: neispravna cena ({val})")
                break


def validate_export_dir(
    data_dir: Path,
    *,
    min_stocks: int = 1,
    min_prices: int = 1,
    min_news: int = 0,
) -> tuple[bool, list[str], dict[str, Any]]:
    """Proverava kompletan izvoz pre objave: šemu, opsege, odsustvo NaN, metapodatke i privatnost."""
    errors: list[str] = []
    summary: dict[str, Any] = {}
    pub_instruments, pub_ucits, pub_core = load_public_sets()

    required = [
        "meta.json",
        "periods.json",
        "news/recent.json",
        "stocks.json",
        "prices.json",
        "prices_all.json",
        "research.json",
    ]
    loaded: dict[str, Any] = {}
    for rel in required:
        p = data_dir / rel
        if not p.exists():
            errors.append(f"nedostaje obavezan fajl: {rel}")
            continue
        try:
            loaded[rel] = _load_strict_json(p)
        except Exception as ex:  # noqa: BLE001
            errors.append(f"{rel}: neispravan JSON ili NaN/Infinity ({ex})")

    if errors:
        return False, errors, summary

    # 1) meta.json
    meta = loaded["meta.json"]
    if not isinstance(meta, dict):
        errors.append("meta.json: nije objekat")
    else:
        if "data_repo" in meta:
            errors.append("meta.json: ne sme da sadrži data_repo")
        if not meta.get("generated"):
            errors.append("meta.json: nedostaje generated")
        if not isinstance(meta.get("datasets"), dict):
            errors.append("meta.json: nedostaje datasets provenance mapa")
        else:
            for ds_key in ("news", "stocks", "prices", "research"):
                ds = meta["datasets"].get(ds_key)
                if not isinstance(ds, dict) or not ds.get("source") or not ds.get("updated_at") or "stale" not in ds:
                    errors.append(f"meta.json: nepotpun provenance za datasets.{ds_key}")
        tk_news = meta.get("ticker_news") or {}
        extra_tk = sorted(set(tk_news.keys()) - pub_instruments)
        if extra_tk:
            errors.append(f"meta.json: ticker_news sadrži tikere van javne liste: {extra_tk[:10]}")
        for m in meta.get("markets") or []:
            if not isinstance(m, dict) or not m.get("source") or not m.get("updated_at"):
                errors.append(f"meta.json: tržišni indikator bez source/updated_at ({m})")
                break

    # 2) stocks.json
    stocks_doc = loaded["stocks.json"]
    stock_rows = stocks_doc.get("stocks") if isinstance(stocks_doc, dict) else None
    xetra_tickers: set[str] = set()
    if not isinstance(stock_rows, list):
        errors.append("stocks.json: stocks mora biti lista")
    else:
        prov = stocks_doc.get("provenance")
        if not isinstance(prov, dict) or not prov.get("source") or not prov.get("updated_at") or "stale" not in prov:
            errors.append("stocks.json: nedostaje top-level provenance")
        if len(stock_rows) < min_stocks:
            errors.append(f"stocks.json: premalo instrumenata ({len(stock_rows)} < {min_stocks})")
        seen_s: set[str] = set()
        for row in stock_rows:
            tk = row.get("ticker")
            if not tk or tk not in pub_instruments:
                errors.append(f"stocks.json: tiker van javne liste ({tk})")
                continue
            seen_s.add(tk)
            px = row.get("price")
            if not isinstance(px, (int, float)) or isinstance(px, bool) or not math.isfinite(px) or px <= 0:
                errors.append(f"stocks.json[{tk}]: neispravna cena ({px})")
            if not row.get("source") or not row.get("updated_at"):
                errors.append(f"stocks.json[{tk}]: nedostaje source ili updated_at")
            r1d = row.get("r1d")
            if r1d is not None and (not isinstance(r1d, (int, float)) or r1d < -0.99 or r1d > 10.0):
                errors.append(f"stocks.json[{tk}]: dnevna promena van opsega ({r1d})")
            x = row.get("xetra")
            if isinstance(x, dict) and x.get("t"):
                xetra_tickers.add(x["t"])
        summary["stocks"] = len(seen_s)
        summary["ucits_etfs"] = len(seen_s & pub_ucits)

    # 3) prices.json i prices_all.json
    prices_small = loaded["prices.json"]
    prices_all = loaded["prices_all.json"]
    _validate_price_series("prices.json", prices_small, pub_core, errors)
    _validate_price_series("prices_all.json", prices_all, pub_instruments | pub_core | xetra_tickers, errors)
    if isinstance(prices_small, dict) and len(prices_small) < min_prices:
        errors.append(f"prices.json: premalo serija ({len(prices_small)} < {min_prices})")
    summary["prices"] = len(prices_small) if isinstance(prices_small, dict) else 0
    summary["prices_all"] = len(prices_all) if isinstance(prices_all, dict) else 0

    # 4) news/recent.json i periods.json
    recent_news = loaded["news/recent.json"]
    if not isinstance(recent_news, list):
        errors.append("news/recent.json: očekivana lista vesti")
    else:
        if len(recent_news) < min_news:
            errors.append(f"news/recent.json: premalo vesti ({len(recent_news)} < {min_news})")
        for it in recent_news[:200]:
            if not isinstance(it, dict) or not it.get("id") or not it.get("s") or not it.get("t") or not it.get("p"):
                errors.append("news/recent.json: vest sa nedostajućim obaveznim poljima")
                break
        summary["recent_news"] = len(recent_news)

    periods_doc = loaded["periods.json"]
    if not isinstance(periods_doc, dict) or not isinstance(periods_doc.get("provenance"), dict):
        errors.append("periods.json: nedostaje provenance")

    # 5) research.json
    res_doc = loaded["research.json"]
    if not isinstance(res_doc, dict) or not isinstance(res_doc.get("papers"), list):
        errors.append("research.json: neispravna struktura")
    else:
        if not isinstance(res_doc.get("provenance"), dict):
            errors.append("research.json: nedostaje provenance")
        summary["papers"] = len(res_doc["papers"])

    # 6) today.json (ako postoji)
    today_path = data_dir / "today.json"
    if today_path.exists():
        try:
            today_doc = _load_strict_json(today_path)
            if not isinstance(today_doc, dict) or not isinstance(today_doc.get("movers"), dict):
                errors.append("today.json: neispravan format")
            else:
                extra_today = sorted(set(today_doc["movers"].keys()) - pub_instruments)
                if extra_today:
                    errors.append(f"today.json: tikeri van javne liste: {extra_today[:10]}")
                summary["today_kb"] = round(today_path.stat().st_size / 1024, 1)
        except Exception as ex:  # noqa: BLE001
            errors.append(f"today.json: {ex}")

    # 7) macro.json (ako postoji)
    macro_path = data_dir / "macro.json"
    if macro_path.exists():
        try:
            macro_doc = _load_strict_json(macro_path)
            if not isinstance(macro_doc, dict) or not isinstance(macro_doc.get("indicators"), list):
                errors.append("macro.json: nedostaje indicators lista")
            else:
                mprov = macro_doc.get("provenance")
                if not isinstance(mprov, dict) or not mprov.get("source") or not mprov.get("updated_at"):
                    errors.append("macro.json: nedostaje provenance")
                summary["macro_indicators"] = len(macro_doc["indicators"])
        except Exception as ex:  # noqa: BLE001
            errors.append(f"macro.json: {ex}")

    # 8) etf_lookthrough.json (ako postoji)
    lt_path = data_dir / "etf_lookthrough.json"
    if lt_path.exists():
        try:
            lt_doc = _load_strict_json(lt_path)
            if not isinstance(lt_doc, dict) or not isinstance(lt_doc.get("etfs"), dict):
                errors.append("etf_lookthrough.json: nedostaje etfs mapa")
            else:
                etfs_map = lt_doc["etfs"]
                extra_etf = sorted(set(etfs_map.keys()) - pub_ucits)
                if extra_etf:
                    errors.append(f"etf_lookthrough.json: ETF van javne UCITS liste: {extra_etf[:10]}")
                if len(etfs_map) < 30:
                    errors.append(f"etf_lookthrough.json: premalo UCITS ETF-ova ({len(etfs_map)} < 30)")
                summary["etf_lookthrough"] = len(etfs_map)
        except Exception as ex:  # noqa: BLE001
            errors.append(f"etf_lookthrough.json: {ex}")

    return len(errors) == 0, errors, summary


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Provera kvaliteta izvezenih FinNews JSON fajlova pre objave.")
    parser.add_argument("--data-dir", type=Path, default=ROOT / "web" / "public" / "data")
    parser.add_argument("--min-stocks", type=int, default=1)
    parser.add_argument("--min-prices", type=int, default=1)
    parser.add_argument("--min-news", type=int, default=0)
    args = parser.parse_args(argv)

    ok, errors, summary = validate_export_dir(
        args.data_dir,
        min_stocks=args.min_stocks,
        min_prices=args.min_prices,
        min_news=args.min_news,
    )
    if ok:
        print("DATA QUALITY OK:", json.dumps(summary, ensure_ascii=False))
        return 0
    print("DATA QUALITY FAILED:")
    for err in errors:
        print(" -", err)
    return 1


if __name__ == "__main__":
    sys.exit(main())
