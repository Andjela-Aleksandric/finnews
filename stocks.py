"""Akcije: cene, osnovni pokazatelji, vesti o kompanijama i faktorski predlog atraktivnih akcija.
Podaci: Yahoo Finance preko biblioteke yfinance (besplatno, bez ključa)."""
import hashlib
import json
import math
from datetime import datetime, timedelta, timezone
from pathlib import Path

import db
import eu

PUBLIC_INSTRUMENTS_PATH = Path(__file__).resolve().parent / "public_instruments.json"


def _load_public_instruments():
    return json.loads(PUBLIC_INSTRUMENTS_PATH.read_text(encoding="utf-8"))


_PUBLIC = _load_public_instruments()
_ALL_ETFS = _PUBLIC["ucits_etfs"] + _PUBLIC["us_etfs"]
_ALL_STOCKS = _PUBLIC["eu_stocks"] + _PUBLIC["us_core_stocks"] + _PUBLIC["themed_stocks"]

ETF_WATCHLIST = [(item["ticker"], item["name"]) for item in _ALL_ETFS]
DEFAULT_WATCHLIST = []
_seen_tickers = set()
for item in _ALL_STOCKS + _ALL_ETFS:
    ticker = item["ticker"]
    if ticker not in _seen_tickers:
        _seen_tickers.add(ticker)
        DEFAULT_WATCHLIST.append((ticker, item["name"]))

ETFS = {item["ticker"] for item in _ALL_ETFS}
UCITS_ETFS = {item["ticker"] for item in _PUBLIC["ucits_etfs"]}
ETF_THEMES = {item["ticker"]: item["theme"] for item in _ALL_ETFS if item.get("theme")}
ETF_SECTORS = {item["ticker"]: item["sector"] for item in _ALL_ETFS if item.get("sector")}
ETF_PRIMARY_SECTOR = {item["ticker"]: item["primary"] for item in _ALL_ETFS if item.get("primary")}
_YF_SECTOR = {"technology": "Technology", "financial_services": "Financial Services", "healthcare": "Healthcare",
              "consumer_cyclical": "Consumer Cyclical", "consumer_defensive": "Consumer Defensive",
              "industrials": "Industrials", "energy": "Energy", "utilities": "Utilities", "realestate": "Real Estate",
              "basic_materials": "Basic Materials", "communication_services": "Communication Services"}
MARKETS = [(m["ticker"], m["name"], m["decimals"]) for m in _PUBLIC["markets"]]
EXTRA_PRICE_SERIES = list(_PUBLIC["extra_price_series"])
INFO_KEYS = ["longName", "shortName", "sector", "industry", "currency", "marketCap", "trailingPE", "forwardPE",
             "pegRatio", "trailingPegRatio", "priceToBook", "returnOnEquity", "profitMargins", "debtToEquity",
             "revenueGrowth", "earningsGrowth", "dividendYield", "targetMeanPrice", "recommendationMean",
             "recommendationKey", "numberOfAnalystOpinions", "beta", "fiftyTwoWeekHigh", "fiftyTwoWeekLow",
             "longBusinessSummary", "priceToSalesTrailing12Months", "enterpriseToEbitda", "freeCashflow", "grossMargins",
             "operatingMargins", "returnOnAssets", "earningsQuarterlyGrowth", "currentRatio", "quickRatio", "totalCash",
             "totalDebt", "trailingAnnualDividendYield", "payoutRatio", "dividendRate", "exDividendDate",
             "lastDividendValue", "lastDividendDate", "country", "exchange", "fullExchangeName", "netExpenseRatio",
             "totalAssets", "fundFamily", "category", "earningsTimestamp", "earningsTimestampStart", "earningsTimestampEnd",
             "isEarningsDateEstimate"]
INFO_VERSION = 4


