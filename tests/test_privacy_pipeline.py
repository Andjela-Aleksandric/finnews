import json
import os
import re
import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parent.parent


class PrivacyAndCleanupTests(unittest.TestCase):
    def test_public_instruments_has_at_least_30_ucits_etfs(self):
        data = json.loads((ROOT / "public_instruments.json").read_text(encoding="utf-8"))
        ucits = data.get("ucits_etfs", [])
        self.assertGreaterEqual(len(ucits), 30, "Public list must include at least 30 UCITS ETFs")
        tickers = [item["ticker"] for item in ucits]
        self.assertEqual(len(tickers), len(set(tickers)), "Duplicate UCITS ETF tickers found")

    def test_no_paid_ai_provider_references_anywhere_in_repo(self):
        forbidden = ("clau" + "de", "anthro" + "pic")
        pattern = re.compile("|".join(forbidden), re.IGNORECASE)
        skip_dirs = {".git", "node_modules", "dist", "__pycache__", ".venv", ".data"}
        hits = []
        for path in ROOT.rglob("*"):
            if any(part in skip_dirs for part in path.parts):
                continue
            if not path.is_file():
                continue
            if path.suffix in {".png", ".jpg", ".ico", ".woff", ".woff2", ".ttf", ".wasm", ".bin"}:
                continue
            try:
                text = path.read_text(encoding="utf-8")
            except UnicodeDecodeError:
                continue
            for lineno, line in enumerate(text.splitlines(), 1):
                if pattern.search(line):
                    hits.append(f"{path.relative_to(ROOT)}:{lineno}: {line.strip()}")
        self.assertEqual(hits, [], f"Forbidden references found:\n" + "\n".join(hits))

    def test_pipeline_files_do_not_import_portfolio_or_cloud_sync(self):
        for fname in ("site_build.py", "run_fetch.py", "stocks.py"):
            src = (ROOT / fname).read_text(encoding="utf-8")
            self.assertNotRegex(src, r"\bimport\s+portfolio\b", f"{fname} must not import portfolio")
            self.assertNotRegex(src, r"\bimport\s+cloud_sync\b", f"{fname} must not import cloud_sync")
            self.assertNotIn("personal_seed.json", src, f"{fname} must not reference personal_seed.json")

    def test_legacy_streamlit_files_removed(self):
        for rel in (
            "app.py", "styles.py", ".streamlit", "widgets", "Dockerfile", ".dockerignore",
            "requirements.txt", "install.sh", "uninstall.sh", "share.sh", "deploy_cloud.sh",
            "swiftbar.sh", "portfolio.py", "cloud_sync.py", "deploy_web.sh", "setup_local_ai.sh",
        ):
            self.assertFalse((ROOT / rel).exists(), f"Legacy file should be removed: {rel}")

    def test_public_exports_exclude_private_or_non_public_tickers(self):
        import db
        import fetcher
        import site_build
        import stocks

        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            con = sqlite3.connect(":memory:")
            con.row_factory = sqlite3.Row
            con.executescript(db.SCHEMA)
            stocks._init(con)
            # Simulate leftover private/unknown ticker rows in a cached SQLite DB.
            con.execute(
                "INSERT INTO prices(ticker, d, close) VALUES (?, ?, ?), (?, ?, ?), (?, ?, ?), (?, ?, ?)",
                (
                    "^GSPC", "2026-12-01", 6000.0,
                    "^GSPC", "2026-12-02", 6010.0,
                    "PRIVATE_SECRET_TICKER.DE", "2026-12-02", 123.45,
                    "EURUSD=X", "2026-12-02", 1.08,
                ),
            )
            con.execute(
                "INSERT INTO items(id, source, category, lang, title, link, summary, published, fetched_at, ticker) "
                "VALUES ('i1', 'Reuters', 'Kompanije', 'en', 'Private test', 'https://example.com/1', 'sum', '2026-12-02T10:00:00+00:00', '2026-12-02T10:00:00+00:00', 'PRIVATE_SECRET_TICKER.DE')"
            )
            con.commit()

            orig_out = site_build.OUT
            try:
                site_build.OUT = tmp_path
                with (
                    patch.object(stocks, "etf_holdings", return_value={}),
                    patch.object(stocks, "etf_sectors", return_value={}),
                    patch.object(db, "DATA_DIR", tmp_path),
                    patch.object(fetcher, "USER_FEEDS", tmp_path / "feeds.json"),
                ):
                    site_build.export_stocks(con)
                    site_build.export_meta(con)
            finally:
                site_build.OUT = orig_out

            prices_small = json.loads((tmp_path / "prices.json").read_text(encoding="utf-8"))
            prices_all = json.loads((tmp_path / "prices_all.json").read_text(encoding="utf-8"))
            stocks_json = json.loads((tmp_path / "stocks.json").read_text(encoding="utf-8"))
            meta_json = json.loads((tmp_path / "meta.json").read_text(encoding="utf-8"))

            self.assertNotIn("PRIVATE_SECRET_TICKER.DE", prices_small)
            self.assertNotIn("PRIVATE_SECRET_TICKER.DE", prices_all)
            self.assertNotIn("PRIVATE_SECRET_TICKER.DE", {s["ticker"] for s in stocks_json["stocks"]})
            self.assertNotIn("PRIVATE_SECRET_TICKER.DE", meta_json.get("ticker_news", {}))
            self.assertNotIn("data_repo", meta_json)

            allowed_core = {t for t, _, _ in stocks.MARKETS} | set(stocks.EXTRA_PRICE_SERIES)
            self.assertTrue(set(prices_small.keys()).issubset(allowed_core))

    def test_service_worker_has_whitelist_and_blocks_private_paths(self):
        sw = (ROOT / "web" / "public" / "sw.js").read_text(encoding="utf-8")
        self.assertIn("PUBLIC_EXACT", sw)
        self.assertIn("FORBIDDEN_PATTERN", sw)
        self.assertIn("authorization", sw.lower())
        self.assertIn("response.ok", sw)

    def test_portfolio_page_and_eu_have_no_hardcoded_personal_list(self):
        pf = (ROOT / "web" / "src" / "pages" / "Portfolio.jsx").read_text(encoding="utf-8")
        eu_src = (ROOT / "eu.py").read_text(encoding="utf-8")
        self.assertNotIn("PORTFOLIO_SECURITIES", pf)
        self.assertNotIn("broker export", eu_src.lower())


if __name__ == "__main__":
    unittest.main()
