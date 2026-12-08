"""Offline fixture tests for macro.py and today.json export."""
from __future__ import annotations

import json
import sqlite3
import tempfile
from datetime import date
from pathlib import Path
from unittest.mock import patch

import data_quality
import db
import macro
import stocks


def test_ecb_and_fred_csv_parsers():
    ecb_csv = (
        "KEY,FREQ,TIME_PERIOD,OBS_VALUE\n"
        "FM.D.U2.EUR.4F.KR.DFR.LEV,D,2026-12-01,2.50\n"
        "FM.D.U2.EUR.4F.KR.DFR.LEV,D,2026-12-07,2.25\n"
    )
    assert macro.parse_ecb_csv(ecb_csv) == (2.25, "2026-12-07")

    fred_csv = (
        "observation_date,DFEDTARU\n"
        "2026-11-01,4.50\n"
        "2026-12-01,.\n"
        "2026-12-05,4.25\n"
    )
    assert macro.parse_fred_csv(fred_csv) == [("2026-11-01", 4.5), ("2026-12-05", 4.25)]


def test_macro_preserves_snapshot_and_marks_stale_when_upstream_fails():
    with tempfile.TemporaryDirectory() as tmp:
        data_dir = Path(tmp) / "data"
        snap_dir = data_dir / "snapshots"
        snap_dir.mkdir(parents=True, exist_ok=True)
        prev_doc = {
            "provenance": data_quality.make_provenance("ECB, Fed (FRED), NBS", "2026-12-06T10:00:00+00:00"),
            "indicators": [
                {
                    "id": "ecb_deposit",
                    "group": "rates",
                    "label_sr": "ECB depozitna stopa",
                    "label_en": "ECB Deposit Facility Rate",
                    "value": 2.25,
                    "display": "2.25%",
                    "unit": "%",
                    "date": "2026-12-06",
                    "source": "ECB Data Portal",
                    "updated_at": "2026-12-06T10:00:00+00:00",
                    "stale": False,
                },
                {
                    "id": "nbs_rate",
                    "group": "rates",
                    "label_sr": "NBS referentna kamatna stopa",
                    "label_en": "NBS Key Policy Rate",
                    "value": 5.75,
                    "display": "5.75%",
                    "unit": "%",
                    "date": "2026-12-06",
                    "source": "Narodna banka Srbije",
                    "updated_at": "2026-12-06T10:00:00+00:00",
                    "stale": False,
                },
            ],
            "calendar": [],
        }
        (snap_dir / "macro.json").write_text(json.dumps(prev_doc), encoding="utf-8")

        con = sqlite3.connect(":memory:")
        con.row_factory = sqlite3.Row
        stocks._init(con)
        con.execute("INSERT INTO prices VALUES('EURRSD=X','2026-12-07',117.18)")
        con.commit()

        with patch.object(db, "DATA_DIR", data_dir):
            doc = macro.collect_macro(con, allow_network=False)

        by_id = {x["id"]: x for x in doc["indicators"]}
        assert by_id["ecb_deposit"]["value"] == 2.25
        assert by_id["ecb_deposit"]["stale"] is True
        assert by_id["nbs_rate"]["value"] == 5.75
        assert by_id["nbs_rate"]["stale"] is True
        # EUR/RSD falls back to DB price when network is off
        assert by_id["eur_rsd"]["value"] == 117.18
        assert by_id["eur_rsd"]["stale"] is False


def test_upcoming_macro_events_returns_official_cb_and_inflation_dates():
    ev = macro.upcoming_macro_events(days=14, ref_date=date(2026, 12, 8))
    entities = {x["entity"] for x in ev}
    assert "Fed" in entities
    assert "NBS" in entities
    assert "ECB" in entities
    assert "BLS" in entities
    assert "RZS" in entities
    assert all(x["source"] and x["d"] >= "2026-12-08" for x in ev)