def _init(con):
    con.executescript("""
    CREATE TABLE IF NOT EXISTS prices(ticker TEXT, d TEXT, close REAL, PRIMARY KEY(ticker, d));
    CREATE TABLE IF NOT EXISTS stock_info(ticker TEXT PRIMARY KEY, info TEXT, updated TEXT);
    CREATE TABLE IF NOT EXISTS etf_holdings(ticker TEXT PRIMARY KEY, holdings TEXT NOT NULL, updated TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS etf_sectors(ticker TEXT PRIMARY KEY, weights TEXT NOT NULL, updated TEXT NOT NULL);
    """)
    try:
        con.execute("ALTER TABLE items ADD COLUMN ticker TEXT")
    except Exception:  # noqa: BLE001 - kolona već postoji
        pass


def all_tickers(con=None):
    """Javna lista praćenih akcija i ETF-ova iz public_instruments.json."""
    return [t for t, _ in watchlist()]


def watchlist():
    return list(DEFAULT_WATCHLIST)


# ---------- iste akcije na Xetri (za trgovanje u evrima, npr. preko Erste brokera) ----------
def listings(con):
    try:
        return json.loads(db.get_meta(con, "listings") or "{}")
    except ValueError:
        return {}


def _name_tokens(s):
    import re
    stop = {"inc", "corp", "corporation", "co", "ltd", "plc", "holdings", "group", "the", "company", "class", "sa", "ag", "nv", "se", "adr"}
    return {w for w in re.findall(r"[a-z0-9]+", (s or "").lower()) if w not in stop and len(w) > 1}


def refresh_listings(con, max_new=200, max_age_days=30):
    """Za svaku akciju traži njenu oznaku na Xetri (npr. NVDA -> NVD.DE) preko Yahoo pretrage. Keširano mesec dana."""
    import yfinance as yf
    _init(con)
    lst = listings(con)
    now = datetime.now(timezone.utc)
    n = 0
    for t, name in watchlist():
        cur = lst.get(t)
        if cur and (now - datetime.fromisoformat(cur.get("at", "2000-01-01T00:00:00+00:00"))).days < max_age_days:
            continue
        if n >= max_new:
            break
        n += 1
        if t.endswith(".DE"):
            lst[t] = {"x": t, "ex": "XETRA", "at": now.isoformat(timespec="seconds")}
            continue
        inf = info(con, t)
        nm = inf.get("longName") or inf.get("shortName") or name
        best = None
        try:
            quotes = yf.Search(nm, max_results=20, news_count=0).quotes or []
        except Exception:  # noqa: BLE001
            quotes = []
        want = _name_tokens(nm) | _name_tokens(name)
        for exch, suffix in (("GER", ".DE"), ("FRA", ".F")):
            for q in quotes:
                sym = q.get("symbol") or ""
                if not sym.endswith(suffix) or q.get("quoteType") not in ("EQUITY", None):
                    continue
                if want & _name_tokens(q.get("shortname") or q.get("longname")):
                    best = {"x": sym, "ex": "XETRA" if suffix == ".DE" else "Frankfurt"}
                    break
            if best:
                break
        rec = dict(best or {}, at=now.isoformat(timespec="seconds"))
        if cur and cur.get("isin"):
            rec["isin"] = cur["isin"]
        lst[t] = rec
    # ISIN (za pretragu u brokeru) - sporiji izvor, pa najviše ~90 sekundi po pokretanju
    import time as _time
    t0 = _time.time()
    for t, _ in watchlist():
        rec = lst.get(t)
        if not rec or rec.get("isin") or rec.get("no_isin") or _time.time() - t0 > 90:
            continue
        try:
            isin = yf.Ticker(t).isin
        except Exception:  # noqa: BLE001
            isin = None
        if isin and isin != "-" and len(isin) == 12:
            rec["isin"] = isin
        else:
            rec["no_isin"] = 1
    db.set_meta(con, "listings", json.dumps(lst))
    return n


def price_tickers(con):
    """Sve javne hartije i njihove Xetra oznake (isključivo iz public_instruments.json)."""
    out = all_tickers(con)
    allowed = set(out)
    for t, v in listings(con).items():
        if t in allowed and v.get("x") and v["x"] not in out:
            out.append(v["x"])
    return out


