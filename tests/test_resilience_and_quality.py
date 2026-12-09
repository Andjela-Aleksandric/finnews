"""Fixture-based tests for pipeline resilience, provenance metadata, data quality gate, and translation rules.
All tests run completely offline without live network calls.
"""
from __future__ import annotations

import json
import sqlite3
import tempfile
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch

import pandas as pd
import pytest

import data_quality
import db
import fetcher
import research
import site_build
import stocks
import translate_fix


def _seed_valid_db(con: sqlite3.Connection) -> None:
    con.executescript(db.SCHEMA)
    stocks._init(con)
    now_dt = datetime.now(timezone.utc)
    today = date.today()
    series = {
        "^GSPC": 6050.0,
        "EURUSD=X": 1.06,
        "EURRSD=X": 117.15,
        "GC=F": 2650.0,
        "VWCE.DE": 134.5,
        "NVDA": 142.0,
    }
    rows = []
    for tk, base in series.items():
        for i in range(40):
            d = (today - timedelta(days=39 - i)).isoformat()
            rows.append((tk, d, round(base * (1 + 0.001 * (i - 20)), 4)))
    con.executemany("INSERT OR REPLACE INTO prices VALUES(?,?,?)", rows)
    infos = {
        "VWCE.DE": {"shortName": "Vanguard FTSE All-World UCITS ETF (Acc)", "currency": "EUR", "fundFamily": "Vanguard", "category": "Global equity", "_v": stocks.INFO_VERSION},
        "NVDA": {"shortName": "NVIDIA Corp.", "sector": "Technology", "currency": "USD", "country": "United States", "forwardPE": 30.0, "returnOnEquity": 0.9, "profitMargins": 0.55, "revenueGrowth": 0.6, "marketCap": 3.2e12, "_v": stocks.INFO_VERSION},
    }
    for tk, inf in infos.items():
        con.execute("INSERT OR REPLACE INTO stock_info VALUES(?,?,?)", (tk, json.dumps(inf), now_dt.isoformat(timespec="seconds")))
    con.execute(
        "INSERT OR REPLACE INTO items(id, source, category, lang, title, link, summary, published, fetched_at, score, ticker) "
        "VALUES('n1','Reuters','Vesti','en','Markets steady','https://example.com/1','Summary text',?,?,8.0,'NVDA')",
        ((now_dt - timedelta(hours=2)).isoformat(timespec="seconds"), now_dt.isoformat(timespec="seconds")),
    )
    con.execute(
        "INSERT OR REPLACE INTO papers(id, title, authors, venue, pub_date, year, cited_by, link, abstract, fetched_at) "
        "VALUES('oa_1','Portfolio optimization study','A. Author','Journal of Finance',?,2026,5,'https://example.com/p1','Abstract text',?)",
        (today.isoformat(), now_dt.isoformat(timespec="seconds")),
    )
    con.execute("INSERT OR REPLACE INTO phd VALUES('oa_1','decision-focused learning portfolio optimization',2.5)")
    con.execute("INSERT OR REPLACE INTO article_ai VALUES('oa_1','en','finding4','Decision-focused learning reduced out-of-sample turnover by 12%.')")
    con.execute("INSERT OR REPLACE INTO article_ai VALUES('oa_1','sr','finding4','Učenje usmereno na odluku smanjilo je obrt portfolija za 12%.')")
    db.set_meta(con, "last_fetch", now_dt.isoformat(timespec="seconds"))
    db.set_meta(con, "prices_refreshed", now_dt.isoformat(timespec="seconds"))
    db.set_meta(con, "papers_refreshed", now_dt.isoformat(timespec="seconds"))
    con.commit()


def test_store_price_frame_rejects_nan_zero_and_negative_values():
    con = sqlite3.connect(":memory:")
    con.row_factory = sqlite3.Row
    stocks._init(con)
    idx = pd.to_datetime(["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"])
    df = pd.DataFrame({"Close": [100.0, float("nan"), 0.0, -5.0]}, index=idx)
    written = stocks._store_price_frame(con, ["NVDA"], df)
    assert written == 1
    stored = con.execute("SELECT d, close FROM prices WHERE ticker='NVDA' ORDER BY d").fetchall()
    assert [(r["d"], r["close"]) for r in stored] == [("2026-12-01", 100.0)]


