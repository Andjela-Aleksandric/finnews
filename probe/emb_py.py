import json, time, sqlite3, os, numpy as np
from fastembed import TextEmbedding
from datetime import datetime, timedelta, timezone
SENT = ["Fed zadržao kamatne stope", "The Federal Reserve held interest rates steady", "Nvidia beats revenue estimates on AI chip demand",
        "Nvidia nadmašila procene prihoda", "Oil prices fall as OPEC+ raises output", "Recept za pitu od jabuka"]
t = time.time(); m = TextEmbedding("sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"); print("load", round(time.time() - t, 1), "s")
v = np.array(list(m.embed(SENT))); v /= np.linalg.norm(v, axis=1, keepdims=True)
json.dump(v.tolist(), open("probe/py.json", "w"))
print("sim fed sr-en", round(float(v[0] @ v[1]), 3), "nvda sr-en", round(float(v[2] @ v[3]), 3), "fed-pie", round(float(v[0] @ v[5]), 3))
con = sqlite3.connect(os.path.join(os.environ.get("FINNEWS_DATA", ".data"), "finnews.db"))
since = (datetime.now(timezone.utc) - timedelta(days=185)).isoformat()
n = con.execute("SELECT COUNT(*) FROM items WHERE published >= ?", (since,)).fetchone()[0]
print("items 185d:", n, " papers:", con.execute("SELECT COUNT(*) FROM papers").fetchone()[0])
rows = con.execute("SELECT title, summary FROM items WHERE published >= ? ORDER BY published DESC LIMIT 2000", (since,)).fetchall()
docs = [f"{a}. {(b or '')[:300]}" for a, b in rows]
t = time.time(); e = list(m.embed(docs, batch_size=64)); dt = time.time() - t
print(f"embed {len(docs)} docs: {dt:.1f}s -> {len(docs)/dt:.0f}/s")