# ---------- preuzimanje ----------
def _store_price_frame(con, tickers, df):
    """Upisuje dnevne cene iz Yahoo DataFrame-a u SQLite."""
    if df is None or getattr(df, "empty", True):
        return 0
    n = 0
    for t in tickers:
        try:
            s = df[t]["Close"] if len(tickers) > 1 else df["Close"]
            if hasattr(s, "columns"):
                s = s.iloc[:, 0]
            rows = [
                (t, idx.strftime("%Y-%m-%d"), float(v))
                for idx, v in s.dropna().items()
                if isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(float(v)) and float(v) > 0
            ]
            if rows:
                con.executemany("INSERT OR REPLACE INTO prices VALUES(?,?,?)", rows)
                n += 1
        except Exception:  # noqa: BLE001 - pojedinačni ticker može da nema istoriju
            continue
    con.commit()
    return n


def refresh_prices(con=None):
    """Dnevne cene: osvežava skorije podatke i jednom proširuje istoriju do 30 godina."""
    import yfinance as yf
    con = con or db.connect()
    _init(con)
    tickers = list(dict.fromkeys(price_tickers(con) + ["EURUSD=X", "EURRSD=X", "GC=F"] +
                                 [m[0] for m in MARKETS if m[0] not in ("EURUSD=X", "GC=F")]))
    n = 0
    recent = yf.download(tickers, period="10d", interval="1d", auto_adjust=True, progress=False,
                         group_by="ticker", threads=True)
    n += _store_price_frame(con, tickers, recent)

    cutoff_dt = datetime.now(timezone.utc) - timedelta(days=30 * 365)
    cutoff = cutoff_dt.date().isoformat()
    pending = []
    for t in tickers:
        key = "price_history_30y_" + t
        if db.get_meta(con, key):
            continue
        first = con.execute("SELECT MIN(d) FROM prices WHERE ticker=?", (t,)).fetchone()[0]
        if first and first <= cutoff:
            db.set_meta(con, key, "done")
        else:
            pending.append(t)

    # Backfill u manjim grupama da prvi istorijski uvoz ne šalje jedan prevelik zahtev.
    for i in range(0, len(pending), 30):
        batch = pending[i:i + 30]
        try:
            df = yf.download(batch, start=cutoff, interval="1d", auto_adjust=True, progress=False,
                             group_by="ticker", threads=True)
            n += _store_price_frame(con, batch, df)
            # Čak i novije kompanije dobijaju oznaku da je zahtev za punom istorijom obavljen.
            for t in batch:
                db.set_meta(con, "price_history_30y_" + t, "done")
        except Exception as ex:  # noqa: BLE001 - sledeće osvežavanje može ponoviti neuspelu grupu
            print("! istorija cena", batch[0], "-", batch[-1], ex, flush=True)

    db.set_meta(con, "prices_refreshed", datetime.now(timezone.utc).isoformat(timespec="seconds"))
    return n

def refresh_info(con=None, max_age_h=20):
    import yfinance as yf
    con = con or db.connect()
    _init(con)
    now = datetime.now(timezone.utc)
    n = 0
    for t in all_tickers(con):
        row = con.execute("SELECT updated, info FROM stock_info WHERE ticker=?", (t,)).fetchone()
        if (row and now - datetime.fromisoformat(row["updated"]) < timedelta(hours=max_age_h)
                and json.loads(row["info"]).get("_v") == INFO_VERSION):
            continue
        try:
            info = yf.Ticker(t).info or {}
        except Exception:  # noqa: BLE001
            continue
        keep = {k: info.get(k) for k in INFO_KEYS if info.get(k) is not None}
        try:  # isplate dividendi u poslednje 2 godine
            dv = yf.Ticker(t).dividends
            cutoff = now - timedelta(days=730)
            keep["_divs"] = [[d.strftime("%Y-%m-%d"), float(a)] for d, a in dv.items()
                             if d.to_pydatetime().replace(tzinfo=d.tzinfo or timezone.utc) >= cutoff][-12:]
        except Exception:  # noqa: BLE001
            pass
        keep["_v"] = INFO_VERSION
        con.execute("INSERT OR REPLACE INTO stock_info VALUES(?,?,?)",
                    (t, json.dumps(keep), now.isoformat(timespec="seconds")))
        con.commit()
        n += 1
    return n


