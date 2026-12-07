// Pristup privatnoj grani sa celim tekstovima vesti (read-only fine-grained token).
// Token se drži isključivo u radnoj memoriji trenutne sesije (i opciono u šifrovanom cloud profilu).
// Nikad se ne upisuje u localStorage ni u Service Worker keš.
import type { ReaderConfig } from "./types";

const LEGACY_KEY = "fn_owner";
const API = "https://api.github.com";

type OwnerListener = (current: ReaderConfig | null) => void;

let sessionOwner: ReaderConfig | null = null;
const listeners = new Set<OwnerListener>();
const tcache: Record<string, Promise<Record<string, string>>> = {};

// Ukloni eventualni stari token iz localStorage-a.
try {
  localStorage.removeItem(LEGACY_KEY);
} catch {
  /* privatni režim */
}

function notify(): void {
  listeners.forEach((fn) => fn(sessionOwner));
}

export const owner = {
  get(): ReaderConfig | null {
    return sessionOwner;
  },
  set(v: Partial<ReaderConfig> | null | undefined): void {
    sessionOwner =
      v && v.repo && v.token
        ? { repo: String(v.repo).trim(), token: String(v.token).trim() }
        : null;
    Object.keys(tcache).forEach((k) => delete tcache[k]);
    notify();
  },
  clear(): void {
    sessionOwner = null;
    Object.keys(tcache).forEach((k) => delete tcache[k]);
    try {
      localStorage.removeItem(LEGACY_KEY);
    } catch {
      /* privatni režim */
    }
    notify();
  },
  subscribe(fn: OwnerListener): () => void {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  },
};

const hdr = (tok: string, raw = false): Record<string, string> => ({
  Authorization: `Bearer ${tok}`,
  Accept: raw ? "application/vnd.github.raw+json" : "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
});

export async function testOwner(o: Partial<ReaderConfig> | null | undefined): Promise<boolean> {
  const repo = String(o?.repo || "").trim();
  const token = String(o?.token || "").trim();
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) {
    throw new Error("Unesi repozitorijum u obliku korisnik/repozitorijum.");
  }
  const r = await fetch(`${API}/repos/${repo}/contents/index.json?ref=texts`, {
    headers: hdr(token),
    cache: "no-store",
  });
  if (r.status === 404) {
    const check = await fetch(`${API}/repos/${repo}`, {
      headers: hdr(token),
      cache: "no-store",
    });
    if (!check.ok) {
      throw new Error("Repozitorijum nije pronađen ili token nema read-only pristup sadržaju.");
    }
    return true;
  }
  if (!r.ok) throw new Error(`GitHub je vratio grešku (${r.status}). Proveri token.`);
  return true;
}

export function loadTexts(day: string): Promise<Record<string, string> | null> {
  const o = owner.get();
  if (!o) return Promise.resolve(null);
  if (!tcache[day]) {
    tcache[day] = fetch(`${API}/repos/${o.repo}/contents/texts/${day}.json?ref=texts`, {
      headers: hdr(o.token, true),
      cache: "no-store",
    })
      .then((r) => (r.ok ? (r.json() as Promise<Record<string, string>>) : {}))
      .catch(() => ({}));
  }
  return tcache[day];
}