def test_export_attaches_provenance_and_passes_data_quality_gate():
    con = sqlite3.connect(":memory:")
    con.row_factory = sqlite3.Row
    _seed_valid_db(con)
    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)
        out_dir = tmp_path / "out"
        data_dir = tmp_path / "data"
        with (
            patch.object(site_build, "OUT", out_dir),
            patch.object(db, "DATA_DIR", data_dir),
            patch.object(fetcher, "USER_FEEDS", data_dir / "feeds.json"),
            patch.object(stocks, "etf_holdings", return_value={}),
            patch.object(stocks, "etf_sectors", return_value={}),
            patch.object(research, "refresh_topic_counts", return_value={"ok": 0, "errors": 0}),
            patch.object(site_build, "about_for", return_value={"en": "Test company.", "sr": "Test kompanija."}),
            patch.object(site_build, "brief_for", return_value={"en": "Brief.", "sr": "Kratak opis."}),
            patch("rag.available", return_value=False),
        ):
            site_build.DATASET_STATUS.clear()
            site_build.export_news(con)
            site_build.export_stocks(con)
            site_build.export_research(con)
            site_build.export_meta(con)

        ok, errors, summary = data_quality.validate_export_dir(out_dir, min_stocks=2, min_prices=4, min_news=1)
        assert ok, f"Expected valid export, got errors: {errors}"
        assert summary["stocks"] == 2
        assert summary["prices"] == 4
        assert summary["papers"] == 1

        meta = json.loads((out_dir / "meta.json").read_text(encoding="utf-8"))
        assert meta["datasets"]["stocks"]["source"] == "Yahoo Finance"
        assert meta["datasets"]["stocks"]["stale"] is False
        assert meta["markets"][0]["source"] == "Yahoo Finance"
        assert meta["markets"][0]["updated_at"]


def test_resilience_restores_last_valid_snapshot_and_marks_stale_when_source_empty():
    con_good = sqlite3.connect(":memory:")
    con_good.row_factory = sqlite3.Row
    _seed_valid_db(con_good)

    con_empty = sqlite3.connect(":memory:")
    con_empty.row_factory = sqlite3.Row
    con_empty.executescript(db.SCHEMA)
    stocks._init(con_empty)

    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)
        out_dir = tmp_path / "out"
        data_dir = tmp_path / "data"
        with (
            patch.object(site_build, "OUT", out_dir),
            patch.object(db, "DATA_DIR", data_dir),
            patch.object(fetcher, "USER_FEEDS", data_dir / "feeds.json"),
            patch.object(stocks, "etf_holdings", return_value={}),
            patch.object(stocks, "etf_sectors", return_value={}),
            patch.object(research, "refresh_topic_counts", return_value={"ok": 0, "errors": 0}),
            patch.object(site_build, "about_for", return_value={"en": "Test.", "sr": "Test."}),
            patch.object(site_build, "brief_for", return_value={"en": "Brief.", "sr": "Opis."}),
            patch("rag.available", return_value=False),
        ):
            # 1) First run populates snapshots.
            site_build.DATASET_STATUS.clear()
            site_build.export_news(con_good)
            site_build.export_stocks(con_good)
            site_build.export_research(con_good)
            site_build.export_meta(con_good)

            # 2) Second run sees empty DB (simulating upstream outages) and must restore last good snapshots.
            site_build.DATASET_STATUS.clear()
            site_build.export_news(con_empty)
            site_build.export_stocks(con_empty)
            site_build.export_research(con_empty)
            site_build.export_meta(con_empty)

        stocks_doc = json.loads((out_dir / "stocks.json").read_text(encoding="utf-8"))
        prices_doc = json.loads((out_dir / "prices.json").read_text(encoding="utf-8"))
        meta_doc = json.loads((out_dir / "meta.json").read_text(encoding="utf-8"))
        research_doc = json.loads((out_dir / "research.json").read_text(encoding="utf-8"))

        assert len(stocks_doc["stocks"]) == 2
        assert stocks_doc["provenance"]["stale"] is True
        assert stocks_doc["provenance"]["stale_reason"]
        assert len(prices_doc) == 4
        assert len(research_doc["papers"]) == 1
        assert research_doc["provenance"]["stale"] is True
        assert meta_doc["datasets"]["stocks"]["stale"] is True
        assert meta_doc["datasets"]["prices"]["stale"] is True
        assert meta_doc["datasets"]["news"]["stale"] is True
        assert meta_doc["datasets"]["research"]["stale"] is True