def _parse_news(t, raw):
    """yfinance vraća vesti u dva formata (stari i novi) - podrži oba."""
    out = []
    for n in raw or []:
        c = n.get("content") or n
        title = c.get("title")
        link = (c.get("canonicalUrl") or {}).get("url") or (c.get("clickThroughUrl") or {}).get("url") or c.get("link")
        if not title or not link:
            continue
        pub = c.get("pubDate") or c.get("displayTime")
        if not pub and c.get("providerPublishTime"):
            pub = datetime.fromtimestamp(c["providerPublishTime"], timezone.utc).isoformat()
        try:
            pub_dt = datetime.fromisoformat((pub or "").replace("Z", "+00:00"))
        except ValueError:
            pub_dt = datetime.now(timezone.utc)
        src = (c.get("provider") or {}).get("displayName") or c.get("publisher") or "Yahoo Finance"
        out.append({"id": hashlib.sha1(link.encode()).hexdigest()[:16], "source": src, "title": title.strip(),
                    "link": link, "summary": (c.get("summary") or c.get("description") or "")[:1500],
                    "published": pub_dt.astimezone(timezone.utc).isoformat(timespec="seconds"), "ticker": t})
    return out


def _gnews(t, name, n):
    """Vesti o kompaniji preko Google News pretrage (engleski, poslednjih 7 dana)."""
    import urllib.parse
    import feedparser
    import requests
    if n <= 0:
        return []
    q = urllib.parse.quote_plus(f'"{name}" (stock OR shares OR earnings OR company) when:7d')
    try:
        r = requests.get(f"https://news.google.com/rss/search?q={q}&hl=en-US&gl=US&ceid=US:en", timeout=15,
                         headers={"User-Agent": "Mozilla/5.0 FinNews/1.0"})
        feed = feedparser.parse(r.content)
    except Exception:  # noqa: BLE001
        return []
    out = []
    for e in feed.entries[:n]:
        src = (e.get("source") or {}).get("title") or "Google News"
        title = e.get("title") or ""
        if title.endswith(" - " + src):
            title = title[: -len(src) - 3]
        link = e.get("link")
        if not title or not link:
            continue
        try:
            pub = datetime(*e.published_parsed[:6], tzinfo=timezone.utc)
        except Exception:  # noqa: BLE001
            pub = datetime.now(timezone.utc)
        out.append({"id": hashlib.sha1(link.encode()).hexdigest()[:16], "source": src, "title": title.strip(), "link": link,
                    "summary": "", "published": pub.isoformat(timespec="seconds"), "ticker": t})
    return out


def refresh_news(con=None, per_ticker=8):
    import yfinance as yf
    con = con or db.connect()
    _init(con)
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    new = 0
    names = dict(watchlist())
    for t in all_tickers(con):
        if t in ETFS or t == "EURUSD=X":
            continue
        try:
            items = _parse_news(t, yf.Ticker(t).news)[:per_ticker]
        except Exception:  # noqa: BLE001
            items = []
        if len(items) < 3 and "." in t:  # Yahoo često nema vesti za evropske firme - dopuni preko Google News-a
            items += _gnews(t, names.get(t, t), per_ticker - len(items))
        for it in items:
            cur = con.execute(
                "INSERT OR IGNORE INTO items(id, source, category, lang, title, link, summary, published, fetched_at, ticker) "
                "VALUES(?,?,?,?,?,?,?,?,?,?)",
                (it["id"], it["source"], "Kompanije", "en", it["title"], it["link"], it["summary"], it["published"], now, t))
            new += cur.rowcount
    con.commit()
    import fetcher
    fetcher.rescore(con)
    db.set_meta(con, "stock_news_refreshed", now)
    return new


# ---------- pokazatelji i predlog ----------
def series(con, t, days=None):
    _init(con)
    sql, args = "SELECT d, close FROM prices WHERE ticker=?", [t]
    if days:
        sql += " AND d >= ?"
        args.append((datetime.now() - timedelta(days=days)).strftime("%Y-%m-%d"))
    return [(r["d"], r["close"]) for r in con.execute(sql + " ORDER BY d", args)]


def _ret(closes, n):
    return closes[-1] / closes[-1 - n] - 1 if len(closes) > n and closes[-1 - n] else None


