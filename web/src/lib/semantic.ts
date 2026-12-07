// Pretraga po smislu (RAG bez generisanja): upit se u pregledaču pretvara u vektor istim višejezičnim modelom
// koji pri osvežavanju sajta računa vektore vesti i studija. Vektori dokumenata su sačuvani kao bitovi znaka
// (48 bajtova po dokumentu) u data/search/vec.bin, istim redom kao u JSON fajlovima koje opisuje search/index.json.
import { getMeta, load } from "./data";
import type { NewsItem } from "./types";

export const MODEL = "Xenova/paraphrase-multilingual-MiniLM-L12-v2";
export const MODEL_MB = 120;
const FLAG = "fn_sem_model";

interface RawSegment {
  f: string;
  k?: string;
  n: number;
  miss?: [number, number][];
}

interface SearchIndexMeta {
  dim: number;
  segs: RawSegment[];
}

interface IndexedSegment extends RawSegment {
  off: number;
}

export interface SearchIndex {
  bits: Uint8Array;
  nb: number;
  segs: IndexedSegment[];
  ok: Uint8Array;
  n: number;
  missing: number;
}

type FeatureExtractor = (
  text: string,
  opts: { pooling: string; normalize: boolean },
) => Promise<{ data: Float32Array | number[] }>;

type ProgressCallback = (progress: number) => void;

export interface SemanticSearchOptions {
  kind?: "news" | "papers";
  k?: number;
  onProgress?: ProgressCallback;
}

export interface SemanticHit {
  it: NewsItem;
  score: number;
}

let extractor: Promise<FeatureExtractor> | null = null;
let index: Promise<SearchIndex | null> | null = null;
let progressCb: ProgressCallback | null = null;

export function modelReady(): boolean {
  try {
    return localStorage.getItem(FLAG) === "1";
  } catch {
    return false;
  }
}

async function readIndex(): Promise<SearchIndex | null> {
  const v = encodeURIComponent((getMeta() && getMeta()?.generated) || "");
  const [meta, buf] = await Promise.all([
    load<SearchIndexMeta>("search/index.json"),
    fetch(`data/search/vec.bin?v=${v}`).then((r) => (r.ok ? r.arrayBuffer() : null)),
  ]);
  if (!meta || !buf) return null;
  const bits = new Uint8Array(buf);
  const nb = meta.dim / 8;
  const segs: IndexedSegment[] = [];
  let off = 0;
  for (const s of meta.segs) {
    segs.push({ ...s, off });
    off += s.n;
  }
  if (off * nb !== bits.length) return null;
  const ok = new Uint8Array(off).fill(1); // dokumenti za koje vektor još nije izračunat se preskaču
  for (const s of segs) {
    for (const [a, b] of s.miss || []) ok.fill(0, s.off + a, s.off + b);
  }
  return { bits, nb, segs, ok, n: off, missing: off - ok.reduce((x, y) => x + y, 0) };
}

export async function loadIndex(): Promise<SearchIndex | null> {
  if (!index) index = readIndex().catch(() => null);
  const r = await index;
  if (!r) index = null;
  return r;
}

export async function loadModel(onProgress?: ProgressCallback): Promise<FeatureExtractor> {
  progressCb = onProgress || progressCb;
  if (!extractor) {
    extractor = (async () => {
      const mod = (await import("@huggingface/transformers")) as unknown as {
        pipeline: (
          task: string,
          model: string,
          opts: {
            dtype: string;
            progress_callback: (e: {
              status?: string;
              file?: string;
              loaded?: number;
              total?: number;
            }) => void;
          },
        ) => Promise<FeatureExtractor>;
        env: { allowLocalModels: boolean };
      };
      mod.env.allowLocalModels = false;
      const files: Record<string, [number, number]> = {};
      const pipe = await mod.pipeline("feature-extraction", MODEL, {
        dtype: "q8",
        progress_callback: (e) => {
          if (e.status !== "progress" || !e.total || !e.file) return;
          files[e.file] = [e.loaded || 0, e.total];
          const all = Object.values(files);
          if (progressCb) {
            progressCb(
              all.reduce((a, [l]) => a + l, 0) / all.reduce((a, [, t]) => a + t, 0),
            );
          }
        },
      });
      try {
        localStorage.setItem(FLAG, "1");
      } catch {
        /* bez trajne memorije pregledača */
      }
      return pipe;
    })();
  }
  try {
    return await extractor;
  } catch (e) {
    extractor = null;
    throw e;
  }
}

// kind: "news" ili "papers". Vraća [{ it, score }] po sličnosti, score je između -1 i 1.
export async function semanticSearch(
  query: string,
  { kind = "news", k = 50, onProgress }: SemanticSearchOptions = {},
): Promise<SemanticHit[]> {
  const [ix, ex] = await Promise.all([loadIndex(), loadModel(onProgress)]);
  if (!ix) throw new Error("index");
  const q = (await ex(query, { pooling: "mean", normalize: true })).data;
  const { nb, bits, segs, ok } = ix;
  // za svaki bajt (8 dimenzija) unapred saberemo doprinos svih 256 kombinacija bitova
  const lut = new Float32Array(nb * 256);
  let norm = 0;
  for (let i = 0; i < q.length; i++) norm += Math.abs(q[i]);
  for (let j = 0; j < nb; j++) {
    for (let b = 0; b < 256; b++) {
      let s = 0;
      for (let t = 0; t < 8; t++) s += (b >> (7 - t)) & 1 ? q[j * 8 + t] : -q[j * 8 + t];
      lut[j * 256 + b] = s / norm;
    }
  }
  const top: [number, IndexedSegment, number][] = []; // [skor, segment, indeks], najviše k, sortirano opadajuće
  let floor = -Infinity;
  for (const s of segs) {
    if ((s.f === "research.json") !== (kind === "papers")) continue;
    for (let i = 0; i < s.n; i++) {
      const d = s.off + i;
      if (!ok[d]) continue;
      let sc = 0;
      const base = d * nb;
      for (let j = 0; j < nb; j++) sc += lut[j * 256 + bits[base + j]];
      if (top.length >= k && sc <= floor) continue;
      let p = top.length;
      while (p > 0 && top[p - 1][0] < sc) p--;
      top.splice(p, 0, [sc, s, i]);
      if (top.length > k) top.pop();
      floor = top.length >= k ? top[top.length - 1][0] : -Infinity;
    }
  }
  const files = [...new Set(top.map(([, s]) => s.f))];
  const data = Object.fromEntries(
    await Promise.all(files.map(async (f) => [f, await load<Record<string, NewsItem[]> | NewsItem[]>(f)])),
  );
  const out: SemanticHit[] = [];
  for (const [score, s, i] of top) {
    const fileData = data[s.f];
    const arr = s.k
      ? fileData && !Array.isArray(fileData)
        ? fileData[s.k]
        : undefined
      : Array.isArray(fileData)
        ? fileData
        : undefined;
    const it = arr && arr[i];
    if (it) out.push({ it, score });
  }
  return out;
}
