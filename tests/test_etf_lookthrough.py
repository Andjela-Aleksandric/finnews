"""Offline fixture tests for etf_lookthrough.py (iShares CSV, Vanguard JSON, privacy >= 30 UCITS ETFs)."""
from __future__ import annotations

import json
import tempfile
from pathlib import Path
from unittest.mock import patch

import data_quality
import db
import etf_lookthrough


def test_parse_ishares_csv_extracts_sectors_regions_currencies_and_date():
    sample_csv = (
        "iShares Core MSCI World UCITS ETF\n"
        'Fund Holdings as of,"06-Dec-2026"\n'
        "\n"
        "Ticker,Name,Sector,Asset Class,Weight (%),Location,Market Currency\n"
        "NVDA,NVIDIA CORP,Information Technology,Equity,5.20,United States,USD\n"
        "MSFT,MICROSOFT CORP,Information Technology,Equity,4.50,United States,USD\n"
        "ASML,ASML HOLDING NV,Information Technology,Equity,0.80,Netherlands,EUR\n"
        "NESN,NESTLE SA,Consumer Staples,Equity,0.60,Switzerland,CHF\n"
        "USD,USD CASH,Cash and/or Derivatives,Cash,0.30,United States,USD\n"
    )
    parsed = etf_lookthrough.parse_ishares_csv(sample_csv)
    assert parsed is not None
    assert parsed["as_of"] == "06-Dec-2026"
    assert parsed["holdings_count"] == 4
    assert parsed["regions"]["US"] > 0.85
    assert parsed["currencies"]["USD"] > 0.85
    assert parsed["currencies"]["EUR"] > 0.05
    assert parsed["top_holdings"][0]["t"] == "NVDA"


def test_parse_vanguard_holdings_extracts_weights():
    payload = {
        "asOfDate": "2026-11-30",
        "holdings": [
            {"ticker": "AAPL", "longName": "Apple Inc.", "percentWeight": 4.1, "sectorName": "Technology", "countryName": "United States", "currencyCode": "USD"},
            {"ticker": "SAP", "longName": "SAP SE", "percentWeight": 0.5, "sectorName": "Technology", "countryName": "Germany", "currencyCode": "EUR"},
            {"ticker": "TSM", "longName": "TSMC", "percentWeight": 1.1, "sectorName": "Technology", "countryName": "Taiwan", "currencyCode": "TWD"},
        ],
    }
    parsed = etf_lookthrough.parse_vanguard_holdings(payload)
    assert parsed is not None
    assert parsed["as_of"] == "2026-11-30"
    assert parsed["regions"]["US"] > 0.70
    assert parsed["regions"]["Emerging"] > 0.15
    assert parsed["currencies"]["USD"] > 0.70


def test_collect_ucits_lookthrough_covers_all_35_public_ucits_etfs_offline():
    with tempfile.TemporaryDirectory() as tmp:
        data_dir = Path(tmp) / "data"
        with patch.object(db, "DATA_DIR", data_dir):
            doc = etf_lookthrough.collect_ucits_lookthrough(
                con=None,
                allow_network=False,
                yh_holdings_map={"VWCE.DE": [("AAPL", "Apple Inc.", 0.04), ("MSFT", "Microsoft", 0.038)]},
                yh_sectors_map={"VWCE.DE": {"Technology": 0.25, "Financials": 0.16}},
            )
    assert doc["count"] >= 30
    assert "VWCE.DE" in doc["etfs"]
    assert "EUNL.DE" in doc["etfs"]
    assert "SXR8.DE" in doc["etfs"]
    # True USD exposure for EUR-traded SXR8.DE must be 100% USD
    assert doc["etfs"]["SXR8.DE"]["currencies"]["USD"] == 1.0
    # Privacy check: every key must belong to public_instruments.json ucits_etfs
    _, pub_ucits, _ = data_quality.load_public_sets()
    assert set(doc["etfs"].keys()) == pub_ucits