def _num(v):
    """Broj iz Yahoo podataka: ponekad stigne kao tekst ("Infinity", "12.3") ili beskonačno - tada None ili float."""
    if v is None or isinstance(v, bool):
        return None
    try:
        x = float(v)
    except (TypeError, ValueError):
        return None
    return x if math.isfinite(x) else None


def metrics(con):
    _init(con)
    out = []
    infos = {r["ticker"]: json.loads(r["info"]) for r in con.execute("SELECT * FROM stock_info")}
    for t, name in watchlist():
        s = series(con, t)
        if len(s) < 30:
            continue
        c = [x[1] for x in s]
        rets = [c[i] / c[i - 1] - 1 for i in range(max(1, len(c) - 63), len(c))]
        mean = sum(rets) / len(rets)
        vol = math.sqrt(sum((r - mean) ** 2 for r in rets) / max(1, len(rets) - 1)) * math.sqrt(252)
        last252 = c[-252:]
        peak, mdd = last252[0], 0.0
        for v in last252:
            peak = max(peak, v)
            mdd = min(mdd, v / peak - 1)
        sma50 = sum(c[-50:]) / min(50, len(c))
        sma200 = sum(c[-200:]) / min(200, len(c))
        info = infos.get(t, {})
        tgt = _num(info.get("targetMeanPrice"))
        out.append({
            "ticker": t, "name": info.get("shortName") or name, "sector": info.get("sector") or ("ETF" if t in ETFS else ""),
            "currency": info.get("currency") or "", "price": c[-1], "date": s[-1][0],
            "r1d": _ret(c, 1), "r1w": _ret(c, 5), "r1m": _ret(c, 21), "r6m": _ret(c, 126), "r1y": _ret(c, 252),
            "mom": (c[-22] / c[-253] - 1) if len(c) > 253 else None,
            "vol": vol, "mdd": mdd, "sma50": sma50, "sma200": sma200, "spark": c[-90:],
            "pe": _num(info.get("forwardPE")) or _num(info.get("trailingPE")), "peg": _num(info.get("trailingPegRatio")) or _num(info.get("pegRatio")),
            "fpe": _num(info.get("forwardPE")), "tpe": _num(info.get("trailingPE")), "industry": info.get("industry") or "",
            "long_name": info.get("longName") or "", "ps": _num(info.get("priceToSalesTrailing12Months")),
            "roe": _num(info.get("returnOnEquity")), "margin": _num(info.get("profitMargins")), "de": _num(info.get("debtToEquity")),
            "growth": _num(info.get("revenueGrowth")), "div": _num(info.get("dividendYield")), "mcap": _num(info.get("marketCap")), "beta": _num(info.get("beta")), "fcf_yield": (_num(info.get("freeCashflow")) / _num(info.get("marketCap"))) if _num(info.get("freeCashflow")) is not None and _num(info.get("marketCap")) else None,
            "target": tgt, "upside": (tgt / c[-1] - 1) if tgt else None, "rec": _num(info.get("recommendationMean")),
            "analysts": _num(info.get("numberOfAnalystOpinions")), "summary": info.get("longBusinessSummary") or "",
            "fund_category": info.get("category"), "fund_family": info.get("fundFamily"),
            "fund_expense_ratio": _num(info.get("netExpenseRatio")), "fund_assets": _num(info.get("totalAssets")),
            "etf": t in ETFS,
        })
    return out


FACTORS = [  # (ključ, težina, veće je bolje?, sr, en)
    ("mom", 0.25, True, "momentum (12-1 mesec)", "momentum (12-1 month)"),
    ("upside", 0.20, True, "potencijal do cilja analitičara", "upside to analyst target"),
    ("pe", 0.15, False, "vrednovanje (P/E)", "valuation (P/E)"),
    ("roe", 0.15, True, "profitabilnost (ROE)", "profitability (ROE)"),
    ("growth", 0.10, True, "rast prihoda", "revenue growth"),
    ("vol", 0.15, False, "niža volatilnost", "lower volatility"),
]


