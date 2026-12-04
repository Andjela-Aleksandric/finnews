"""Pretraga po smislu (RAG): vektori vesti i studija.

Isti višejezični model se koristi na dva mesta:
- pri osvežavanju sajta (Python, fastembed) - za vektore svih vesti i studija i za širi kontekst AI pregleda,
- u pregledaču (transformers.js, Xenova kopija istog modela) - za upit u pretrazi arhive.
Vektori se izvoze kao bitovi znaka (48 bajtova po vesti), pa ceo indeks od 6 meseci staje u nekoliko MB.
"""
import json
import os
import re
import time

MODEL = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"
WEB_MODEL = "Xenova/paraphrase-multilingual-MiniLM-L12-v2"
DIM = 384
VERSION = "1"

_model = None
_index = None  # (ids, {id: red}, matrica float32) - keš dok se ne dodaju novi vektori


def _table(con):
    con.execute("CREATE TABLE IF NOT EXISTS emb(id TEXT PRIMARY KEY, v BLOB, ver TEXT)")


def available():
    try:
        import fastembed  # noqa: F401
        import numpy  # noqa: F401
        return True
    except ImportError:
        return False


def _load_model():
    global _model
    if _model is None:
        from fastembed import TextEmbedding
        _model = TextEmbedding(MODEL, cache_dir=os.environ.get("FASTEMBED_CACHE_PATH") or None)
    return _model


def doc_text(title, body=""):
    """Tekst koji predstavlja vest ili studiju: naslov i početak opisa."""
    return re.sub(r"\s+", " ", f"{title or ''}. {(body or '')[:400]}").strip(" .")[:600]


def embed(texts):
    import numpy as np
    v = np.array(list(_load_model().embed(list(texts), batch_size=64)), dtype=np.float32)
    v /= np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-9)
    return v


def embed_missing(con, docs, budget=300):
    """docs: [(id, tekst)] po prioritetu (najnovije prvo). Računa samo vektore koji nedostaju, u vremenskom budžetu.
    Vraća (urađeno, preostalo)."""
    import numpy as np
    global _index
    _table(con)
    have = {r[0] for r in con.execute("SELECT id FROM emb WHERE ver = ?", (VERSION,))}
    todo = [(i, t) for i, t in dict(docs).items() if i not in have and t]
    t0, done = time.time(), 0
    for k in range(0, len(todo), 256):
        if time.time() - t0 > budget:
            break
        chunk = todo[k:k + 256]
        v = embed(t for _, t in chunk).astype(np.float16)
        con.executemany("INSERT OR REPLACE INTO emb(id, v, ver) VALUES(?,?,?)",
                        [(i, v[j].tobytes(), VERSION) for j, (i, _) in enumerate(chunk)])
        con.commit()
        done += len(chunk)
    if done:
        _index = None
    return done, len(todo) - done


def index(con):
    """Svi sačuvani vektori u memoriji (oko 90 MB za 6 meseci vesti)."""
    import numpy as np
    global _index
    if _index is None:
        _table(con)
        rows = con.execute("SELECT id, v FROM emb WHERE ver = ?", (VERSION,)).fetchall()
        ids = [r[0] for r in rows]
        mat = np.frombuffer(b"".join(r[1] for r in rows), dtype=np.float16).reshape(-1, DIM).astype(np.float32) if rows \
            else np.zeros((0, DIM), dtype=np.float32)
        _index = (ids, {i: n for n, i in enumerate(ids)}, mat)
    return _index


def related(con, anchor_ids, candidates, k=3, min_sim=0.5):
    """Starije vesti najsličnije pojedinačnim aktuelnim vestima (za širi kontekst AI pregleda).
    Svaka aktuelna vest prvo dobija najviše jednu raniju, da kontekst pokrije više tema.
    Vraća [(red, sličnost)], bez skoro istih vesti (isti događaj iz drugog izvora nije raniji kontekst)."""
    import numpy as np
    ids, pos, mat = index(con)
    anchors = set(anchor_ids)
    a = [pos[i] for i in anchor_ids if i in pos]
    c = [(r, pos[r["id"]]) for r in candidates if r["id"] in pos and r["id"] not in anchors]
    if not a or not c:
        return []
    C = mat[[p for _, p in c]]
    S = C @ mat[a].T
    best, who = S.max(axis=1), S.argmax(axis=1)
    order = [j for j in np.argsort(-best) if min_sim <= best[j] <= 0.9]
    out, picked, used = [], [], set()
    for second_pass in (False, True):
        for j in order:
            if len(out) >= k:
                break
            if j in picked or (not second_pass and int(who[j]) in used):
                continue
            if any(float(C[j] @ C[p]) > 0.85 for p in picked):
                continue
            picked.append(j)
            used.add(int(who[j]))
            out.append((c[j][0], round(float(best[j]), 3)))
    return out


def export_index(con, segments, out_dir):
    """Piše search/vec.bin (bitovi znaka, 48 B po dokumentu, istim redom kao u JSON fajlovima) i search/index.json.
    segments: [(fajl, ključ_niza_ili_None, [id, ...])]."""
    import numpy as np
    ids, pos, mat = index(con)
    blobs, segs, total, missing = [], [], 0, 0
    nb = DIM // 8
    for f, key, lst in segments:
        bits = np.zeros((len(lst), nb), dtype=np.uint8)
        miss, start = [], None
        for n, i in enumerate(lst):
            p = pos.get(i)
            if p is None:
                if start is None:
                    start = n
                continue
            if start is not None:
                miss.append([start, n]); start = None
            bits[n] = np.packbits(mat[p] > 0)
        if start is not None:
            miss.append([start, len(lst)])
        missing += sum(b - a for a, b in miss)
        total += len(lst)
        blobs.append(bits.tobytes())
        seg = {"f": f, "n": len(lst)}
        if key:
            seg["k"] = key
        if miss:
            seg["miss"] = miss
        segs.append(seg)
    d = out_dir / "search"
    d.mkdir(parents=True, exist_ok=True)
    (d / "vec.bin").write_bytes(b"".join(blobs))
    (d / "index.json").write_text(json.dumps({"model": WEB_MODEL, "dim": DIM, "v": VERSION, "segs": segs}, separators=(",", ":")), encoding="utf-8")
    return total, missing