def test_data_quality_gate_rejects_nan_private_ticker_and_non_positive_price():
    con = sqlite3.connect(":memory:")
    con.row_factory = sqlite3.Row
    _seed_valid_db(con)
    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)
        out_dir = tmp_path / "out"
        data_dir = tmp_path / "data"
        with (
            patch.object(site_build, "OUT", out_dir),
            patch.object(db, "DATA_DIR", data_dir),
            patch.object(fetcher, "USER_FEEDS", data_dir / "feeds.json"),
            patch.object(stocks, "etf_holdings", return_value={}),
            patch.object(stocks, "etf_sectors", return_value={}),
            patch.object(research, "refresh_topic_counts", return_value={"ok": 0, "errors": 0}),
            patch.object(site_build, "about_for", return_value={"en": "Test.", "sr": "Test."}),
            patch.object(site_build, "brief_for", return_value={"en": "Brief.", "sr": "Opis."}),
            patch("rag.available", return_value=False),
        ):
            site_build.DATASET_STATUS.clear()
            site_build.export_news(con)
            site_build.export_stocks(con)
            site_build.export_research(con)
            site_build.export_meta(con)

        # Inject non-public ticker into prices.json
        p_file = out_dir / "prices.json"
        orig_prices = p_file.read_text(encoding="utf-8")
        bad_prices = json.loads(orig_prices)
        bad_prices["SECRET_HOLDING.DE"] = {"d0": "2026-12-01", "d": ["2026-12-01"], "c": [10.0], "src": "Yahoo Finance", "at": "2026-12-01"}
        p_file.write_text(json.dumps(bad_prices), encoding="utf-8")
        ok, errors, _ = data_quality.validate_export_dir(out_dir, min_stocks=2, min_prices=4)
        assert not ok
        assert any("SECRET_HOLDING.DE" in e for e in errors)
        p_file.write_text(orig_prices, encoding="utf-8")

        # Inject NaN into stocks.json
        s_file = out_dir / "stocks.json"
        orig_stocks = s_file.read_text(encoding="utf-8")
        s_file.write_text(orig_stocks.replace("142", "NaN", 1), encoding="utf-8")
        ok, errors, _ = data_quality.validate_export_dir(out_dir, min_stocks=2, min_prices=4)
        assert not ok
        assert any("NaN" in e for e in errors)
        s_file.write_text(orig_stocks, encoding="utf-8")

        # Inject non-positive price into stocks.json
        bad_stocks = json.loads(orig_stocks)
        bad_stocks["stocks"][0]["price"] = -1.0
        s_file.write_text(json.dumps(bad_stocks), encoding="utf-8")
        ok, errors, _ = data_quality.validate_export_dir(out_dir, min_stocks=2, min_prices=4)
        assert not ok
        assert any("neispravna cena" in e for e in errors)


def test_public_instruments_has_no_delisted_lcuw_or_splg():
    instruments, ucits, _ = data_quality.load_public_sets()
    assert "LCUW.DE" not in instruments
    assert "SPLG" not in instruments
    assert len(ucits) >= 30


def test_translate_fix_rules_enforced():
    assert "high inflation" in translate_fix.simplify_en("Hot inflation weighed on stocks.").lower()
    assert "slowdown without a recession" in translate_fix.simplify_en("Economists expect a soft landing.").lower()
    simplified = translate_fix.simplify_en("Markets trade in a cautious environment ahead of the final policy meeting.").lower()
    assert "investors are cautious" in simplified
    assert "central bank interest rate meeting" in simplified
    polished = translate_fix.polish_sr("Inflacija je porasla; tržišta su pala — očekuje se reakcija.")
    assert ";" not in polished
    assert "—" not in polished
    natural = translate_fix.polish_sr("Tržišta se trguju u opreznom okruženju dok investitori čekaju završni sastanak o politici i smanjenje od 25 osnovnih tačaka.")
    assert "Na tržištima vlada oprez" in natural
    assert "čekaju završnu sednicu o kamatnim stopama" in natural
    assert "25 baznih poena" in natural