def _pct(values, v, higher):
    vals = sorted(x for x in values if x is not None)
    if v is None or not vals:
        return None
    rank = sum(1 for x in vals if x <= v) / len(vals)
    return rank if higher else 1 - rank + 1 / len(vals)


def score(rows):
    """Faktorski skor 0-100 unutar liste praćenja. Bez ETF-ova, P/E <= 0 se ne računa kao jeftino."""
    stocks = [r for r in rows if not r["etf"]]
    for r in stocks:
        for k in ("pe", "price", "sma50", "sma200") + tuple(f[0] for f in FACTORS):
            if k in r and not isinstance(r[k], (int, float, type(None))):
                r[k] = _num(r[k])
        if r["pe"] is not None and r["pe"] <= 0:
            r["pe"] = None
    for r in stocks:
        parts, wsum, tot = {}, 0.0, 0.0
        for k, w, hi, _, _ in FACTORS:
            p = _pct([x[k] for x in stocks], r[k], hi)
            if p is not None:
                parts[k] = p
                wsum += w
                tot += w * p
        trend = r["price"] > r["sma200"] and r["sma50"] > r["sma200"]
        base = tot / wsum if wsum else 0.5
        r["score"] = round(100 * (0.9 * base + 0.1 * (1 if trend else 0)))
        r["parts"] = parts
        r["trend"] = trend
    return sorted(stocks, key=lambda r: -r["score"])


def reasons(r, ui="sr"):
    """Kratko objašnjenje skora, iz brojeva."""
    sr = ui == "sr"
    out = []
    if r.get("mom") is not None:
        out.append((f"cena je za 12 meseci {'porasla' if r['mom'] >= 0 else 'pala'} {abs(r['mom']) * 100:.0f}%" if sr else
                    f"price {'up' if r['mom'] >= 0 else 'down'} {abs(r['mom']) * 100:.0f}% over 12 months"))
    if r.get("trend") is not None:
        out.append(("iznad dugoročnog proseka (200 dana)" if r["trend"] else "ispod dugoročnog trenda") if sr else
                   ("above the 200-day average" if r["trend"] else "below the long-term trend"))
    if r.get("pe"):
        out.append(f"P/E {r['pe']:.1f}")
    if r.get("roe") is not None:
        out.append(f"ROE {r['roe'] * 100:.0f}%")
    if r.get("upside") is not None:
        out.append((f"analitičari vide {r['upside'] * 100:+.0f}% do cilja" if sr else f"analysts see {r['upside'] * 100:+.0f}% to target"))
    if r.get("vol") is not None:
        out.append((f"volatilnost {r['vol'] * 100:.0f}% godišnje" if sr else f"volatility {r['vol'] * 100:.0f}% a year"))
    return out


def info(con, t):
    _init(con)
    row = con.execute("SELECT info FROM stock_info WHERE ticker=?", (t,)).fetchone()
    return json.loads(row["info"]) if row else {}


def etf_holdings(con, max_age_days=14):
    """Kešira deset najvećih pozicija ETF-a koje Yahoo Finance trenutno objavljuje."""
    import yfinance as yf
    _init(con)
    now = datetime.now(timezone.utc)
    out = {}
    for ticker in sorted(ETFS):
        row = con.execute("SELECT holdings, updated FROM etf_holdings WHERE ticker=?", (ticker,)).fetchone()
        if row:
            try:
                updated = datetime.fromisoformat(row["updated"])
                if now - updated < timedelta(days=max_age_days):
                    out[ticker] = json.loads(row["holdings"])
                    continue
            except (ValueError, TypeError):
                pass
        try:
            frame = yf.Ticker(ticker).funds_data.top_holdings
            holdings = []
            if frame is not None and not frame.empty:
                for index, item in frame.head(10).iterrows():
                    def value(*keys):
                        for key in keys:
                            candidate = item.get(key)
                            if candidate is not None:
                                try:
                                    if candidate != candidate:  # NaN
                                        continue
                                except Exception:
                                    pass
                                return candidate
                        return None
                    symbol = value("Symbol", "symbol", "Ticker", "ticker")
                    if not symbol and not isinstance(index, int):
                        symbol = str(index)
                    name = value("Name", "name", "Holding Name") or str(symbol or "")
                    weight = value("Holding Percent", "holdingPercent", "Weight", "weight")
                    try:
                        weight = float(weight) if weight is not None else None
                    except (TypeError, ValueError):
                        weight = None
                    if symbol or name:
                        holdings.append({"ticker": str(symbol or "").strip(), "name": str(name).strip(), "weight": weight})
            out[ticker] = holdings
            con.execute("INSERT OR REPLACE INTO etf_holdings VALUES(?,?,?)",
                        (ticker, json.dumps(holdings), now.isoformat(timespec="seconds")))
            con.commit()
        except Exception:  # provider may not publish holdings for every fund
            if row:
                try:
                    out[ticker] = json.loads(row["holdings"])
                except (ValueError, TypeError):
                    out[ticker] = []
            else:
                out[ticker] = []
    return out


