"""Besplatan lokalni AI (Ollama + mali otvoreni model) za sažetke vesti, nalaze studija i preglede perioda.

Radi u GitHub Action-u (CPU, bez ključa i bez troškova) i na Mac-u ako je Ollama pokrenuta.
Model piše na engleskom (mali modeli tu najbolje rade), a prevod na srpski ide postojećim putem
(Google + pravila za prirodan srpski i imena u izvornom obliku). Sve se kešira u bazi, pa se
model poziva samo za nove vesti i kad se promeni sastav najvažnijih vesti u periodu."""
import json
import os
import re
import time

import requests

URL = os.environ.get("OLLAMA_URL", "http://localhost:11434")
MODEL = os.environ.get("FINNEWS_OLLAMA_MODEL", "qwen3.5:4b")
_DEADLINE = [0.0]


def available():
    try:
        r = requests.get(f"{URL}/api/tags", timeout=2)
        names = [m.get("name", "") for m in r.json().get("models", [])]
        return any(n == MODEL or n == MODEL + ":latest" or n.startswith(MODEL + "-") for n in names)
    except Exception:  # noqa: BLE001
        return False


def start_budget(seconds):
    _DEADLINE[0] = time.time() + seconds


def time_left():
    return _DEADLINE[0] - time.time()


def gen(prompt, max_tokens=300, json_mode=False, ctx=4096):
    # think=False: modeli sa režimom razmišljanja (Qwen3 i sl.) odmah daju odgovor, bez dugog skrivenog rezonovanja na CPU-u
    body = {"model": MODEL, "prompt": prompt, "stream": False, "think": False,
            "options": {"temperature": 0.2, "num_predict": max_tokens, "num_ctx": ctx}}
    if json_mode:
        body["format"] = "json"
    r = requests.post(f"{URL}/api/generate", json=body, timeout=420)
    if r.status_code == 400 and "think" in r.text:  # model bez podrške za "think"
        body.pop("think")
        r = requests.post(f"{URL}/api/generate", json=body, timeout=420)
    r.raise_for_status()
    out = (r.json().get("response") or "").strip()
    return re.sub(r"<think>.*?</think>", "", out, flags=re.S).strip()


_RULES = ("Rules: use ONLY facts stated in the text. Keep every number, percentage, date and amount exactly as written. "
          "Keep names of people and companies exactly as written. No opinions, no advice, no information that is not in the text. "
          "Plain, clear sentences without market jargon (write 'interest rate meeting' instead of 'policy meeting', "
          "'investors are cautious' instead of 'markets trade in a cautious environment', 'stock prices rose' instead of 'equities traded higher') "
          "so translations into Serbian read naturally. Never use semicolons.")


def news_brief(title, text):
    """2-3 rečenice: šta se desilo (sa brojkama), zašto je važno ako tekst to kaže, šta sledi ako je navedeno."""
    body = re.sub(r"\s+", " ", text or "")[:6000]
    out = gen(f"Summarize this financial news article for an investor in 2 to 3 sentences. Start directly with the main fact "
              f"(who did what, with the key number). Then add the most important detail or consequence stated in the text. {_RULES}\n"
              f"Return only the summary.\n\nTITLE: {title}\n\nARTICLE: {body}", max_tokens=180)
    out = re.sub(r"^(summary|here is.*?):\s*", "", out, flags=re.I).strip().replace(";", ".")
    return out if 60 < len(out) < 900 else ""


def paper_finding(title, abstract, conclusion=""):
    """(rezultat, doprinos) - rezultat odmah, sa brojkama, pa ključni doprinos studije."""
    body = re.sub(r"\s+", " ", (abstract or "") + " " + (conclusion or ""))[:5000]
    if len(body) < 200:
        return "", ""
    raw = gen("From this research abstract, extract (1) the main RESULT in 1-2 sentences: what THIS study found or achieved "
              "(a concrete outcome, ideally with numbers), not background or motivation. Start directly with the result "
              "(no 'this paper' or 'the authors'). (2) The KEY CONTRIBUTION in one sentence "
              f"(what is new: method, data or insight). {_RULES}\n"
              'Answer as JSON: {"result": "...", "contribution": "..."}\n\n'
              f"TITLE: {title}\n\nABSTRACT: {body}", max_tokens=220, json_mode=True)
    try:
        d = json.loads(raw)
        res, con = str(d.get("result") or "").strip(), str(d.get("contribution") or "").strip()
    except ValueError:
        return "", ""
    res, con = res.replace(";", "."), con.replace(";", ".")
    lead = r"^(this|the) (study|paper|research|article|work)( also)? (finds|found|shows|showed|demonstrates|demonstrated|reveals|revealed|reports|provides|offers|introduces|proposes|presents)( that)?\s+"
    res = re.sub(lead, "", res, flags=re.I).strip()
    con = re.sub(lead, "", con, flags=re.I).strip()
    res, con = res[:1].upper() + res[1:], con[:1].upper() + con[1:]
    return (res if 30 < len(res) < 700 else ""), (con if 20 < len(con) < 400 else "")