def etf_sectors(con, tickers=None, max_age_days=14):
    """Udeli sektora u ETF-u {sektor: udeo}, sortirano, keš 14 dana. Prazno ako izvor ne objavljuje podatke."""
    import yfinance as yf
    _init(con)
    now = datetime.now(timezone.utc)
    out = {}
    for ticker in sorted(set(tickers or ETFS)):
        row = con.execute("SELECT weights, updated FROM etf_sectors WHERE ticker=?", (ticker,)).fetchone()
        if row:
            try:
                if now - datetime.fromisoformat(row["updated"]) < timedelta(days=max_age_days):
                    out[ticker] = json.loads(row["weights"])
                    continue
            except (ValueError, TypeError):
                pass
        weights = {}
        try:
            raw = yf.Ticker(ticker).funds_data.sector_weightings or {}
            for key, val in dict(raw).items():
                name = _YF_SECTOR.get(str(key).lower())
                try:
                    val = float(val)
                except (TypeError, ValueError):
                    continue
                if name and val == val and val > 0:
                    weights[name] = round(weights.get(name, 0) + val, 4)
            weights = dict(sorted(weights.items(), key=lambda kv: -kv[1]))
        except Exception:  # noqa: BLE001 - izvor ne objavljuje sektore za svaki fond
            weights = {}
        if weights:
            con.execute("INSERT OR REPLACE INTO etf_sectors VALUES(?,?,?)",
                        (ticker, json.dumps(weights), now.isoformat(timespec="seconds")))
            con.commit()
        elif row:
            try:
                weights = json.loads(row["weights"])
            except (ValueError, TypeError):
                weights = {}
        out[ticker] = weights
    return out


def etf_primary_sector(ticker, weights=None):
    """Sektor sa najvećim udelom, a za obveznice i metale klasa imovine."""
    fixed = ETF_PRIMARY_SECTOR.get(ticker)
    if fixed in ("Bonds", "Precious Metals"):
        return fixed
    if weights:
        return next(iter(weights))
    return fixed


def apply_tax_preferences(ranked, con):
    """Dodaje informacije o regionu i porezu na dividendu. Skor se NE menja - sve akcije su ravnopravne."""
    import indicators
    for r in ranked:
        inf = info(con, r["ticker"])
        dy = indicators.values(inf, r)["div_y"]
        c = eu.country(r["ticker"], inf)
        r["region"] = eu.region(r["ticker"], inf)
        r["div_y"] = dy
        r["drag"] = eu.drag(dy, c)
        r["drag_reclaim"] = eu.drag(dy, c, reclaim=True)
        r["score_base"] = r["score"]
    return sorted(ranked, key=lambda r: -r["score"])


def market_strip(con):
    """Poslednja vrednost, dnevna promena i datum poslednjeg zapisa za traku tržišta."""
    _init(con)
    out = []
    for t, name, dec in MARKETS:
        rows = con.execute("SELECT d, close FROM prices WHERE ticker=? ORDER BY d DESC LIMIT 2", (t,)).fetchall()
        if len(rows) == 2 and rows[1]["close"] and rows[0]["close"]:
            v = rows[0]["close"] / (10 if t == "^TNX" and rows[0]["close"] > 20 else 1)
            out.append((name, v, rows[0]["close"] / rows[1]["close"] - 1, dec, rows[0]["d"]))
    return out