_BAD_POINT = re.compile(r"\b(not (?:related|relevant|connected)|unrelated|irrelevant|no (?:financial|relevant) news|not financial)\b", re.I)
_VERB_START = re.compile(r"^(?:and|but|or|also|discuss(?:es)?|focus(?:es)?|highlight(?:s)?|examin(?:es)?|review(?:s)?|consider(?:s)?|explor(?:es)?|"
                         r"cover(?:s)?|report(?:s)?|note(?:s)?|mention(?:s)?|describ(?:es)?|address(?:es)?|look(?:s)?|talk(?:s)?)\b", re.I)


def good_point(p):
    """Tačka pregleda je cela rečenica sa jasnim subjektom i ne govori o tome šta NIJE vest."""
    body = re.sub(r"\s*\[\d+\]", "", p).strip()
    return len(body) > 25 and not _BAD_POINT.search(body) and not _VERB_START.match(body)


_BG_RULE = ("Items under EARLIER CONTEXT are older stories found by similarity. Use one only when it clearly explains how a current "
            "item continues or changes an earlier development, and cite it too. Every bullet must be mainly about the current items. ")


def _background_rows(start, background, width=300):
    if not background:
        return []
    rows = ["", "EARLIER CONTEXT (older items, background only):"]
    for j, it in enumerate(background, start):
        rows.append(f"[{j}] ({it.get('date', '')}) {it['title']} - {re.sub(r'\s+', ' ', it.get('text') or '')[:width]}")
    return rows


def _current_only(points, n):
    """Tačka koja se oslanja samo na raniji kontekst ne opisuje period, pa se izostavlja."""
    out = []
    for p in points:
        refs = [int(r) for r in re.findall(r"\[(\d+)\]", p)]
        if refs and all(r > n for r in refs):
            continue
        out.append(p)
    return out


def digest(label, items, _retry=True, background=None):
    """Pregled perioda: 3-5 tačaka, svaka sa brojevima vesti na koje se oslanja ([1], [3]).
    background: starije srodne vesti (RAG), numerisane posle aktuelnih."""
    rows = []
    for i, it in enumerate(items, 1):
        rows.append(f"[{i}] {it['title']} - {re.sub(r'\s+', ' ', it.get('text') or '')[:420]}")
    rows += _background_rows(len(items) + 1, background)
    raw = gen(f"Below are the most important financial news items for {label}. Write 3 to 5 short bullet points that together "
              "explain what happened and why it matters for markets, the economy or investors. Merge items about the same event. "
              "Each bullet is one or two complete sentences. The first sentence must start with its subject: the person, company, "
              "institution or market it is about (for example 'The Federal Reserve ...', 'Nvidia ...', 'Oil prices ...'). Never "
              "start with a verb and never write 'This article' or 'The item'. Simply leave out items that are not about finance, "
              "business or the economy, and never mention that something is unrelated. Do not number the bullets. "
              f"Each bullet ends with the numbers of the items it is based on, like [1] or [2][4]. {_BG_RULE if background else ''}{_RULES}\n"
              'Answer as JSON: {"points": ["...", "..."]}\n\n' + "\n".join(rows), max_tokens=460, json_mode=True,
              ctx=8192 if background else 4096)
    try:
        pts = [_sentence(x) for x in json.loads(raw).get("points", []) if str(x).strip()]
    except ValueError:
        return []
    pts = _current_only([p for p in pts if p and 25 < len(p) < 600 and good_point(p)], len(items))[:5]
    if len(pts) < 2 and _retry and time_left() > 90:
        return digest(label, items, _retry=False, background=background)
    return pts


def _sentence(p):
    """Tačka pregleda kao prava rečenica: veliko početno slovo, tačka na kraju, reference [n] posle tačke."""
    p = re.sub(r"^\s*(?:[-•*]|\d+[.)])\s*", "", str(p)).strip().replace(";", ".")
    refs = "".join(re.findall(r"\[\d+\]", p))
    body = re.sub(r"\s*\[\d+\]", "", p).strip().rstrip(" ,:")
    body = re.sub(r"^(?:This|The) (?:research|literature|set of papers|body of research) (?:shows|suggests|finds|indicates) that\s+", "", body, flags=re.I)
    if not body:
        return ""
    body = body[:1].upper() + body[1:]
    if body[-1] not in ".!?":
        body += "."
    return body + (" " + refs if refs else "")


def research_digest(label, papers, _retry=True):
    rows = [f"[{i}] {p['title']} - {(p.get('text') or '')[:380]}" for i, p in enumerate(papers, 1)]
    raw = gen(f"Below are key findings of recent research papers ({label}). Write 3 to 5 bullet points that tell a reader what "
              "this research found. Each bullet is ONE complete, natural sentence of 15 to 30 words that starts with a capital "
              "letter and names the concrete subject (for example a market, a model or a method) and what was found about it. "
              "Prefer clear statements like 'Machine learning models predict stock returns better than linear models when ...'. "
              "Do not start with 'This research', 'Studies' or 'The papers'. No vague words like 'various' or 'several aspects'. "
              "Each bullet ends with the numbers of the papers it is based on, like [1][3]. Cover as many different papers as "
              "possible: every bullet must be about a different paper or group of papers, never repeat the same paper. "
              f"{_RULES}\n"
              'Answer as JSON: {"points": ["...", "..."]}\n\n' + "\n".join(rows), max_tokens=480, json_mode=True)
    try:
        pts = [_sentence(x) for x in json.loads(raw).get("points", []) if str(x).strip()]
    except ValueError:
        return []
    pts = [p for p in pts if 25 < len(p) < 600][:5]
    refs = {r for p in pts for r in re.findall(r"\[(\d+)\]", p)}
    if _retry and len(refs) < min(3, len(papers)) and time_left() > 90:  # pregled se oslanja na jednu studiju - još jedan pokušaj
        again = research_digest(label, papers, _retry=False)
        if len({r for p in again for r in re.findall(r"\[(\d+)\]", p)}) > len(refs):
            return again
    return pts



STRATEGY_KEYS = ("regime", "risks", "opportunities", "watch")


def strategist(label, items, background=None):
    """Pregled za investitora: stanje tržišta, rizici, prilike i šta pratiti, svaka tačka sa brojevima vesti [n].
    Samo činjenice iz vesti, bez preporuka za kupovinu ili prodaju. background: starije srodne vesti (RAG)."""
    rows = [f"[{i}] {it['title']} - {re.sub(r'\s+', ' ', it.get('text') or '')[:520]}" for i, it in enumerate(items, 1)]
    rows += _background_rows(len(items) + 1, background)
    raw = gen(f"You are a senior multi-asset portfolio strategist writing a short internal briefing for {label}. Using ONLY the news "
              "items below, answer as JSON with these keys:\n"
              '"regime": one or two sentences on the current market environment (rates, inflation, growth, risk appetite) as the items describe it,\n'
              '"risks": 2 or 3 sentences, each a concrete risk for a diversified investor and which assets or sectors it affects,\n'
              '"opportunities": 2 or 3 sentences, each a development that is positive for specific assets, sectors or companies,\n'
              '"watch": 2 or 3 sentences, each an upcoming event, number or decision to monitor and why it matters.\n'
              "Every sentence starts with its subject (a market, an asset, a company, an institution), never with a verb, and ends "
              "with the numbers of the items it is based on, like [2] or [1][4]. Do not recommend buying or selling. If the items do "
              f"not support a key, return an empty list for it. {_BG_RULE if background else ''}{_RULES}\n\n" + "\n".join(rows), max_tokens=700, json_mode=True, ctx=8192)
    try:
        d = json.loads(raw)
    except ValueError:
        return {}
    out = {}
    reg = d.get("regime")
    reg = " ".join(reg) if isinstance(reg, list) else str(reg or "")
    if 25 < len(reg) < 600:
        out["regime"] = [_sentence(reg)]
    for k in ("risks", "opportunities", "watch"):
        v = d.get(k) or []
        v = [v] if isinstance(v, str) else v
        pts = [_sentence(x) for x in v if isinstance(x, str) and x.strip()]
        out[k] = _current_only([p for p in pts if 25 < len(p) < 500 and good_point(p)], len(items))[:3]
    return out if out.get("regime") and sum(len(out.get(k) or []) for k in ("risks", "opportunities", "watch")) >= 3 else {}
